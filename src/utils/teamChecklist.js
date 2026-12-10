/**
 * teamChecklist.js — the team page's "Set up this team" checklist
 * (DASH-120, mockup 2): what each step says and whether it's done.
 *
 *   1. Bots that need something from you: a card per bot with required
 *      settings of its own (DASH-136), and the team's old settings if any
 *   2. Check setup
 *   3. Repo checks (only when the team has repos)
 *   4. Run a self-test
 *
 * Generic: any team, whatever its bots. Pure, no React.
 */
import { botMissingSettings, settingsOfBot } from "./botSettings";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const skipped = (b) => !b || b.role === "lead" || b.system === "dash-team";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * One card per bot that has a required setting of its own, or one of its
 * own that's empty and used: the bot's settings as the user is editing them
 * (`drafts[botId]`, else as saved), and what's still empty.
 * @param {object[]} bots   the team's bots, as saved
 * @param {object} [drafts] { [botId]: settingValues } being edited
 * @returns {{ botId, name, about, declared, values, missing, ready, dirty }[]}
 */
export function botSetupCards(bots, drafts = {}) {
  const out = [];
  for (const bot of Array.isArray(bots) ? bots : []) {
    if (skipped(bot)) continue;
    const own = settingsOfBot(bot);
    if (!own.declared.length) continue;
    const key = String(bot.id);
    const dirty = isObj(drafts) && isObj(drafts[key]);
    const values = dirty ? drafts[key] : own.values;
    const missing = botMissingSettings(
      { ...bot, settingValues: values },
      null,
    ).filter((m) => m.owner === "bot");
    const savedMissing = dirty
      ? botMissingSettings(bot, null).filter((m) => m.owner === "bot")
      : missing;
    const required = own.declared.some((s) => s.required === true);
    if (!required && !missing.length && !savedMissing.length) continue;
    out.push({
      botId: bot.id,
      name: bot.name || bot.id,
      about: typeof bot.description === "string" ? bot.description : "",
      declared: own.declared,
      values,
      missing,
      ready: missing.length === 0,
      dirty,
    });
  }
  return out;
}

/** "1 to fill in" / "✓ Ready" for a card. */
export function cardState(card) {
  if (!card) return "";
  return card.ready ? "✓ Ready" : `${card.missing.length} to fill in`;
}

/** Has a draft changed anything from the saved values? */
export function draftChanged(saved, draft) {
  const a = isObj(saved) ? saved : {};
  const b = isObj(draft) ? draft : {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return true;
  }
  return false;
}

/**
 * The steps, each { key, title, done, state }, and how many are done.
 * @param {object} p
 * @param {object[]} p.cards       botSetupCards (as saved: drafts don't count)
 * @param {number} [p.teamEmpty]   team settings with no value (old, DASH-57)
 * @param {object|null} [p.check]  the last Check setup ({ ok, problems, off })
 * @param {object|null} [p.repos]  { shown, missing, closed } repo checks:
 *   shown when the team has repos; missing = repos with no checks;
 *   closed = team checks whose PR was closed without merging
 * @param {object|null} [p.test]   the team's settings ({ lastTest, untested })
 */
