/**
 * preflight.js — a team's setup, checked before a job starts (DASH-108).
 *
 * Deterministic, and each problem says its fix:
 *   setting     a setting a bot uses has no value (or a table no rows), or
 *               one of a bot's own required settings has none (DASH-136)
 *   provider    a provider a bot uses isn't there, or doesn't start
 *   ai-login    the AI a bot runs on (or the user's default) isn't signed
 *               in: an expired or missing login, a refused key (DASH-114)
 *   repo-read   a repo in the team's tables can't be read with the token
 *   repo-push   …or can't be pushed to, when a bot on the team pushes
 *   repo-check  a repo check a step names isn't on a repo's base branch
 *               (and the step has no fallback, and doesn't skip)
 *   commands-asked  a strict bot's package asked to run shell commands and
 *               you haven't allowed any (askedCommands.js)
 *   tracker     a bot's ticket source (a "tracker" setting, DASH-135) is a
 *               tracker that isn't connected in Dash, or one the bot has no
 *               provider for; "no project chosen" is a setting problem
 *
 * And warnings, which don't stop a job (strictWarnings, DASH-116):
 *   strict-command  a strict bot's instructions name a shell command that
 *                   isn't in its allowed commands
 *
 * And `off` (DASH-125), which doesn't stop a job either: the checks that
 * came with a package and are off on this computer, so their jobs wait for
 * your approval in their place ({ botId, bot, stepId, step, command }).
 * Check setup lists them with one "Review and turn on".
 *
 * And `repos` (DASH-337), which don't stop a job either: each repo copy
 * the team keeps (repoCopies.js, DASH-204) and its local state, read by
 * the built-in git check (factory.js gitState; deps.gitState in tests):
 * { key, ok, text } such as "dash-core: clean, on master".
 *
 * And `needs` (DASH-337, setupNeeds.js): bot by bot, each thing it needs
 * and whether the check found it fine — the Workflow's Setup panel.
 *
 * And `workFolder` (DASH-337): the team's shared work folder (a folder
 * setting named workRoot or workFolder, or labelled "Work folder"), where
 * it is and whether it's there: { name, label, path, shown, exists }, or
 * null when the team has none or it has no value (a setting problem says
 * that).
 *
 * Pure apart from what it's given: the providers, the GitHub token and
 * fetch come in as deps, so the app and the tests run the same code.
 */
"use strict";

const { withTeamValues } = require("./teamValues");
// Settings a bot owns (DASH-136).
const {
  withBotSettings,
  botMissingSettings,
  missingWords,
} = require("../../src/utils/botSettings");
const {
  TRACKER_TYPE,
  trackerEmpty,
  sourceLabel,
} = require("../../src/utils/trackerSetting");
const { pickFile, CHECKS_DIR } = require("../checks/kinds/repo");
const { aiLabel } = require("./aiLogin");
const { strictCommandWarnings } = require("./strictMode");
const { askOf } = require("./askedCommands");
const { offCommands, offCommandsLine } = require("../../src/utils/offCommands");
const { repoCopyPlan } = require("../jobs/repoCopies");
const { githubRepoOf } = require("./teamStepValues");
const { setupNeeds } = require("./setupNeeds");
const { shownCommand } = require("./shownCommand");

// A bot that pushes: its words, or its GitHub tools.
const PUSH_RE = /\bgit\s+push\b/;
const PUSH_TOOLS = [
  "create_pull_request",
  "merge_pull_request",
  "push_files",
  "create_or_update_file",
  "create_branch",
];

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v.trim() : "");

/** The GitHub repos in a team's tables: { owner, repo, slug, table, key, row }. */
function teamRepos(team) {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const values = (team && isObj(team.values) && team.values) || {};
  const out = [];
  for (const t of declared) {
    if (!t || t.type !== "table") continue;
    const urlCols = (t.columns || []).filter((c) => c && c.type === "url");
    const rows = Array.isArray(values[t.name]) ? values[t.name] : [];
    for (const row of rows) {
      if (!row || !row.key) continue;
      for (const c of urlCols) {
        const m = githubRepoOf(row[c.name]);
        if (!m) continue;
        out.push({
          owner: m.owner,
          repo: m.name,
          slug: `${m.owner}/${m.name}`,
          table: t.name,
          key: row.key,
        });
        break;
      }
    }
  }
  return out;
}

