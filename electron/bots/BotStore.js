/**
 * BotStore.js
 *
 * CRUD for bot definitions, per-bot run history, and engine session state
 * (PRD FR-001). Portable by design (NFR-006): no Electron, no electron-store.
 * Persistence, the bots root directory, and the clock are injected, so the
 * store loads and runs in plain Node (the runner package can move to a headless
 * process later). Only Node built-ins (fs, path) are used directly.
 *
 * Construction:
 *   new BotStore({ persistence, paths, clock })
 *     persistence: { read(): object, write(obj): void }   // durable blob
 *     paths:       { botsRoot: string }                    // e.g. userData/bots
 *     clock:       { now(): string }                       // ISO timestamps
 *
 * Persisted blob shape:
 *   { bots: { [id]: BotDefinition }, runs: { [id]: Run[] },
 *     results: { [id]: { [resultName]: sealed JSON } } }
 *
 * Each bot gets a private working directory at <botsRoot>/<id>/files, created
 * on create() and removed on delete().
 */
"use strict";

const fs = require("fs");
const path = require("path");
const {
  newBotId,
  isValidBotId,
  withDefaults,
  validateBotDefinition,
} = require("./botSchema");
const { botRef } = require("./botEvents");
const {
  isHelper,
  isJobStep,
  filledStep,
  helperDeleteRefusal,
} = require("./botJobs");
const {
  normalizeWorkspaceId,
  teamIdsOf,
  isOnTeam,
  canJoinOtherTeams,
  rekeySessions,
  teamsAfterPatch,
} = require("./teams");

/** Same lists, same order (team ids are strings). */
const sameList = (a, b) =>
  Array.isArray(a) &&
  Array.isArray(b) &&
  a.length === b.length &&
  a.every((x, i) => x === b[i]);

// Keep only the most recent N runs per bot so the blob doesn't grow without
// bound (full history migrates to SQLite in a later phase).
const MAX_RUNS_PER_BOT = 100;

// Run fields that can hold sensitive text — sealed at rest via secretBox.
const SEALED_RUN_FIELDS = [
  "output",
  "prompt",
  "toolErrors",
  "warnings",
  // What its setup refused (DASH-115): exact commands and args.
  "refusals",
];

class BotStore {
  /**
   * @param {{ persistence: {read: () => object, write: (o: object) => void},
   *           paths: { botsRoot: string },
   *           clock?: { now: () => string } }} deps
   */
  constructor({ persistence, paths, clock, secretBox = null } = {}) {
    if (
      !persistence ||
      typeof persistence.read !== "function" ||
      typeof persistence.write !== "function"
    ) {
      throw new Error("BotStore: persistence with read()/write() is required");
    }
    if (!paths || typeof paths.botsRoot !== "string" || !paths.botsRoot) {
      throw new Error("BotStore: paths.botsRoot is required");
    }
    this._persistence = persistence;
    this._botsRoot = paths.botsRoot;
    this._now = (clock && clock.now) || (() => new Date().toISOString());
    // Seals sensitive run fields at rest (run answers). Optional: without one
    // (plain-Node host) they're stored as-is.
    this._box = secretBox;
    /** Listeners for bot definition changes (create / update / delete). */
    this._listeners = new Set();
  }