export function checklistSteps({
  cards = [],
  teamEmpty = 0,
  check = null,
  repos = null,
  test = null,
} = {}) {
  const steps = [];
  const waiting = cards.filter((c) => !c.ready).length;
  steps.push({
    key: "settings",
    title: "Bots that need something from you",
    done: waiting === 0 && !teamEmpty,
    state:
      waiting || teamEmpty
        ? [
            waiting ? plural(waiting, "bot to fill in", "bots to fill in") : "",
            teamEmpty
              ? plural(teamEmpty, "team setting", "team settings") + " empty"
              : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : "Nothing to fill in",
  });
  // Commands that came with a package and are off (DASH-125) count as one
  // more thing to fix: jobs still start, but wait for your approval.
  const off = check && Array.isArray(check.off) && check.off.length ? 1 : 0;
  const n =
    (check && Array.isArray(check.problems) ? check.problems.length : 0) + off;
  const good = !!(check && check.ok === true) && !off;
  steps.push({
    key: "check",
    title: "Check setup",
    done: good,
    state: !check
      ? "Not checked yet"
      : good
        ? "The setup is good"
        : plural(n, "problem", "problems") + " to fix",
  });
  if (repos && repos.shown) {
    const missing = repos.missing || 0;
    const closed = repos.closed || 0;
    steps.push({
      key: "repos",
      title: "Repo checks",
      done: !missing && !closed,
      state: missing
        ? plural(missing, "repo has", "repos have") + " no checks yet"
        : closed
          ? plural(closed, "check needs", "checks need") + " a choice"
          : "Every repo has its checks",
    });
  }
  const tested = !!(test && test.lastTest && test.lastTest.at);
  const untested = !!(test && test.untested);
  steps.push({
    key: "test",
    title: "Run a self-test",
    done: tested && !untested,
    state: untested ? "Untested change" : tested ? "Tested" : "Not tested yet",
  });
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length };
}

/**
 * The self-test's item field (DASH-121): its label and hint, from the
 * package when it says, never one team's own ticket.
 *   - a setting named `testItem` (the team's, or one of its bots'): its
 *     label, and its description as the hint;
 *   - else, when a bot takes tickets (a tracker setting, DASH-135):
 *     "Test ticket" / "A ticket in your sandbox project";
 *   - else "Test item" / "A test ticket key".
 * @param {{ bots?: object[], team?: object|null }} p  team: { declared }
 */
export function testItemField({ bots = [], team = null } = {}) {
  const teamDeclared =
    (isObj(team) && Array.isArray(team.declared) && team.declared) || [];
  const all = [
    ...teamDeclared,
    ...(Array.isArray(bots) ? bots : [])
      .filter((b) => !skipped(b))
      .flatMap((b) => settingsOfBot(b).declared),
  ].filter(Boolean);
  const declared = all.find((s) => s.name === "testItem");
  if (declared) {
    return {
      label: declared.label || "Test item",
      placeholder:
        (typeof declared.description === "string" &&
          declared.description.trim()) ||
        "A test ticket key",
    };
  }
  if (all.some((s) => s.type === "tracker")) {
    return {
      label: "Test ticket",
      placeholder: "A ticket in your sandbox project",
    };
  }
  return { label: "Test item", placeholder: "A test ticket key" };
}

/**
 * Why Run self-test can't start yet (DASH-121), or null when it can: it
 * runs only on a setup that's filled in, saved and passed Check setup
 * (and it checks again before it starts).
 * @param {object} p
 * @param {number} [p.waiting]   bots with a required setting still empty
 * @param {number} [p.teamEmpty] the team's empty settings
 * @param {boolean} [p.dirty]    unsaved settings on the page
 * @param {object|null} [p.check] the last Check setup
 * @param {string} [p.item]      the test item typed
 * @param {string|null} [p.scheduleOnly]  why only its schedule starts it
 *   (DASH-321), or null
 */
export function selfTestBlock({
  scheduleOnly = null,
  waiting = 0,
  teamEmpty = 0,
  dirty = false,
  check = null,
  item = "",
} = {}) {
  if (scheduleOnly) return scheduleOnly;
  if (dirty) return "Save your changes in step 1 first.";
  if (waiting || teamEmpty) return "Fill in the settings in step 1 first.";
  if (!check) return "Run Check setup in step 2 first.";
  if (check.ok === false) {
    const n = Array.isArray(check.problems) ? check.problems.length : 0;
    return n
      ? `Fix the ${plural(n, "problem", "problems")} in step 2 first.`
      : "Fix what Check setup found in step 2 first.";
  }
  if (!String(item || "").trim()) return "Type a test item first.";
  return null;
}

