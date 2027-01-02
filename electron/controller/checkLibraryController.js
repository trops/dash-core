/**
 * checkLibraryController.js — Settings › Workflow checks and Create › Check
 * (bot-checks PRD CHK-007, DASH-350), the main process's side: list the
 * library with where each check is used, make and change your own, delete
 * one (its steps are left with no check), put one on a workflow step, have
 * the Dash Lead write one from words, and uninstall a check package.
 *
 * Built on botController (its BotStore, check packages and runner).
 * `registerCheckLibraryHandlers` wires the IPC channels; botController's
 * init calls it (botSkillMethods.setupSkillIpc), so dash-electron needs no
 * change.
 */
"use strict";

const path = require("path");
const {
  CHECK_LIBRARY_LIST,
  CHECK_LIBRARY_SAVE,
  CHECK_LIBRARY_REMOVE,
  CHECK_LIBRARY_DRAFT,
  CHECK_LIBRARY_PUT_ON_STEP,
  CHECK_LIBRARY_UNINSTALL,
  CHECK_LIBRARY_CHANGED,
} = require("../events/checkLibraryEvents");
const {
  listLibrary,
  adoptBotChecks,
  rewriteSteps,
  stepFor,
  cleanYourCheck,
  createCheckLibraryStore,
  runsOf,
  costOf,
  YOUR_KINDS,
} = require("../checks/checkLibrary");
const { checksError, cleanBotChecks } = require("../bots/botChecks");
const { sharedFolder } = require("../utils/dataFolders");

// dash-check's factory helpers (electron/checks/kinds/helper.js).
const FACTORY_HELPER_IDS = () => {
  try {
    return require("../checks/kinds/helper").FACTORY_HELPERS || [];
  } catch (_e) {
    return [];
  }
};

/** dash-check's factory helpers with their metadata, and its version. */
function dashCheckHelpers() {
  const ids = FACTORY_HELPER_IDS();
  try {
    const all = require("@trops/dash-check").listHelpers();
    let version = null;
    try {
      version = require("@trops/dash-check/package.json").version || null;
    } catch (_e) {
      version = null;
    }
    return {
      helpers: ids.map((id) => all.find((h) => h.id === id)).filter(Boolean),
      version,
    };
  } catch (_e) {
    return { helpers: [], version: null };
  }
}

// ---- Describe it: the Dash Lead writes it once (AC10a, AC11) -------------

const DRAFT_KINDS = ["rules", "script", "tool", "command", "bot"];

/** What the Dash Lead is asked. */
function draftPrompt(ask, { changes = [], current = null } = {}) {
  return [
    "Write ONE Dash workflow check from the user's words. Write it once, as one of these kinds, and never a kind not listed:",
    '- "rules": ready-made rules on the step\'s input: check = { "kind": "rules", "rules": [{ "type": "required"|"words"|"maxLength"|"banned"|"equals"|"noDuplicates", "field": "input.answer" (a path), "on": true, … }] }',
    '- "script": a short sealed JavaScript function, no files, no network: check = { "kind": "script", "script": "function check({ goal, input, from, files }) { return { pass: true, reason: \\"…\\" }; }", "timeoutSec": 10 }',
    '- "tool": one read-only provider call and rules on its answer: check = { "kind": "tool", "server": "<provider name>", "tool": "<read-only tool>", "args": {}, "answerRules": [{ "path": "…", "op": "equals"|"notEmpty", "value": "…" }] }',
    '- "command": a command the repo already has: check = { "kind": "command", "command": "npm test", "timeoutSec": 600, "passWhen": { "type": "exit0" } }',
    '- "bot": ONLY when the user asks for a bot to judge the work each time (it costs AI every run): check = { "judge": "what the bot judges, told to it with the work" }',
    "Rules, script, tool and command run without AI. Prefer them.",
    'Values a step should set go in "inputs": [{ "key": "labels", "label": "The labels a ticket may have", "default": "bug, feature" }], written as {key} in the check.',
    "",
    `The user's words: ${String(ask || "").slice(0, 1500)}`,
    ...(current
      ? ["", `The check so far (change it): ${JSON.stringify(current)}`]
      : []),
    ...(changes.length
      ? [
          "",
          "Then they asked for these changes, in order:",
          ...changes.map((c) => `- ${String(c).slice(0, 600)}`),
        ]
      : []),
    "",
    "Answer with exactly one part and nothing else:",
    '<check>{ "name": "short name, e.g. Tests pass", "what": "one plain sentence: what it makes sure of", "kind": "…", "check": { … }, "inputs": [ … ], "fails": "an example of what it says when it fails", "says": "one or two plain sentences to the user: what kind it is and why, and what a run costs" }</check>',
  ].join("\n");
}

