/**
 * setupNeeds.js — what each bot on a team needs to do its step, each thing
 * checked (DASH-337: the Workflow's Setup panel). The owner's rule
 * (2026-12-15): someone who downloads a workflow has none of its
 * publisher's test data, so "each element of a bot that is required to
 * actually perform the task needs to be checked", on its own.
 *
 * It adds nothing to the checks: it says, bot by bot, what Check setup
 * (preflight.js) looked at, and which of its problems is whose:
 *
 *   ai-login    the AI it runs on is signed in
 *   provider    each provider it uses starts
 *   tracker     its ticket source is connected, and it has that provider
 *   setting     each setting it needs has a value (its own required ones,
 *               and the ones its text uses); the work folder is there
 *   repo        it can read (and push to, when it pushes) each repo
 *   repo-check  each repo check its steps run is on the repo
 *   commands    the commands that came with its package are on
 *   commands-asked  you allowed the shell commands it asked for
 *               (askedCommands.js)
 *
 * Each item: { key, kind, label, ok, text, need?, todo?, …what a fix
 * needs }. `text` says what was found (ok) or what's wrong; `need` names
 * the problem, the same for every bot that has it (fixing it once fixes it
 * for all); `todo` is that fix in a few words ("connect Jira").
 *
 * A problem no item claims is kept too, as an item of its own under its
 * bot, or in `team` when it's no one bot's, so nothing the check found is
 * lost.
 *
 * Pure, no I/O.
 */
"use strict";