/** "1 of 4 done · do them in order" / "All 4 done". */
export function checklistLine({ done, total }) {
  return done >= total
    ? `All ${total} done`
    : `${done} of ${total} done · do them in order`;
}

// ---- The Team setup board (DASH-311) ---------------------------------------

// Check setup problems that are about a connection: the tools step's.
const TOOL_PROBLEMS = new Set([
  "provider",
  "tracker",
  "repo-read",
  "repo-push",
]);

/**
 * The tools a team's bots use (their providers), each named once, in the
 * team's order: "GitHub · Jira" on the board's first step.
 * @param {object[]} bots  the team's bots (leads and Dash team bots left out)
 */
export function teamTools(bots = []) {
  const out = [];
  for (const b of Array.isArray(bots) ? bots : []) {
    if (skipped(b)) continue;
    for (const name of Array.isArray(b.mcpServers) ? b.mcpServers : []) {
      if (typeof name === "string" && name && !out.includes(name))
        out.push(name);
    }
  }
  return out;
}

/** The last Check setup's problems about a connection. */
export function toolProblems(check) {
  return isObj(check) && Array.isArray(check.problems)
    ? check.problems.filter((p) => p && TOOL_PROBLEMS.has(p.kind))
    : [];
}

/**
 * The board's five steps (TeamSetup board, DASH-311), each { key, title,
 * done }, and how many are done: the Team setup sheet numbers them and the
 * team strip's "● Setup N/5" counts them, from the same facts.
 *
 *   1. Connect the tools: every provider the bots use started at the last
 *      Check setup (a team whose bots use none has nothing to connect).
 *   2. Check the bots: the last Check setup passed, no package command is
 *      off, and no bot has a required setting empty.
 *   3. How the team runs: none of the team's own settings is empty.
 *   4. Run a first job: a self-test passed since the last change.
 *   5. Go live: none of the team's bots is paused.
 *
 * @param {object} p
 * @param {object[]} [p.bots]       the team's bots, as saved
 * @param {object|null} [p.check]   the last Check setup ({ ok, problems, off })
 * @param {object|null} [p.team]    its team settings ({ declared, values,
 *   lastTest, untested })
 * @param {number} [p.paused]       how many of its bots are paused
 */
export function setupSteps({
  bots = [],
  check = null,
  team = null,
  paused = 0,
} = {}) {
  const tools = teamTools(bots);
  const checked = isObj(check) && typeof check.ok === "boolean";
  const off = checked && Array.isArray(check.off) && check.off.length > 0;
  const waiting = botSetupCards(bots).filter((c) => !c.ready).length;
  const declared =
    (isObj(team) && Array.isArray(team.declared) && team.declared) || [];
  const values = (isObj(team) && isObj(team.values) && team.values) || {};
  const teamEmpty = declared.filter((s) => {
    if (!s || s.type === "boolean") return false;
    const v = Object.prototype.hasOwnProperty.call(values, s.name)
      ? values[s.name]
      : s.default;
    return (
      v === undefined ||
      v === null ||
      v === "" ||
      (Array.isArray(v) && !v.length)
    );
  }).length;
  const tested = !!(isObj(team) && isObj(team.lastTest) && team.lastTest.at);
  const untested = !!(isObj(team) && team.untested);
  const steps = [
    {
      key: "tools",
      title: "Connect the tools",
      done: !tools.length || (checked && toolProblems(check).length === 0),
    },
    {
      key: "bots",
      title: "Check the bots",
      done: checked && check.ok === true && !off && waiting === 0,
    },
    { key: "runs", title: "How the team runs", done: teamEmpty === 0 },
    { key: "test", title: "Run a first job", done: tested && !untested },
    { key: "live", title: "Go live", done: !(paused > 0) },
  ];
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, teamEmpty, waiting };
}

/** The strip's Setup button: "Setup 4/5". */
export function setupCountText({ done, total }) {
  return `Setup ${done}/${total}`;
}

export default checklistSteps;