/** Does this bot push (git push, or a GitHub tool that writes)? */
function pushes(bot) {
  const text = [
    bot && bot.instructions,
    JSON.stringify((bot && bot.checks) || null),
  ].join("\n");
  if (PUSH_RE.test(text)) return true;
  const tools = ((bot && bot.providers) || []).flatMap(
    (p) => (p && p.tools) || [],
  );
  const sel = isObj(bot && bot.toolSelections)
    ? Object.values(bot.toolSelections).flat()
    : [];
  return [...tools, ...sel].some((t) => PUSH_TOOLS.includes(t));
}

/**
 * Warnings for a team's strict bots (DASH-116): a command their
 * instructions name that their allowed commands don't cover. They don't
 * stop a job: its run would be refused the command, saying so.
 */
function strictWarnings(bots, team) {
  return (bots || [])
    .filter(Boolean)
    .flatMap((bot) => strictCommandWarnings(bot, team));
}

/** The repo checks a bot's steps name, that need the file. */
function repoChecksOf(bot) {
  const steps =
    (bot &&
      bot.checks &&
      Array.isArray(bot.checks.steps) &&
      bot.checks.steps) ||
    [];
  return steps
    .filter(
      (s) =>
        s &&
        s.kind === "check" &&
        s.check &&
        s.check.kind === "repo" &&
        str(s.check.name) &&
        s.check.from !== "workspace" &&
        !s.check.fallback &&
        s.check.ifMissing !== "skip",
    )
    .map((s) => ({ step: s.name || s.check.name, check: s.check }));
}

/**
 * The team's settings with its bots' own tables added (a table of the same
 * name stays the team's, or the first bot's), for the repos to check.
 */
function withBotsTables(team, bots) {
  const base = isObj(team) ? team : {};
  const declared = Array.isArray(base.declared) ? [...base.declared] : [];
  const values = { ...(isObj(base.values) ? base.values : {}) };
  const names = new Set(declared.map((d) => d && d.name));
  for (const bot of bots || []) {
    const own = Array.isArray(bot && bot.settings) ? bot.settings : [];
    const ownValues = isObj(bot && bot.settingValues) ? bot.settingValues : {};
    for (const d of own) {
      if (!d || d.type !== "table" || names.has(d.name)) continue;
      names.add(d.name);
      declared.push(d);
      if (Array.isArray(ownValues[d.name])) values[d.name] = ownValues[d.name];
    }
  }
  return { ...base, declared, values };
}

function settingProblems(bot, team, home) {
  const { missing } = withTeamValues(bot, withBotSettings(team, bot), {
    home,
    picks: {},
  });
  const out = [];
  const said = new Set();
  // What each one lacks, in words ("has no value", a tracker's "is Jira,
  // but no project is chosen").
  const detail = new Map(
    botMissingSettings(bot, team).map((m) => [`${m.owner}|${m.name}`, m]),
  );
  const words = (m, owner) =>
    m.reason === "no-rows"
      ? "has no rows"
      : missingWords(detail.get(`${owner}|${m.name}`) || m);
  const where = (m) =>
    m.owner === "bot" ? "fill it in on its Settings tab" : null;
  for (const m of missing || []) {
    // Filled in by the job (a pick, its item or workspace): not setup.
    if (m.reason && m.reason !== "no-rows") continue;
    said.add(m.name);
    const owner = m.owner === "bot" ? "bot" : "team";
    if (owner === "bot") {
      // The bot's own (DASH-136): "Workspace Bot: Work folder has no value".
      out.push({
        kind: "setting",
        bot: bot.name,
        botId: bot.id,
        owner,
        setting: m.name,
        message: `${bot.name}: ${m.label} ${words(m, "bot")}: ${where(m)}`,
      });
    } else if (m.reason === "no-rows") {
      out.push({
        kind: "setting",
        bot: bot.name,
        botId: bot.id,
        owner,
        setting: m.name,
        message: `${bot.name} uses the ${m.label} table, which has no rows: add one on the team's page`,
      });
    } else {
      out.push({
        kind: "setting",
        bot: bot.name,
        botId: bot.id,
        owner,
        setting: m.name,
        message: `${bot.name} uses ${m.label && m.label !== m.name ? `${m.label} ({${m.name}})` : `{${m.name}}`}, which has no value: fill it in on the team's page`,
      });
    }
  }
  // Its own required settings its text doesn't use (yet).
  for (const m of botMissingSettings(bot, null)) {
    if (said.has(m.name)) continue;
    out.push({
      kind: "setting",
      bot: bot.name,
      botId: bot.id,
      owner: "bot",
      setting: m.name,
      message: `${bot.name}: ${m.label} ${missingWords(m)}: fill it in on its Settings tab`,
    });
  }
  return out;
}