  /**
   * Be told when a bot definition is created, updated or deleted — not runs,
   * sessions or settings. The Bots view uses it (via the controller's
   * broadcast) to refresh team lists.
   * @param {(change: { type: "created"|"updated"|"deleted", id: string }) => void} listener
   * @returns {() => void} unsubscribe
   */
  onChange(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _changed(type, id) {
    for (const listener of this._listeners) {
      try {
        listener({ type, id });
      } catch (_e) {
        // A listener's bug must never break a save.
      }
    }
  }

  _load() {
    const data = this._persistence.read() || {};
    if (!data.bots) data.bots = {};
    if (!data.runs) data.runs = {};
    // Bots saved before `ref` existed get their stable identity once, and it's
    // persisted so a later rename can't change it.
    let backfilled = false;
    for (const bot of Object.values(data.bots)) {
      if (bot && !bot.ref) {
        bot.ref = botRef(bot);
        backfilled = true;
      }
      // Team membership is a list (DASH-347): a bot saved with only its
      // `workspaceId` gets `teams: [workspaceId]`, once, and `workspaceId`
      // stays its first team.
      if (bot) {
        const teams = teamIdsOf(bot);
        const first = teams[0] || null;
        if (
          !sameList(bot.teams, teams) ||
          normalizeWorkspaceId(bot.workspaceId) !== first ||
          (bot.workspaceId != null && typeof bot.workspaceId !== "string")
        ) {
          bot.teams = teams;
          bot.workspaceId = first;
          backfilled = true;
        }
      }
    }
    if (backfilled) this._save(data);
    return data;
  }

  _save(data) {
    this._persistence.write(data);
  }

  /** Absolute path to a bot's private working directory. */
  workingDir(id) {
    if (!isValidBotId(id)) {
      throw new Error(`BotStore: invalid bot id "${id}"`);
    }
    return path.join(this._botsRoot, id, "files");
  }

  /** @returns {object[]} all bot definitions */
  list() {
    const { bots } = this._load();
    return Object.values(bots);
  }

  /** @returns {object|null} */
  get(id) {
    const { bots } = this._load();
    return bots[id] || null;
  }

  /**
   * Create a bot from a partial definition. Fills defaults, validates, stamps
   * id + timestamps, persists, and creates the working directory.
   * @returns {object} the stored definition
   * @throws if validation fails
   */
  create(def, { keepId = false } = {}) {
    const filled = this._withJob(withDefaults(def));
    const { valid, errors } = validateBotDefinition(filled);
    if (!valid) {
      throw new Error(`BotStore.create: invalid bot — ${errors.join("; ")}`);
    }
    // A bot loaded from a profile file keeps its id, so the profile's lists
    // (and a later load of the same file) still point at it.
    const id =
      keepId &&
      typeof def.id === "string" &&
      /^bot_[a-z0-9_]{1,64}$/i.test(def.id) &&
      !this._load().bots[def.id]
        ? def.id
        : newBotId();
    const ts = this._now();
    // A loaded bot also keeps when it was made and last edited, so loading
    // the same file again finds it unchanged.
    const keptTime = (t) =>
      keepId && id === def.id && typeof t === "string" && !isNaN(Date.parse(t))
        ? t
        : ts;
    // Stable identity for bot events (bot:<ref>[<id>].<event>): a template's
    // registry id when supplied, else local/<slug of name>. Never changes.
    // Its teams (DASH-347): the list, with `workspaceId` its first.
    const teams = teamIdsOf(filled);
    const bot = {
      ...filled,
      teams,
      workspaceId: teams[0] || null,
      ref: botRef(filled),
      id,
      createdAt: keptTime(def.createdAt),
      updatedAt: keptTime(def.updatedAt),
    };

    const data = this._load();
    data.bots[id] = bot;
    this._save(data);

    fs.mkdirSync(this.workingDir(id), { recursive: true });
    this._changed("created", id);
    return bot;
  }

  /**
   * Update a bot's definition without discarding its session or run history.
   * `id`, `createdAt`, `session` and `chatSession` are protected from the
   * patch (sessions have their own methods).
   * @returns {object} the updated definition
   */
  update(id, patch) {
    const data = this._load();
    const existing = data.bots[id];
    if (!existing) throw new Error(`BotStore.update: no bot "${id}"`);

    // `ref` is the bot's stable identity — protected like `id`.
    const {
      id: _i,
      createdAt: _c,
      session: _s,
      chatSession: _cs,
      teamSessions: _ts,
      ref: _r,
      ...safePatch
    } = patch || {};
    const merged = { ...existing, ...safePatch, updatedAt: this._now() };
    // Membership (DASH-347): an explicit list, a move, or — when a bot as
    // it runs for another of its teams is saved back — no change. Each
    // team's sessions follow it.
    const membership = teamsAfterPatch(existing, safePatch);
    if (membership) {
      Object.assign(merged, membership);
      if (!sameList(teamIdsOf(existing), membership.teams)) {
        Object.assign(merged, rekeySessions(existing, membership.teams));
      }
    }

    Object.assign(merged, this._withJob(merged));
    const { valid, errors } = validateBotDefinition(merged);
    if (!valid) {
      throw new Error(`BotStore.update: invalid bot — ${errors.join("; ")}`);
    }
    data.bots[id] = merged;
    // A helper's steps on a line do what it says now (botJobs.js).
    const steps = isHelper(merged)
      ? Object.values(data.bots).filter(
          (b) => isJobStep(b) && b.doesJob.bot === id,
        )
      : [];
    for (const b of steps) data.bots[b.id] = filledStep(b, merged);
    this._save(data);
    this._changed("updated", id);
    for (const b of steps) this._changed("updated", b.id);
    return merged;
  }

  /** A helper's step with its helper's job written in (botJobs.js). */
  _withJob(bot) {
    return isJobStep(bot) ? filledStep(bot, this.get(bot.doesJob.bot)) : bot;
  }

  /** Why a helper bot can't be deleted now, or null (botJobs.js). */
  deleteRefusal(bot) {
    return helperDeleteRefusal(bot, this.list());
  }

  /** Delete a bot, its runs, and its working directory. */
  delete(id) {
    const data = this._load();
    if (!data.bots[id]) return false;
    delete data.bots[id];
    delete data.runs[id];
    if (data.results) delete data.results[id];
    if (data.samples) delete data.samples[id];
    this._save(data);

    if (isValidBotId(id)) {
      fs.rmSync(path.join(this._botsRoot, id), {
        recursive: true,
        force: true,
      });
    }
    this._changed("deleted", id);
    return true;
  }

  /**
   * Persist the engine's resume state on the bot record (US-005). Stored as
   * { engine, state } so a provider/engine change can detect a mismatch.
   * `slot` "chat" keeps the user's conversation (chatSession) apart from the
   * bot's scheduled and event runs (session), so neither overwrites the other.
   * `setup`: the connections and skills it had then (setupChanges.js).
   */
  saveSession(
    id,
    engineId,
    state,
    slot = "job",
    workspaceId = null,
    setup = null,
  ) {
    const data = this._load();
    const bot = data.bots[id];
    if (!bot) throw new Error(`BotStore.saveSession: no bot "${id}"`);
    const key = slot === "chat" ? "chatSession" : "session";
    const value = { engine: engineId, state, ...(setup ? { setup } : {}) };
    // A run for another of its teams keeps that team's session (DASH-347).
    const ws = normalizeWorkspaceId(workspaceId);
    const teams = teamIdsOf(bot);
    if (ws !== null && ws !== teams[0] && teams.includes(ws)) {
      const all = { ...(bot.teamSessions || {}) };
      all[ws] = { session: null, chatSession: null, ...(all[ws] || {}) };
      all[ws][key] = value;
      bot.teamSessions = all;
    } else {
      bot[key] = value;
    }
    bot.updatedAt = this._now();
    this._save(data);
    return value;
  }

  /**
   * Put a bot on another team as a member, not a copy (DASH-347): its own
   * setup is shared; it starts with no session there. Leads are one per
   * team and the Dash team is the app's own, so neither joins another.
   * @returns {object} the updated definition
   */
  addToTeam(id, workspaceId) {
    const ws = normalizeWorkspaceId(workspaceId);
    if (ws === null) throw new Error("BotStore.addToTeam: a team is required");
    const data = this._load();
    const bot = data.bots[id];
    if (!bot) throw new Error(`BotStore.addToTeam: no bot "${id}"`);
    if (isOnTeam(bot, ws)) return bot;
    const teams = teamIdsOf(bot);
    if (teams.length && !canJoinOtherTeams(bot)) {
      throw new Error(
        `BotStore.addToTeam: "${bot.name}" leads one team and can't join another`,
      );
    }
    bot.teams = [...teams, ws];
    bot.workspaceId = bot.teams[0];
    bot.updatedAt = this._now();
    this._save(data);
    this._changed("updated", id);
    return bot;
  }

  /**
   * Take a bot off one team. It stays on its other teams; on none it's
   * unassigned — never deleted (TEAM-001 AC4). The session it kept for that
   * team goes (on no team, it keeps it, as an unassigned bot did before).
   * @returns {object} the updated definition
   */
  removeFromTeam(id, workspaceId) {
    const ws = normalizeWorkspaceId(workspaceId);
    const data = this._load();
    const bot = data.bots[id];
    if (!bot) throw new Error(`BotStore.removeFromTeam: no bot "${id}"`);
    if (ws === null || !isOnTeam(bot, ws)) return bot;
    const teams = teamIdsOf(bot).filter((t) => t !== ws);
    const sessions = rekeySessions(bot, teams);
    Object.assign(bot, sessions, { teams, workspaceId: teams[0] || null });
    bot.updatedAt = this._now();
    this._save(data);
    this._changed("updated", id);
    return bot;
  }

  /** Clear stored session state (US-005 "Reset memory"). */
  resetSession(id) {
    const data = this._load();
    const bot = data.bots[id];
    if (!bot) throw new Error(`BotStore.resetSession: no bot "${id}"`);
    bot.session = null;
    bot.chatSession = null;
    bot.teamSessions = {};
    bot.updatedAt = this._now();
    this._save(data);
  }

  /**
   * Mark a bot's run (found by when it started) with where its work stands
   * in its checks (bot-checks PRD): `{ checks: { goalId, state } }`. Only
   * plain fields are patched; the sealed answer and prompt are left alone.
   * @returns {boolean} whether the run was found
   */
  patchRun(id, startedAt, patch = {}) {
    const data = this._load();
    const runs = data.runs[id] || [];
    const run = runs.find((r) => r && r.startedAt === startedAt);
    if (!run) return false;
    for (const [key, value] of Object.entries(patch)) {
      if (SEALED_RUN_FIELDS.includes(key)) continue;
      run[key] = value;
    }
    this._save(data);
    return true;
  }

  /** Append a run record to a bot's activity log (capped, newest kept). */
  appendRun(id, run) {
    const data = this._load();
    if (!data.bots[id]) throw new Error(`BotStore.appendRun: no bot "${id}"`);
    const entry = { ...run, at: (run && run.at) || this._now() };
    // The run's answer and prompt can hold sensitive text (emails, what the
    // user asked) — sealed at rest. Tool summaries (names only) stay plain.
    const stored = { ...entry };
    if (this._box) {
      for (const field of SEALED_RUN_FIELDS) {
        if (typeof stored[field] === "string") {
          stored[field] = this._box.seal(stored[field]);
        }
      }
    }
    const runs = data.runs[id] || [];
    runs.push(stored);
    data.runs[id] = runs.slice(-MAX_RUNS_PER_BOT);
    this._save(data);
    return entry;
  }

  /**
   * @returns {object[]} run records for a bot, oldest first. Sealed fields
   * that can't be decrypted (keychain reset, another app identity) come back
   * as null, with `outputUnavailable: true` when the answer is affected.
   */
  getRuns(id) {
    const { runs } = this._load();
    const list = runs[id] || [];
    if (!this._box) return list;
    return list.map((r) => {
      if (!r) return r;
      const out = { ...r };
      for (const field of SEALED_RUN_FIELDS) {
        if (typeof out[field] !== "string") continue;
        out[field] = this._box.open(out[field]);
        if (out[field] === null && field === "output") {
          out.outputUnavailable = true;
        }
      }
      return out;
    });
  }

  /**
   * Every bot's runs that worked on a goal (goals ledger), oldest first:
   * what the goal shows of them — never the sealed answer or prompt.
   */
  runsForGoal(goalId) {
    if (!goalId) return [];
    const { runs } = this._load();
    const out = [];
    for (const botId of Object.keys(runs || {})) {
      for (const r of runs[botId] || []) {
        // A bot's job (bot-checks PRD): its first run is the job's too.
        const job = r && r.checks && r.checks.goalId === goalId;
        if (!r || (r.goalId !== goalId && !job)) continue;
        out.push({
          botId,
          goalId,
          taskId: r.taskId || null,
          trigger: r.trigger || null,
          status: r.status || null,
          startedAt: r.startedAt || null,
          endedAt: r.endedAt || null,
          model: r.model || null,
          // Steps it took, for a task's limits (flows PRD, phase 5).
          steps: Array.isArray(r.toolCalls) ? r.toolCalls.length : 0,
          ...(r.checks ? { checks: { state: r.checks.state || null } } : {}),
        });
      }
    }
    // Run times are ISO strings (numbers in older records).
    const t = (v) => (typeof v === "number" ? v : Date.parse(v) || 0);
    return out.sort((a, b) => t(a.startedAt) - t(b.startedAt));
  }

  /**
   * When each goal's first run started, by goal id: the Jobs list's order
   * and how long a run took. One pass, for a whole list of goals.
   */
  goalStarts() {
    const { runs } = this._load();
    const out = new Map();
    for (const list of Object.values(runs || {})) {
      for (const r of list || []) {
        const id = r && (r.goalId || (r.checks && r.checks.goalId));
        const at =
          r &&
          (typeof r.startedAt === "number"
            ? r.startedAt
            : Date.parse(r.startedAt || ""));
        if (!id || !Number.isFinite(at)) continue;
        if (!out.has(id) || at < out.get(id)) out.set(id, at);
      }
    }
    return out;
  }

  /** Remove the runs that worked on a deleted goal. @returns {number} */
  removeRunsForGoal(goalId) {
    if (!goalId) return 0;
    const data = this._load();
    let removed = 0;
    for (const botId of Object.keys(data.runs || {})) {
      const list = data.runs[botId] || [];
      const kept = list.filter((r) => !(r && r.goalId === goalId));
      if (kept.length !== list.length) {
        removed += list.length - kept.length;
        data.runs[botId] = kept;
      }
    }
    if (removed) this._save(data);
    return removed;
  }

  // ---- Latest results (team-dashboards TD-002) -------------------------

  /**
   * Save the latest result a bot sent under `name`, replacing the previous
   * one. Results can hold sensitive text (emails), so they're sealed at rest
   * like run answers.
   */
  setResult(id, name, payload) {
    const data = this._load();
    if (!data.bots[id]) throw new Error(`BotStore.setResult: no bot "${id}"`);
    const json = JSON.stringify(payload);
    data.results = data.results || {};
    data.results[id] = {
      ...(data.results[id] || {}),
      [name]: this._box ? this._box.seal(json) : json,
    };
    this._save(data);
  }

  /** The latest result a bot sent under `name`, or null. */
  getResult(id, name) {
    const { results } = this._load();
    const stored = results && results[id] && results[id][name];
    if (typeof stored !== "string") return null;
    const json = this._box ? this._box.open(stored) : stored;
    if (typeof json !== "string") return null;
    try {
      return JSON.parse(json);
    } catch (_e) {
      return null;
    }
  }

  // ---- A bot's sample: what its last test returned (bot-test-run) ------

  /**
   * Keep what a test of the bot returned — its answer, results and their
   * shape — as its sample, replacing the last one. Kept apart from the
   * definition (never in a profile or package) and sealed at rest like
   * results: an answer can hold anything.
   */
  setSample(id, sample) {
    const data = this._load();
    if (!data.bots[id]) throw new Error(`BotStore.setSample: no bot "${id}"`);
    const json = JSON.stringify(sample);
    data.samples = data.samples || {};
    data.samples[id] = this._box ? this._box.seal(json) : json;
    this._save(data);
  }

  /** The bot's sample, or null. */
  getSample(id) {
    const { samples } = this._load();
    const stored = samples && samples[id];
    if (typeof stored !== "string") return null;
    const json = this._box ? this._box.open(stored) : stored;
    if (typeof json !== "string") return null;
    try {
      return JSON.parse(json);
    } catch (_e) {
      return null;
    }
  }

  // ---- Events waiting for paused bots (bot-factory US-011 AC8) ----------

  /**
   * Save the events kept for paused bots. Event payloads can hold sensitive
   * text (emails), so the queue is sealed at rest like results.
   */
  setPausedQueue(queue) {
    const data = this._load();
    const json = JSON.stringify(queue || {});
    data.pausedQueue = this._box ? this._box.seal(json) : json;
    this._save(data);
  }

  /** The saved events for paused bots, or null. */
  getPausedQueue() {
    const { pausedQueue } = this._load();
    if (typeof pausedQueue !== "string") return null;
    const json = this._box ? this._box.open(pausedQueue) : pausedQueue;
    if (typeof json !== "string") return null;
    try {
      return JSON.parse(json);
    } catch (_e) {
      return null;
    }
  }

  // ---- Team settings (bot-teams TEAM-002) --------------------------------

  /**
   * Per-dashboard team settings; defaults { leadEnabled: true }. The
   * standard handoff is always on (John 2026-12-16: one format for every
   * team), so a saved off reads as on. A team's bots ran strict by default
   * only where it had been turned on: that stays as strictBots.
   */
  getTeamSettings(workspaceId) {
    const { teams } = this._load();
    const saved = (teams && teams[String(workspaceId)]) || {};
    const strictBots =
      typeof saved.strictBots === "boolean"
        ? saved.strictBots
        : saved.usesHandoffs === true;
    return { leadEnabled: true, ...saved, strictBots, usesHandoffs: true };
  }

  /** Every dashboard's team settings: { [workspaceId]: settings }. */
  listTeamSettings() {
    const { teams } = this._load();
    const out = {};
    for (const key of Object.keys(teams || {})) {
      out[key] = this.getTeamSettings(key);
    }
    return out;
  }

  setTeamSettings(workspaceId, patch) {
    const data = this._load();
    const key = String(workspaceId);
    data.teams = data.teams || {};
    data.teams[key] = { ...this.getTeamSettings(key), ...(patch || {}) };
    this._save(data);
    return data.teams[key];
  }

  // ---- Tasks via MCP (bot-teams TEAM-016) ---------------------------------

  /** Tasks given via MCP — the user's words, so sealed at rest like results. */
  getMcpTasks() {
    const { mcpTasks } = this._load();
    if (typeof mcpTasks !== "string") return null;
    const json = this._box ? this._box.open(mcpTasks) : mcpTasks;
    if (typeof json !== "string") return null;
    try {
      return JSON.parse(json);
    } catch (_e) {
      return null;
    }
  }

  setMcpTasks(tasks) {
    const data = this._load();
    const json = JSON.stringify(tasks || []);
    data.mcpTasks = this._box ? this._box.seal(json) : json;
    this._save(data);
  }

  /** The Dash Lead's routing log (tasks with no team named) — sealed too. */
  getMcpRoutes() {
    const { mcpRoutes } = this._load();
    if (typeof mcpRoutes !== "string") return [];
    const json = this._box ? this._box.open(mcpRoutes) : mcpRoutes;
    if (typeof json !== "string") return [];
    try {
      const list = JSON.parse(json);
      return Array.isArray(list) ? list : [];
    } catch (_e) {
      return [];
    }
  }

  setMcpRoutes(routes) {
    const data = this._load();
    const json = JSON.stringify(routes || []);
    data.mcpRoutes = this._box ? this._box.seal(json) : json;
    this._save(data);
  }

  /** The task passphrase (sealed, like provider keys), or null. */
  getTaskPassphrase() {
    const { taskPassphrase } = this._load();
    if (typeof taskPassphrase !== "string" || !taskPassphrase) return null;
    const text = this._box ? this._box.open(taskPassphrase) : taskPassphrase;
    return typeof text === "string" && text ? text : null;
  }

  /** Set it, or clear it with null. */
  setTaskPassphrase(text) {
    const data = this._load();
    if (typeof text === "string" && text) {
      data.taskPassphrase = this._box ? this._box.seal(text) : text;
      data.taskPassphraseSetAt = this._now();
    } else {
      delete data.taskPassphrase;
      delete data.taskPassphraseSetAt;
    }
    this._save(data);
  }

  /** When it was set (ISO), or null — Settings shows "Set Nov 1". */
  getTaskPassphraseSetAt() {
    const { taskPassphrase, taskPassphraseSetAt } = this._load();
    return taskPassphrase && taskPassphraseSetAt ? taskPassphraseSetAt : null;
  }

  /** Wrong passphrases in a row and the lock: { wrong, until }. */
  getTaskLock() {
    const { taskLock } = this._load();
    return taskLock || null;
  }

  setTaskLock(lock) {
    const data = this._load();
    data.taskLock = {
      wrong: Number(lock && lock.wrong) || 0,
      until: (lock && lock.until) || null,
    };
    this._save(data);
  }

  /**
   * Global bot settings. autoLeads is always on (DASH-341); background mode (US-018) —
   * keep running with the window closed, start at login, don't keep awake.
   */
  getSettings() {
    const { settings } = this._load();
    return {
      background: true,
      startAtLogin: true,
      keepAwake: false,
      ...(settings || {}),
      // Leads are mandatory (DASH-341): an older Dash's "off" is ignored.
      autoLeads: true,
    };
  }

  setSettings(patch) {
    const data = this._load();
    data.settings = { ...this.getSettings(), ...(patch || {}) };
    this._save(data);
    return data.settings;
  }

  /** Saved pause state ({ global, bots }) — survives a restart (CRE-011). */
  getPauseState() {
    const { pause } = this._load();
    return pause || null;
  }

  setPauseState(state) {
    const data = this._load();
    data.pause = {
      global: !!(state && state.global),
      bots: Array.isArray(state && state.bots) ? [...state.bots] : [],
    };
    this._save(data);
    return data.pause;
  }
}

module.exports = BotStore;
module.exports.MAX_RUNS_PER_BOT = MAX_RUNS_PER_BOT;