/** The lead's answer: { draft } or { error }. */
function parseDraft(text) {
  const m = /<check>([\s\S]*?)<\/check>/i.exec(String(text || ""));
  if (!m) return { error: "The Dash Lead's answer has no check in it." };
  let d;
  try {
    d = JSON.parse(m[1].replace(/^\s*```[a-z]*\n?|\n?```\s*$/g, "").trim());
  } catch (e) {
    return { error: `The check isn't JSON: ${e.message}` };
  }
  if (!d || !DRAFT_KINDS.includes(d.kind)) {
    return { error: `"${d && d.kind}" isn't a kind of check Dash runs.` };
  }
  const clean = cleanYourCheck({
    name: d.name,
    what: d.what,
    kind: d.kind,
    check: d.check,
    inputs: d.inputs,
  });
  if (clean.error) return { error: clean.error };
  if (d.kind !== "bot") {
    const err = checksError({
      steps: [{ kind: "check", name: "x", check: clean.check.check }],
    });
    if (err) return { error: `The check can't run: ${err}` };
  }
  const shownAs = { ...clean.check, source: "yours" };
  return {
    draft: {
      ...clean.check,
      runs: runsOf(shownAs),
      cost: costOf(shownAs),
      fails: typeof d.fails === "string" ? d.fails.slice(0, 300) : "",
      says: typeof d.says === "string" ? d.says.slice(0, 600) : "",
    },
  };
}