const {
  settingsOfBot,
  settingNamesUsed,
  botMissingSettings,
} = require("../../src/utils/botSettings");
const {
  TRACKER_TYPE,
  trackerEmpty,
  sourceLabel,
} = require("../../src/utils/trackerSetting");
const { deletesOrSends } = require("./riskyTools");
const { askOf } = require("./askedCommands");

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const short = (s, n = 80) => {
  const t = String(s == null ? "" : s).trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// "Asks to run 14: git commit and 13 more"
const firstAndMore = (words, list) =>
  `${words} ${list.length}: ${short(list[0], 60)}${
    list.length > 1 ? ` and ${list.length - 1} more` : ""
  }`;

// The commands that are off for a step's bot: its own, or those of the helper
// whose job the step does (they're kept on the helper).
const offOf = (off, bot) => {
  const ids = [bot.id, isObj(bot.doesJob) ? bot.doesJob.bot : null]
    .filter((id) => id != null)
    .map(String);
  return (off || []).filter(
    (o) => o && o.botId != null && ids.includes(String(o.botId)),
  );
};

// What several of them are for: a helper's job once, else each step.
const whatFor = (off) =>
  [
    ...new Set(off.map((o) => String(o.step || o.command).split(" › ")[0])),
  ].join(", ");

// A ticket source in words: "Jira · DASH".
const trackerText = (t, label) =>
  [label, isObj(t.value) ? t.value.project : null].filter(Boolean).join(" · ");

// A provider type's service, as the Setup board names its rows.
const SERVICES = {
  jira: "Jira",
  atlassian: "Jira",
  github: "GitHub",
  slack: "Slack",
  gmail: "Gmail",
  linear: "Linear",
  algolia: "Algolia",
};
const serviceOf = (type) => SERVICES[String(type || "").toLowerCase()] || null;
// A provider named for its service ("Jira", "GitHub"): the type Settings ›
// Providers adds for it (TrackerSetting's CONNECT_TYPE, the catalog's ids).
const CONNECT_TYPES = {
  jira: "atlassian",
  atlassian: "atlassian",
  github: "github",
  slack: "slack",
  linear: "linear",
  gmail: "gmail",
};
const connectTypeOf = (name) =>
  CONNECT_TYPES[
    String(name || "")
      .trim()
      .toLowerCase()
  ] || null;
// One need per service to connect, however many bots and rows wait on it
// (the board's "Setup · 4 to fix": connecting it once fixes every one).
const connectNeed = (name) =>
  `connect:${
    connectTypeOf(name) ||
    String(name || "")
      .trim()
      .toLowerCase()
  }`;

/** A setting's value in a few words, for its ✓ row. */
function valueText(s, v, home) {
  if (s.type === "table") {
    const keys = (Array.isArray(v) ? v : [])
      .map((r) => r && r.key)
      .filter(Boolean);
    return short(keys.join(", "));
  }
  if (s.type === TRACKER_TYPE && isObj(v)) {
    const src = v.source === "none" ? "None" : sourceLabel(v.source);
    return short([src, v.project].filter(Boolean).join(" · "));
  }
  let t = String(v == null ? "" : v);
  if (home && s.type === "folder" && (t === home || t.startsWith(`${home}/`)))
    t = `~${t.slice(home.length)}`;
  return short(t);
}

/** What an empty setting lacks, in words. */
function emptyText(s, m) {
  if (s.type === "table") return "No rows yet";
  if (s.type === TRACKER_TYPE && m && m.reason === "no-project")
    return `${sourceLabel(m.source) || "Set"}, but no project chosen`;
  if (s.type === TRACKER_TYPE) return "No ticket source chosen";
  return "Empty";
}

/**
 * @param {object} p
 * @param {object[]} p.bots        the team's bots (no lead), as checked
 * @param {object|null} p.team     its team settings ({ declared, values })
 * @param {string|null} [p.home]
 * @param {object[]} p.problems    preflight's problems
 * @param {object[]} [p.off]       commands that came with a package, off
 * @param {object|null} [p.workFolder]  preflight's workFolderState
 * @param {Map|null} [p.ai]        bot id → the AI provider id it runs on
 *   (only when the AI logins were checked)
 * @param {object[]|null} [p.repos]  the repos read from GitHub
 *   ({ slug, table }), or null when they weren't
 * @param {boolean} [p.noToken]  no bot on the team has a GitHub provider
 *   (a repo it can't read needs one connected)
 * @param {(bot) => boolean} [p.pushes]
 * @param {(bot) => { step, check }[]} [p.repoChecksOf]
 * @param {(id) => string} [p.aiLabel]
 * @param {(bot) => object[]} [p.trackersOf]
 * @param {{ name, type }[]|null} [p.sources]  the user's providers: a
 *   provider row is labelled by its service ("Jira") and says which
 *   provider ("Connected as databake"), as the Setup board (mark 82)
 * @returns {{ bots: { botId, name, items: object[] }[], team: object[] }}
 */
function setupNeeds({
  bots = [],
  team = null,
  home = null,
  problems = [],
  off = [],
  workFolder = null,
  ai = null,
  repos = null,
  noToken = false,
  pushes = () => false,
  repoChecksOf = () => [],
  aiLabel = (id) => String(id || "the AI"),
  trackersOf = () => [],
  sources = null,
} = {}) {
  // Does the bot work on the team's repos (pushes, a repo check, or reads
  // a repo table)?
  const worksOnRepos = (bot) => {
    const names = settingNamesUsed(bot);
    return (Array.isArray(repos) ? repos : []).some(
      (r) =>
        pushes(bot) || (repoChecksOf(bot) || []).length || names.has(r.table),
    );
  };
  const used = new Set(); // problems an item claimed
  const claim = (p) => {
    if (p) used.add(p);
    return p || null;
  };
  const list = (problems || []).filter(Boolean);
  const out = [];

  for (const bot of (bots || []).filter(Boolean)) {
    const items = [];
    const name = bot.name || String(bot.id);
    const isBot = (p) =>
      (p.botId != null && String(p.botId) === String(bot.id)) ||
      (p.botId == null && p.bot === bot.name);

    // The AI it runs on.
    const aiId = ai && ai.get ? ai.get(String(bot.id)) : null;
    if (aiId) {
      const label = aiLabel(aiId);
      const p = claim(
        list.find(
          (x) =>
            x.kind === "ai-login" &&
            x.provider === aiId &&
            Array.isArray(x.bots) &&
            x.bots.includes(bot.name),
        ),
      );
      items.push({
        key: "ai",
        kind: "ai-login",
        // The board's "AI model: Claude": the model, not the app it runs in.
        label: `AI model: ${String(label).replace(/\s+Code$/, "")}`,
        ok: !p,
        text: p ? short(p.problem || "Can't sign in", 120) : "Signed in",
        ...(p
          ? { need: `ai:${aiId}`, todo: `sign in to ${label}`, provider: aiId }
          : {}),
      });
    }

    // The shell commands its package asked for: yours to allow.
    const ask = askOf(bot, team);
    if (ask) {
      claim(list.find((x) => x.kind === "commands-asked" && isBot(x)));
      items.push({
        key: "commands-asked",
        kind: "commands-asked",
        label: "Commands it can run",
        ok: ask.answered,
        text: ask.answered
          ? firstAndMore("Allowed", ask.allowed)
          : firstAndMore("Asks to run", ask.asks),
        ...(ask.answered
          ? {}
          : {
              commands: ask.asks,
              blocked: ask.blocked,
              need: `commands-asked:${bot.id}`,
              todo: "allow its commands",
            }),
      });
    }

    // Each provider it uses.
    for (const prov of Array.isArray(bot.mcpServers) ? bot.mcpServers : []) {
      if (typeof prov !== "string" || !prov) continue;
      const p = claim(
        list.find(
          (x) => x.kind === "provider" && isBot(x) && x.provider === prov,
        ),
      );
      const src = (sources || []).find((x) => x && x.name === prov) || null;
      // Not in this Dash at all (a downloaded team's "Jira"): Connect it.
      const missing = !!sources && !src;
      const service = src ? serviceOf(src.type) : null;
      const connect = missing ? connectTypeOf(prov) : null;
      // What the bot does with it, only from what Dash knows (the Setup
      // board's "· read, move"): a ticket source on it reads and moves
      // tickets; GitHub reads the team's repos, and pushes when it pushes.
      const kind = connectTypeOf(src ? src.type : prov);
      const moves = (trackersOf(bot) || []).some(
        (t) => t && kind && connectTypeOf(t.source) === kind,
      );
      const usedNames = settingNamesUsed(bot);
      const repoVerbs =
        kind === "github" &&
        (Array.isArray(repos) ? repos : []).some(
          (r) =>
            pushes(bot) ||
            (repoChecksOf(bot) || []).length ||
            usedNames.has(r.table),
        )
          ? pushes(bot)
            ? "read, push"
            : "read"
          : null;
      // Else the provider's tools it may use without asking (its allowed
      // tools among the provider's): read, and send when one deletes or
      // sends (riskyTools, the permission gate's own test).
      const mine = new Set(
        Array.isArray(bot.allowedTools) ? bot.allowedTools : [],
      );
      const toolNames = (
        src && Array.isArray(src.tools) ? src.tools : []
      ).filter((t) => mine.has(t));
      const toolVerbs = toolNames.length
        ? toolNames.some((t) => deletesOrSends(t))
          ? "read, send"
          : "read"
        : null;
      const can = moves ? "read, move" : repoVerbs || toolVerbs;
      const why = moves
        ? `${name} reads and moves tickets.`
        : repoVerbs
          ? `${name} uses it to ${repoVerbs}.`
          : "";
      items.push({
        key: `provider:${prov}`,
        kind: "provider",
        label: service || prov,
        ok: !p && !missing,
        // With nothing that says what it does with it, it uses it (John
        // 2026-12-16: "Not connected. Triage uses it.").
        text: missing
          ? `Not connected. ${why || `${name} uses it.`}`
          : p
            ? `Isn't working${p.detail ? `: ${short(p.detail, 100)}` : ""}`
            : `${service && prov !== service ? `Connected as ${prov}` : "Connected"}${can ? ` · ${can}` : ""}`,
        provider: prov,
        ...(connect ? { connect } : {}),
        ...(p || missing
          ? {
              need: missing ? connectNeed(prov) : `provider:${prov}`,
              todo: missing ? `connect ${prov}` : `fix ${prov}`,
            }
          : {}),
      });
    }

    // Its ticket sources.
    const trackers = trackersOf(bot) || [];
    for (const t of trackers) {
      const label = sourceLabel(t.source) || t.source;
      const p = claim(
        list.find(
          (x) => x.kind === "tracker" && isBot(x) && x.setting === t.name,
        ),
      );
      const notConnected = p && p.reason === "not-connected";
      items.push({
        key: `tracker:${t.name}`,
        kind: "tracker",
        // The board's words (mark 82): "Ticket source: Jira · DASH".
        label: `Ticket source: ${trackerText(t, label)}`,
        ok: !p,
        // The Setup board's words (mark 82).
        text: !p
          ? `${name} can read and move its tickets`
          : notConnected
            ? `Connect ${label} first`
            : `${name} has no ${label} connection`,
        source: t.source,
        setting: t.name,
        ...(p
          ? {
              reason: p.reason,
              need: notConnected
                ? connectNeed(t.source)
                : `grant:${bot.id}:${t.source}`,
              todo: notConnected
                ? `connect ${label}`
                : `give it a ${label} connection`,
            }
          : {}),
      });
      // Its value, as the board's "Tracker · Jira · DASH" row.
      items.push({
        key: `tracker-value:${t.name}`,
        kind: "setting",
        label: "Tracker",
        ok: true,
        text: trackerText(t, label),
        setting: t.name,
        owner: "bot",
        type: TRACKER_TYPE,
      });
    }
    const trackerNames = new Set(trackers.map((t) => t.name));

    // The settings it needs: its own required ones and the ones its text
    // uses, and the team's its text uses.
    const names = settingNamesUsed(bot);
    const own = settingsOfBot(bot);
    const ownNames = new Set(own.declared.map((s) => s.name));
    const teamDeclared =
      (isObj(team) && Array.isArray(team.declared) && team.declared) || [];
    const teamValues = (isObj(team) && isObj(team.values) && team.values) || {};
    const needed = [
      ...own.declared
        .filter((s) => s.required === true || names.has(s.name))
        .map((s) => ({ s, owner: "bot", values: own.values })),
      ...teamDeclared
        .filter((s) => s && !ownNames.has(s.name) && names.has(s.name))
        .map((s) => ({ s, owner: "team", values: teamValues })),
    ];
    const missing = botMissingSettings(bot, team);
    for (const { s, owner, values } of needed) {
      if (s.type === "boolean") continue;
      if (s.type === TRACKER_TYPE && trackerNames.has(s.name)) continue;
      const p = claim(
        list.find(
          (x) => x.kind === "setting" && isBot(x) && x.setting === s.name,
        ),
      );
      const v = has(values, s.name) ? values[s.name] : s.default;
      const label = s.label || s.name;
      const gone =
        !p &&
        isObj(workFolder) &&
        workFolder.name === s.name &&
        owner === "team" &&
        workFolder.exists === false;
      const m = missing.find((x) => x.name === s.name) || null;
      const bad = !!p || gone;
      const needKey =
        owner === "bot" ? `set:${bot.id}:${s.name}` : `set:team:${s.name}`;
      items.push({
        key: `setting:${s.name}`,
        kind: "setting",
        label,
        ok: !bad,
        text: gone
          ? `${workFolder.shown} isn't there`
          : p
            ? emptyText(s, m) +
              // An empty folder: who works in it (the Setup board), and on
              // the code when it works on the team's repos.
              (s.type === "folder" && emptyText(s, m) === "Empty"
                ? `. ${name} works ${worksOnRepos(bot) ? "on the code " : ""}there.`
                : "")
            : valueText(s, v, home) ||
              (s.type === TRACKER_TYPE && trackerEmpty(v) ? "" : "Filled in"),
        setting: s.name,
        owner,
        type: s.type || "text",
        ...(bad
          ? {
              need: needKey,
              todo:
                gone || s.type === "folder"
                  ? `choose ${/folder/i.test(label) ? `a ${label}` : label}`
                  : `fill in ${label}`,
            }
          : {}),
      });
    }

    // The repos it works on: read, and push when it pushes.
    const pusher = !!pushes(bot);
    const checks = repoChecksOf(bot) || [];
    // The Setup board (mark 82): one "Repo access" row for them all while
    // every repo can be reached; a row per repo that can't, with its fix.
    const repoRows = [];
    const checkRows = [];
    for (const r of Array.isArray(repos) ? repos : []) {
      const uses = pusher || checks.length || names.has(r.table);
      if (!uses) continue;
      const read = list.find(
        (x) => x.kind === "repo-read" && x.repo === r.slug,
      );
      const push = pusher
        ? list.find((x) => x.kind === "repo-push" && x.repo === r.slug)
        : null;
      claim(read);
      claim(push);
      const bad = read || push;
      repoRows.push({
        key: `repo:${r.slug}`,
        kind: "repo",
        label: `Repo access: ${r.slug}`,
        ok: !bad,
        text: read
          ? read.code
            ? `Can't read it (HTTP ${read.code})`
            : "Dash can't reach GitHub"
          : push
            ? "Can read it, but can't push to it"
            : pusher
              ? "Can read and push to it"
              : "Can read it",
        repo: r.slug,
        ...(bad
          ? {
              // No GitHub at all: the same fix as connecting it.
              need: noToken && read ? connectNeed("github") : `repo:${r.slug}`,
              todo:
                noToken && read
                  ? "connect GitHub"
                  : `give GitHub access to ${r.slug}`,
              ...(noToken && read ? { connect: "github" } : {}),
            }
          : {}),
      });
      // The repo checks its steps run, on that repo.
      for (const { step, check } of checks) {
        const cn = String((check && check.name) || "").trim();
        if (!cn) continue;
        const p = claim(
          list.find(
            (x) =>
              x.kind === "repo-check" &&
              x.repo === r.slug &&
              x.bot === bot.name &&
              (x.check == null || x.check === cn),
          ),
        );
        const blocked = !p && !!read;
        checkRows.push({
          key: `repo-check:${r.slug}:${cn}`,
          kind: "repo-check",
          label: `"${step}" on ${r.slug}`,
          ok: !p && !blocked,
          text: blocked
            ? "Can't be checked until the repo can be read"
            : p
              ? `${r.slug} has no .dash/checks/${cn}`
              : `${r.slug} has .dash/checks/${cn}`,
          repo: r.slug,
          ...(p
            ? {
                need: `repo-check:${r.slug}:${cn}`,
                todo: `add .dash/checks/${cn} to ${r.slug}`,
              }
            : blocked
              ? {
                  need: `repo:${r.slug}`,
                  todo: `give GitHub access to ${r.slug}`,
                }
              : {}),
        });
      }
    }

    const badRepos = repoRows.filter((x) => !x.ok);
    const oneNeed =
      badRepos.length > 1 &&
      badRepos.length === repoRows.length &&
      badRepos.every((x) => x.need === badRepos[0].need);
    if (oneNeed)
      // Every repo waits on the same fix (no GitHub connected): one row.
      items.push({
        ...badRepos[0],
        key: "repo-access",
        label: "Repo access",
        text: badRepos[0].connect ? "Connect GitHub first" : badRepos[0].text,
        repo: null,
      });
    else if (badRepos.length) items.push(...badRepos);
    else if (repoRows.length) {
      const verb = pusher ? "read and push to" : "read";
      items.push({
        key: "repo-access",
        kind: "repo",
        label: "Repo access",
        ok: true,
        text:
          repoRows.length === 1
            ? `Can ${verb} ${repoRows[0].repo}`
            : `Can ${verb} all ${repoRows.length} repos`,
      });
    }
    items.push(...checkRows);

    // The commands its checks run (the board's "Commands for Lint passes"),
    // while none of them is off.
    const mine = offOf(off, bot);
    const steps =
      isObj(bot.checks) && Array.isArray(bot.checks.steps)
        ? bot.checks.steps
        : [];
    if (!mine.length)
      steps
        .filter(
          (st) =>
            st &&
            st.kind === "check" &&
            isObj(st.check) &&
            st.check.kind === "command" &&
            typeof st.check.command === "string",
        )
        .forEach((st, i) =>
          items.push({
            key: `command:${st.id || i}`,
            kind: "commands",
            label: `Commands for ${st.name || "its check"}`,
            ok: true,
            text: `${short(st.check.command, 60)} · package commands on`,
          }),
        );

    // Commands that came with its package and are off.
    if (mine.length)
      items.push({
        key: "commands",
        kind: "commands",
        label: "Package commands",
        ok: false,
        // Whose they are and every one in full, for the question that turns
        // them on.
        owner: mine[0].botId,
        commands: mine.map((o) => o.command),
        text:
          mine.length === 1
            ? `Off: ${short(mine[0].command, 100)}`
            : `${mine.length} off: ${short(whatFor(mine), 160)}`,
        need: "commands",
        todo: "turn on its package commands",
      });

    out.push({ botId: bot.id, name, items });
  }

  // What no item claimed: under its bot, else the team's.
  const teamItems = [];
  if (
    isObj(workFolder) &&
    workFolder.exists === false &&
    !out.some((b) =>
      b.items.some(
        (i) => i.kind === "setting" && i.setting === workFolder.name,
      ),
    )
  ) {
    teamItems.push({
      key: "work-folder",
      kind: "setting",
      label: workFolder.label || "Work folder",
      ok: false,
      text: `${workFolder.shown} isn't there`,
      setting: workFolder.name,
      owner: "team",
      type: "folder",
      need: `set:team:${workFolder.name}`,
      todo: `choose a ${workFolder.label || "Work folder"}`,
    });
  }
  list.forEach((p, i) => {
    if (used.has(p) || !p.message) return;
    const who =
      out.find((b) => p.botId != null && String(b.botId) === String(p.botId)) ||
      out.find((b) => p.bot && b.name === p.bot) ||
      null;
    const item = {
      key: `other:${i}`,
      kind: p.kind || "other",
      label: "Setup",
      ok: false,
      text: short(p.message, 200),
      need: `other:${p.kind}|${p.message}`,
      todo: "fix its setup",
      ...(p.repo ? { repo: p.repo } : {}),
      ...(p.provider ? { provider: p.provider } : {}),
      ...(p.setting ? { setting: p.setting, owner: p.owner || "team" } : {}),
    };
    if (who) who.items.push(item);
    else teamItems.push(item);
  });
  return { bots: out, team: teamItems };
}

module.exports = { setupNeeds };