/**
 * A bot's ticket sources (its own "tracker" settings that are filled in
 * with Jira, GitHub or Linear): [{ name, label, source }].
 */
function trackersOf(bot) {
  const own = Array.isArray(bot && bot.settings) ? bot.settings : [];
  const values = isObj(bot && bot.settingValues) ? bot.settingValues : {};
  const out = [];
  for (const s of own) {
    if (!s || s.type !== TRACKER_TYPE) continue;
    const v = Object.prototype.hasOwnProperty.call(values, s.name)
      ? values[s.name]
      : s.default;
    if (trackerEmpty(v) || v.source === "none") continue;
    out.push({
      name: s.name,
      label: s.label || s.name,
      source: v.source,
      value: v,
    });
  }
  return out;
}

/**
 * Is each of a bot's ticket sources connected (DASH-135)? `trackerStatus`
 * (dep) says, per bot and source, { connected, granted }: a provider of
 * that tracker exists in Dash, and the bot has one.
 */
function trackerProblems(bot, trackerStatus) {
  if (typeof trackerStatus !== "function") return [];
  const out = [];
  for (const t of trackersOf(bot)) {
    let st = null;
    try {
      st = trackerStatus(bot, t.source, t.value);
    } catch (_e) {
      st = null;
    }
    if (!st) continue;
    const label = sourceLabel(t.source);
    const base = {
      kind: "tracker",
      bot: bot.name,
      botId: bot.id,
      setting: t.name,
      source: t.source,
    };
    if (st.connected === false) {
      out.push({
        ...base,
        reason: "not-connected",
        message: `${bot.name}: ${label} isn't connected (${t.label}): add ${label} on the Connections page, or choose another source on its Settings tab`,
      });
    } else if (st.granted === false) {
      out.push({
        ...base,
        reason: "not-granted",
        message: `${bot.name}: ${t.label} is ${label}, but it has no ${label} connection: pick one under Connections on its Settings tab`,
      });
    }
  }
  return out;
}