function createCheckLibraryController(bots, opts = {}) {
  const storeOf = () => {
    if (!bots._checkLibrary) {
      const file =
        opts.file ||
        path.join(
          sharedFolder("skills") || path.dirname(bots._botsRoot || "."),
          "check-library.json",
        );
      bots._checkLibrary = createCheckLibraryStore({ file });
    }
    return bots._checkLibrary;
  };
  const botStore = () => bots._store;
  const allBots = () => (botStore() ? botStore().list() : []);
  const changed = () => {
    if (typeof bots._broadcast === "function") {
      bots._broadcast(CHECK_LIBRARY_CHANGED, {});
    }
    if (typeof bots._notifyListChanged === "function") {
      bots._notifyListChanged();
    }
  };
  const saveBots = (saves) => {
    for (const s of saves) {
      bots.save({ id: s.id, checks: s.checks }, { notAChange: true });
    }
  };

  /** Adopt every bot's own checks, once (AC "first load"). */
  const adoptOnce = () => {
    const store = storeOf();
    const data = store.read();
    if (data.adopted) return;
    const r = adoptBotChecks({
      yours: store.yours(),
      bots: allBots(),
      helperIds: FACTORY_HELPER_IDS(),
    });
    // The library first, so a step never points at a check that isn't kept.
    store.setAll(r.yours, { adopted: true });
    try {
      saveBots(r.saves);
    } catch (_e) {
      // A bot that won't save keeps its steps as they were.
    }
  };

  const entries = () => {
    adoptOnce();
    const store = storeOf();
    const pk =
      typeof bots.listCheckPackages === "function"
        ? bots.listCheckPackages()
        : { packages: [] };
    const dc = dashCheckHelpers();
    const list = listLibrary({
      yours: store.yours(),
      bots: allBots(),
      packages: (pk && pk.packages) || [],
      helpers: dc.helpers,
      dashCheckVersion: dc.version,
      came: store.read().came,
    });
    // Each use names its dashboard and workflow.
    const named = (u) => {
      if (u.workspaceId == null) return u;
      let team = null;
      try {
        team = botStore().getTeamSettings(u.workspaceId);
      } catch (_e) {
        team = null;
      }
      const dashboard =
        typeof bots._dashboardName === "function"
          ? bots._dashboardName(u.workspaceId)
          : null;
      return {
        ...u,
        ...(dashboard ? { dashboard } : {}),
        ...(team && team.workflowName ? { workflow: team.workflowName } : {}),
      };
    };
    return list.map((e) => ({ ...e, used: e.used.map(named) }));
  };

  const byId = (id) => entries().find((e) => e.id === id) || null;

  return {
    /** Every check: yours, packages', built-ins; each with `used`. */
    list() {
      return entries();
    },

    get(id) {
      return byId(id);
    },

    /**
     * Make or change one of yours: { check } or { error }. A change is
     * written into every step that uses it.
     */
    save(def) {
      const input = def || {};
      if (input.kind && !YOUR_KINDS.includes(input.kind)) {
        return { error: `"${input.kind}" isn't a kind of check Dash runs.` };
      }
      if (input.kind && input.kind !== "bot") {
        const err = checksError({
          steps: [{ kind: "check", name: "x", check: input.check }],
        });
        if (err) return { error: err };
      }
      adoptOnce();
      const r = storeOf().save(input);
      if (r.error) return r;
      const saves = rewriteSteps(allBots(), r.check);
      try {
        saveBots(saves);
      } catch (e) {
        return { error: (e && e.message) || "Its steps couldn't be changed." };
      }
      changed();
      return { check: byId(r.check.id) };
    },

    /**
     * Delete one of yours: its steps are taken off their bots (they have no
     * check until another is picked). { removed, steps } or { error }.
     */
    remove(id) {
      const entry = byId(id);
      if (!entry || entry.source !== "yours") {
        return { error: "Only your own checks can be deleted." };
      }
      const saves = rewriteSteps(allBots(), entry, { remove: true });
      saveBots(saves);
      const r = storeOf().remove(id);
      if (r.error) return r;
      changed();
      return { removed: true, steps: entry.used };
    },

    /**
     * Put a library check on a bot's check step: at `index`, replacing the
     * step there, or inserted there (`insert`). { ok, step } or { error }.
     */
    putOnStep({
      botId,
      index = 0,
      insert = false,
      libraryId,
      values = {},
      onFail = null,
    }) {
      const bot = botStore() && botStore().get(botId);
      if (!bot) return { error: "That bot no longer exists." };
      const entry = byId(libraryId);
      if (!entry) return { error: "That check isn't in the library." };
      const empty = (entry.inputs || []).filter(
        (i) =>
          i.required &&
          !String((values || {})[i.key] ?? i.default ?? "").trim(),
      );
      if (empty.length) {
        return { error: `Fill in ${empty.map((i) => i.label).join(", ")}.` };
      }
      const body = stepFor(entry, values || {});
      if (!body) return { error: "Pick which bot judges it." };
      if (body.kind === "reviewer" && body.botId === bot.id) {
        return { error: "A bot can't judge its own work." };
      }
      const checks = cleanBotChecks(bot.checks) || {
        steps: [],
        onFail: "retry",
        maxTries: 3,
        handsOn: "answer",
      };
      const steps = checks.steps.slice();
      const at = Math.max(0, Math.min(Number(index) || 0, steps.length));
      const ids = new Set(steps.map((s) => s.id));
      let n = steps.length + 1;
      while (ids.has(`step_c${n}`)) n++;
      const old = insert ? null : steps[at];
      const keep = old
        ? {
            id: old.id,
            ...(old.onFail ? { onFail: old.onFail } : {}),
            ...(old.maxTries ? { maxTries: old.maxTries } : {}),
            ...(old.when ? { when: old.when } : {}),
            ...(old.backTo ? { backTo: old.backTo } : {}),
            // Off until you turn it on: new values, or a copy of it in its
            // place, don't turn it on.
            ...(old.held ? { held: true } : {}),
          }
        : { id: `step_c${n}` };
      const step = {
        ...body,
        ...keep,
        ...(["retry", "you", "stop", "keep"].includes(onFail)
          ? { onFail }
          : {}),
      };
      if (old) steps[at] = step;
      else steps.splice(at, 0, step);
      try {
        bots.save({ id: bot.id, checks: { ...checks, steps } });
      } catch (e) {
        return { error: (e && e.message) || "It couldn't be put on the step." };
      }
      changed();
      return { ok: true, step, index: at };
    },

    /** Describe it: the Dash Lead writes it once. { draft } or { error }. */
    async draft({ ask, changes = [], current = null } = {}) {
      if (!String(ask || "").trim())
        return { error: "Say what the check should make sure of." };
      const { dashTeamBot } = require("../bots/dashTeam");
      const lead = dashTeamBot(allBots(), "dashlead");
      if (!lead) return { error: "The Dash team isn't set up." };
      const record = await bots._run(lead.id, {
        prompt: draftPrompt(ask, { changes, current }),
        trigger: "ask",
        via: "check-library",
        noTools: true,
      });
      if (!record || record.skipped) {
        return {
          error: `The Dash Lead didn't run: ${(record && record.reason) || "unknown reason"}.`,
        };
      }
      if (record.status && record.status !== "completed") {
        return { error: record.error || "The Dash Lead couldn't write it." };
      }
      return parseDraft(record.output);
    },

    /**
     * Uninstall a registry check package: its checks leave the library and
     * the steps that use them have no check. Ships-with-Dash ones can't.
     */
    uninstallPackage(id) {
      if (!/^@[^/]+\/.+/.test(String(id || ""))) {
        return { error: "Ships with Dash; it can't be uninstalled." };
      }
      const list = entries().filter((e) => e.pkg && e.pkg.id === id);
      const saves = [];
      let current = allBots();
      for (const e of list) {
        for (const s of rewriteSteps(current, e, { remove: true })) {
          saves.push(s);
          current = current.map((b) =>
            b.id === s.id ? { ...b, checks: s.checks } : b,
          );
        }
      }
      saveBots(saves);
      const r =
        typeof bots.removeCheckPackage === "function"
          ? bots.removeCheckPackage(id)
          : { error: "No packages here" };
      if (r && r.error) return r;
      storeOf().forgetPackage(id);
      changed();
      return { ok: true, steps: list.flatMap((e) => e.used) };
    },
  };
}

/** Wire the IPC channels: `handle(channel, fn)` is ipcMain.handle. */
function registerCheckLibraryHandlers(handle, ctl) {
  const lib = createCheckLibraryController(ctl);
  ctl._checkLibraryController = lib;
  handle(CHECK_LIBRARY_LIST, () => lib.list());
  handle(CHECK_LIBRARY_SAVE, (_e, msg) => lib.save(msg && msg.check));
  handle(CHECK_LIBRARY_REMOVE, (_e, msg) => lib.remove(msg && msg.id));
  handle(CHECK_LIBRARY_DRAFT, (_e, msg) => lib.draft(msg || {}));
  handle(CHECK_LIBRARY_PUT_ON_STEP, (_e, msg) => lib.putOnStep(msg || {}));
  handle(CHECK_LIBRARY_UNINSTALL, (_e, msg) =>
    lib.uninstallPackage(msg && msg.id),
  );
  return lib;
}

module.exports = {
  createCheckLibraryController,
  registerCheckLibraryHandlers,
  draftPrompt,
  parseDraft,
};