async function gh(fetch, token, path) {
  try {
    const res = await fetch(`https://api.github.com/${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    let body = null;
    try {
      body = await res.json();
    } catch (_e) {
      body = null;
    }
    return { code: res.status, body };
  } catch (e) {
    return { code: 0, body: null, error: (e && e.message) || String(e) };
  }
}

/**
 * Check a team's setup.
 * @param {{ bots: object[], team: object|null, home?: string|null }} p
 *   the team's bots (as saved, with their {names}) and its settings
 * @param {{ providerFailures?: (bot) => Promise<{serverName, message}[]>,
 *           aiProviderOf?: (bot) => string|null,
 *           defaultAiProvider?: string|null,
 *           aiLogin?: (providerId) => Promise<{ ok, problem?, fix? }>,
 *           gitToken?: (bot) => Promise<string|null>,
 *           trackerStatus?: (bot, source) => { connected, granted }|null,
 *           gitState?: (dir) => Promise<object>,
 *           exists?: (path) => boolean,
 *           fetch?: Function }} deps
 * @returns {Promise<{ ok: boolean, problems: object[], off: object[],
 *   repos: object[], checked: object }>}
 */
async function preflight(
  { bots = [], team = null, home = null } = {},
  deps = {},
) {
  const problems = [];
  const list = (bots || []).filter(Boolean);
  const seen = new Set();
  const add = (p) => {
    const k = `${p.kind}|${p.message}`;
    if (seen.has(k)) return;
    seen.add(k);
    problems.push(p);
  };

  // Settings.
  for (const bot of list)
    for (const p of settingProblems(bot, team, home)) add(p);

  // Ticket sources (DASH-135): the tracker is connected, and the bot has it.
  for (const bot of list)
    for (const p of trackerProblems(bot, deps.trackerStatus)) add(p);

  // Providers.
  if (deps.providerFailures) {
    for (const bot of list) {
      let failed = [];
      try {
        failed = (await deps.providerFailures(bot)) || [];
      } catch (e) {
        failed = [
          {
            serverName: "its connections",
            message: (e && e.message) || String(e),
          },
        ];
      }
      for (const f of failed) {
        add({
          kind: "provider",
          bot: bot.name,
          botId: bot.id,
          provider: f.serverName,
          detail: String(f.message || "it didn't start").slice(0, 300),
          message: `${bot.name}'s connection ${f.serverName} isn't working (${String(f.message || "it didn't start").slice(0, 300)}): fix it on the Connections page`,
        });
      }
    }
  }

  // AI logins (DASH-114): one cheap call per AI provider the bots run on,
  // and the user's default, so an expired login fails here, not mid-job.
  const aiOf = deps.aiLogin ? new Map() : null;
  if (deps.aiLogin) {
    const users = new Map();
    const use = (id, who) => {
      if (!id) return;
      if (!users.has(id)) users.set(id, []);
      if (who) users.get(id).push(who);
    };
    if (deps.defaultAiProvider) use(deps.defaultAiProvider, null);
    for (const bot of list) {
      let id = null;
      try {
        id = deps.aiProviderOf ? deps.aiProviderOf(bot) : null;
      } catch (_e) {
        id = null;
      }
      use(id, bot.name);
      if (id) aiOf.set(String(bot.id), id);
    }
    for (const [id, who] of users) {
      let res;
      try {
        res = await deps.aiLogin(id);
      } catch (e) {
        // A check that can't run says nothing about the login.
        res = { ok: true, error: (e && e.message) || String(e) };
      }
      if (!res || res.ok) continue;
      const label = res.label || aiLabel(id);
      const runs = who.length
        ? `${who.join(", ")} ${who.length === 1 ? "runs" : "run"} on ${label}, which`
        : `Your default AI, ${label},`;
      add({
        kind: "ai-login",
        provider: id,
        bots: who,
        problem: res.problem || "can't sign in",
        message: `${runs} ${res.problem || "can't sign in"}: ${res.fix || "sign in to it again"}`,
      });
    }
  }

  // Repos: read, push, and the repo checks on their base branches. The
  // team's tables and its bots' own (DASH-136).
  const withOwn = withBotsTables(team, list);
  const repos = teamRepos(withOwn);
  const doFetch = deps.fetch || (typeof fetch === "function" ? fetch : null);
  const checked = { repos: repos.length, bots: list.length };
  let noToken = false;
  if (repos.length && doFetch) {
    let token = null;
    if (deps.gitToken) {
      for (const bot of list) {
        try {
          token = await deps.gitToken(bot);
        } catch (_e) {
          token = null;
        }
        if (token) break;
      }
    }
    noToken = !token;
    const who = token
      ? "The GitHub connection's token"
      : "Dash (no bot on the team has a GitHub connection)";
    const anyPush = list.some(pushes);
    // A check the team keeps its own copy of (DASH-110) runs from there.
    const teamCopies = (team && team.teamChecks) || {};
    const withChecks = list
      .map((b) => ({
        bot: b,
        checks: repoChecksOf(b).filter((c) => !teamCopies[c.check.name]),
      }))
      .filter((x) => x.checks.length);
    for (const r of repos) {
      const res = await gh(doFetch, token, `repos/${r.slug}`);
      if (res.code !== 200) {
        add({
          kind: "repo-read",
          repo: r.slug,
          code: res.code || null,
          message: res.code
            ? `${who} can't read ${r.slug} (HTTP ${res.code}): ${token ? "add the repo to the token, or check the Repos table's address" : noGithubFix(list, pushes)}`
            : `Dash can't reach GitHub to check ${r.slug}: ${res.error}`,
        });
        continue;
      }
      const perms = (res.body && res.body.permissions) || null;
      if (anyPush && perms && perms.push === false) {
        add({
          kind: "repo-push",
          repo: r.slug,
          message: `${who} can't push to ${r.slug}: add the repo to the token with write access (Contents and Pull requests)`,
        });
      }
      for (const { bot, checks } of withChecks) {
        for (const { step, check } of checks) {
          // The check's base, filled from this repo's row.
          const { bot: filled } = withTeamValues(
            { checks: { steps: [{ kind: "check", check }] } },
            withBotSettings(withOwn, bot),
            { home, picks: { [r.table]: r.key } },
          );
          const fc = (filled.checks && filled.checks.steps[0].check) || check;
          const base =
            (str(fc.base) &&
              !/[{}]/.test(fc.base) &&
              fc.base.replace(/^origin\//, "")) ||
            (res.body && res.body.default_branch) ||
            "main";
          const name = str(fc.name);
          const dir = await gh(
            doFetch,
            token,
            `repos/${r.slug}/contents/${CHECKS_DIR}?ref=${encodeURIComponent(base)}`,
          );
          const names =
            dir.code === 200 && Array.isArray(dir.body)
              ? dir.body.map((e) => e && e.name).filter(Boolean)
              : [];
          if (dir.code !== 200 && dir.code !== 404) {
            add({
              kind: "repo-check",
              repo: r.slug,
              bot: bot.name,
              check: name,
              message: `${who} can't read ${r.slug}'s ${CHECKS_DIR} on ${base} (HTTP ${dir.code}), so ${bot.name}'s "${step}" can't be checked`,
            });
            continue;
          }
          if (!pickFile(names, name)) {
            add({
              kind: "repo-check",
              repo: r.slug,
              bot: bot.name,
              check: name,
              message: `${r.slug} has no ${CHECKS_DIR}/${name} on ${base}, which ${bot.name}'s "${step}" runs: add it to the repo, or give the step a fallback`,
            });
          }
        }
      }
    }
  }
  for (const bot of list) {
    const ask = askOf(bot, team);
    if (ask && !ask.answered)
      add({
        kind: "commands-asked",
        bot: bot.name,
        botId: bot.id,
        message: `${bot.name} isn't allowed to run the ${ask.asks.length === 1 ? "command" : `${ask.asks.length} commands`} its step needs: review and allow ${ask.asks.length === 1 ? "it" : "them"} in Setup, or remove its step`,
      });
  }
  const warnings = strictWarnings(list, team);
  // Shown with the team's values filled in ("npm test", not "{test}").
  const off = offCommands(
    list.map((bot) => {
      try {
        return withTeamValues(bot, withBotSettings(withOwn, bot), { home }).bot;
      } catch (_e) {
        return bot;
      }
    }),
  ).map((o) => ({ ...o, command: shownCommand(o.command, withOwn, { home }) }));
  // The built-in git check reads each copy, unless the caller gives one.
  const repoState = await repoStates(
    withOwn,
    home,
    deps.gitState === undefined
      ? (dir) => require("../checks/kinds/factory").gitState(dir)
      : deps.gitState,
  );
  const workFolder = workFolderState(
    team,
    home,
    deps.exists || ((p) => require("fs").existsSync(p)),
  );
  // The user's providers ({ name, type }): a provider row names its
  // service, "Jira", as the Setup board does.
  let sources = null;
  try {
    sources = deps.providerSources ? deps.providerSources() : null;
  } catch (_e) {
    sources = null;
  }
  // What each bot needs, each thing checked (DASH-337, setupNeeds.js).
  const needs = setupNeeds({
    sources: Array.isArray(sources) ? sources : null,
    bots: list,
    team,
    home,
    problems,
    off,
    workFolder,
    ai: aiOf,
    repos: repos.length && doFetch ? repos : null,
    noToken,
    pushes,
    repoChecksOf: (b) =>
      repoChecksOf(b).filter(
        (c) => !((team && team.teamChecks) || {})[c.check.name],
      ),
    aiLabel,
    trackersOf,
  });
  return {
    ok: problems.length === 0,
    problems,
    warnings,
    off,
    repos: repoState,
    workFolder,
    needs,
    checked,
  };
}

const WORK_FOLDER_NAMES = ["workRoot", "workFolder"];

/** The team's work folder and whether it's there (DASH-337), or null. */
function workFolderState(team, home, exists) {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const values = (team && isObj(team.values) && team.values) || {};
  const s = declared.find(
    (d) =>
      d &&
      d.type === "folder" &&
      (WORK_FOLDER_NAMES.includes(d.name) ||
        /^work folder$/i.test(str(d.label))),
  );
  if (!s) return null;
  const raw = Object.prototype.hasOwnProperty.call(values, s.name)
    ? values[s.name]
    : s.default;
  let path = str(raw);
  if (!path) return null;
  if (home && (path === "~" || /^~[/\\]/.test(path)))
    path = `${home}${path.slice(1)}`;
  let there = false;
  try {
    there = !!exists(path);
  } catch (_e) {
    there = false;
  }
  return {
    name: s.name,
    label: s.label || "Work folder",
    path,
    shown:
      home && (path === home || path.startsWith(`${home}/`))
        ? `~${path.slice(home.length)}`
        : path,
    exists: there,
  };
}

const filesText = (n) => `${n} uncommitted file${n === 1 ? "" : "s"}`;

/**
 * The team's repo copies and their state (DASH-337), from `gitStateOf(dir)`
 * (factory.js gitState): [{ key, ok, text }]. A copy that isn't there yet
 * is fine (Dash makes it before the first job); one on another branch, or
 * with uncommitted files, isn't ok, though a job resets it first.
 */
async function repoStates(team, home, gitStateOf) {
  if (typeof gitStateOf !== "function") return [];
  let plan = null;
  try {
    plan = repoCopyPlan(team, { home });
  } catch (_e) {
    plan = null;
  }
  const out = [];
  for (const row of (plan && plan.rows) || []) {
    const key = row.key;
    if (row.problem) {
      out.push({ key, ok: false, text: `${key}: ${row.problem}` });
      continue;
    }
    let st = null;
    try {
      st = await gitStateOf(row.dir);
    } catch (e) {
      st = { error: (e && e.message) || String(e) };
    }
    if (!st || st.missing) {
      out.push({
        key,
        ok: true,
        text: `${key}: no copy yet (Dash makes it before the first job)`,
      });
      continue;
    }
    if (st.error) {
      out.push({ key, ok: false, text: `${key}: ${st.error}` });
      continue;
    }
    const n = (st.uncommitted || []).length;
    const on =
      st.branch === "HEAD" ? "on no branch" : `on ${st.branch || "no branch"}`;
    const away = row.baseBranch && st.branch !== row.baseBranch;
    out.push({
      key,
      ok: !n && !away,
      text: `${key}: ${n ? filesText(n) : "clean"}, ${on}${away ? ` (not ${row.baseBranch})` : ""}`,
    });
  }
  return out;
}

/**
 * What to do when no bot has a GitHub provider and a repo can't be read
 * (DASH-244): a private repo is read through a team bot's GitHub provider,
 * so say which bot to give it to.
 */
function noGithubFix(list, pushes) {
  const pusher = (list || []).find((b) => b && pushes(b));
  const who = pusher ? pusher.name : (list && list[0] && list[0].name) || "";
  return `if it's private, Dash reads it through a GitHub connection on one of the team's bots. Add one on the Connections page (a token with read access to this repo${pusher ? ", and write to push" : ""}), then tick it on ${who ? `${who}${pusher ? ", which pushes" : ""}` : "a bot on the team"}`;
}

/** Problems as the lines a failed job (or the Check setup button) shows. */
function preflightText(problems, warnings = [], off = []) {
  const list = problems || [];
  const offLine = offCommandsLine(off);
  const warn =
    (warnings || []).length || offLine
      ? [
          "Worth a look:",
          ...(warnings || []).map((w) => `- ${w.message}`),
          ...(offLine ? [`- ${offLine}`] : []),
        ]
      : [];
  if (!list.length) return ["The team's setup is good.", ...warn].join("\n");
  return [
    `The team's setup has ${list.length} problem${list.length === 1 ? "" : "s"}, so the job didn't start:`,
    ...list.map((p) => `- ${p.message}`),
    ...warn,
  ].join("\n");
}

module.exports = {
  preflight,
  settingProblems,
  preflightText,
  teamRepos,
  pushes,
  repoChecksOf,
  strictWarnings,
  trackersOf,
  trackerProblems,
  repoStates,
  workFolderState,
};
