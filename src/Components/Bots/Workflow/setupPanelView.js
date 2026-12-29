/**
 * setupPanelView.js — what the Workflow's Setup panel, its header button
 * and its "can't take work yet" banner show (DASH-337; the owner's call,
 * 2026-12-15: no test item and no test job, each thing a bot needs is
 * checked on its own). Pure: the team's last Check setup (its `needs`,
 * electron/bots/setupNeeds.js, kept in teamSetupStore), the workflow's
 * line and its setup status go in; groups, rows and words come out.
 *
 *   setupGroups   a group per step's bot, in workflow order (the lead
 *                 isn't a step): { botId, name, items, fails }
 *   problemList   the problems to fix, each once ("fixing one fixes it for
 *                 every bot that needs it"): [{ need, bot, todo }]
 *   setupFails    can't the team take work yet (the banner, Resume)?
 *   bannerText    the banner's reason: "Coder: connect GitHub."
 *   setupLabel    the header button: "Setup · Ready" / "Setup · 2 to fix"
 *   fixOf         a failing row's fix: { label, to }
 */
import { CONNECT_TYPE } from "../TrackerSetting";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isLead = (b) => !b || b.role === "lead" || b.system === "dash-team";

/** A check that ran (not "not checked yet", not an error). */
export const checkedOf = (check) =>
  isObj(check) && typeof check.ok === "boolean";

/**
 * Items for a bot when the check has no `needs` (an older Dash) or there's
 * no check yet: its settings as saved now, and its problems.
 */
function fallbackItems(bot, check, status) {
  const items = [];
  const st = ((status && status.bots) || []).find(
    (b) => b && String(b.botId) === String(bot.id),
  );
  for (const m of (st && st.missing) || []) {
    items.push({
      key: `setting:${m.name}`,
      kind: "setting",
      label: m.label || m.name,
      ok: false,
      text: m.type === "table" ? "No rows yet" : "Empty",
      setting: m.name,
      owner: m.owner || "team",
      type: m.type || "text",
      need:
        m.owner === "bot" ? `set:${bot.id}:${m.name}` : `set:team:${m.name}`,
      todo: `fill in ${m.label || m.name}`,
    });
  }
  const problems =
    isObj(check) && Array.isArray(check.problems) ? check.problems : [];
  problems
    .filter(
      (p) =>
        p &&
        p.kind !== "setting" &&
        p.message &&
        ((p.botId != null && String(p.botId) === String(bot.id)) ||
          p.bot === bot.name),
    )
    .forEach((p, i) =>
      items.push({
        key: `other:${i}`,
        kind: p.kind,
        label: "Setup",
        ok: false,
        text: p.message,
        need: `other:${p.kind}|${p.message}`,
        todo: "fix its setup",
        ...(p.provider ? { provider: p.provider } : {}),
      }),
    );
  return items;
}

/** The bot that's turned on or off for this one: a helper for its step. */
export const switchOf = (bot) =>
  (isObj(bot.doesJob) && bot.doesJob.bot) || bot.id;
export const isOff = (bot, pausedIds) => pausedIds.has(switchOf(bot));

/** Whether a step's bot is on: a package's bots come turned off. */
function onRow(bot, pausedIds) {
  const owner = switchOf(bot);
  const ok = !isOff(bot, pausedIds);
  return {
    key: "on",
    kind: "on",
    label: "Turned on",
    ok,
    text: ok ? "On" : "Off",
    owner,
    need: `on:${owner}`,
    todo: "turn it on",
  };
}

/** The bots that are off, each once: [{ id, name }]. */
export const offBotsOf = (groups) =>
  (groups || []).flatMap((g) =>
    (g.items || [])
      .filter((i) => i && i.kind === "on" && !i.ok)
      .map((i) => ({ id: i.owner, name: g.name })),
  );

/** "Triage, Coder, Tester, Planner, Designer and 3 more" */
export function namesText(names, most = 5) {
  const more = names.length - most;
  if (more > 0) return `${names.slice(0, most).join(", ")} and ${more} more`;
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
    : names.join("");
}

/**
 * The Setup panel's groups: each step's bot on the line, in order, with
 * one item per thing it needs (✓ or ✗). What's no one bot's goes under the
 * first step's bot (it runs first).
 * @param {object} p
 * @param {object|null} p.check   the last Check setup ({ ok, needs, … })
 * @param {object[]} p.line       the workflow's bots, in order
 * @param {object|null} [p.status] teamSetupStatus (as saved now)
 * @param {Set<string>|null} [p.pausedIds]  the bots that are off now: each
 *   card then starts with whether its bot is on. Null (a whole team that's
 *   paused has Resume) leaves that row out.
 * @returns {{ botId, name, items: object[], fails: number }[]}
 */
export function setupGroups({
  check = null,
  line = [],
  status = null,
  pausedIds = null,
} = {}) {
  const needs = checkedOf(check) && isObj(check.needs) ? check.needs : null;
  const byId = new Map(
    ((needs && needs.bots) || [])
      .filter(Boolean)
      .map((b) => [String(b.botId), b]),
  );
  const groups = (Array.isArray(line) ? line : [])
    .filter((b) => !isLead(b))
    // A helper on the line more than once needs the same each time.
    .filter(
      (b, i, all) =>
        !b.doesJob ||
        all.findIndex((x) => x.doesJob?.bot === b.doesJob.bot) === i,
    )
    .map((bot) => {
      const n = byId.get(String(bot.id));
      const items = n
        ? (n.items || []).filter(Boolean)
        : fallbackItems(bot, checkedOf(check) ? check : null, status);
      return {
        botId: bot.id,
        name: bot.name || String(bot.id),
        items: pausedIds ? [onRow(bot, pausedIds), ...items] : items,
      };
    });
  const team = ((needs && needs.team) || []).filter(Boolean);
  if (groups.length && team.length)
    groups[0] = { ...groups[0], items: [...groups[0].items, ...team] };
  return groups.map((g) => ({ ...g, fails: problemList([g]).length }));
}

/** The problems to fix, each once, in workflow order. */
export function problemList(groups) {
  const out = [];
  for (const g of groups || []) {
    for (const it of (g && g.items) || []) {
      if (!it || it.ok !== false) continue;
      const need = it.need || `${g.botId}:${it.key}`;
      if (out.some((p) => p.need === need)) continue;
      out.push({ need, bot: g.name, todo: it.todo || "fix its setup" });
    }
  }
  return out;
}

/**
 * Can't the team take work yet? Something a step's bot needs fails; or,
 * with no check yet, a bot has a required setting empty (as saved now).
 * Whether it was tested never counts.
 */
export function setupFails({ groups = [], check = null, status = null } = {}) {
  if (problemList(groups).length) return true;
  return !checkedOf(check) && !!(status && status.ready === false);
}

/** The banner's reason: "Coder: connect GitHub, and 2 more. Setup shows each." */
export function bannerText(problems) {
  const list = Array.isArray(problems) ? problems : [];
  if (!list.length) return "";
  const first = `${list[0].bot}: ${list[0].todo}`;
  return list.length === 1
    ? `${first}.`
    : `${first}, and ${list.length - 1} more. Setup shows each.`;
}

/** The header button's words. */
export function setupLabel({ checking = false, checked = true, count = 0 }) {
  if (count) return `Setup · ${count} to fix`;
  if (!checked) return checking ? "Setup · Checking…" : "Setup";
  return "Setup · Ready";
}

/**
 * A failing row's fix: the app's own place to create or edit it (the
 * owner's call, 2026-12-15: nothing is created in the panel). Closing
 * Settings brings you back, and the setup is checked again.
 *   { createProvider: type }  Settings › Providers, adding that service
 *   { page: "providers", providerName? }  Settings › Providers, at it
 *   { settings: "ai-assistant" }          Settings › AI
 *   { dashboardSettings: "team" }  Dashboard settings › Team (a shared
 *                            value: the work folder, a team setting)
 *   { botId, tab? }          the bot's window (its own settings, or
 *                            "tools")
 *   { switchOn: [botId] }    that bot turned on, here
 *   { allow: item }          "Allow the Coder's commands?", here
 *   { turnOn: true }         "Turn on the package's commands?", here
 * or null.
 * @param {object} item
 * @param {string|number} botId  the group's bot
 */
export function fixOf(item, botId) {
  if (!item || item.ok !== false) return null;
  const go = (to) => ({ label: "Go to it", to });
  switch (item.kind) {
    case "ai-login":
      return { label: "Sign in", to: { settings: "ai-assistant" } };
    case "provider":
      // Not in this Dash yet: add it (the board's Connect, mark 83).
      if (item.connect)
        return { label: "Connect", to: { createProvider: item.connect } };
      return go({ page: "providers", providerName: item.provider || null });
    case "tracker":
      if (item.reason === "not-connected" && CONNECT_TYPE[item.source])
        return {
          label: "Connect",
          to: { createProvider: CONNECT_TYPE[item.source] },
        };
      return go({ botId, tab: "tools" });
    case "setting":
      // A shared value is set in Dashboard settings › Team (the board's
      // "Set in Team", mark 83); a bot's own setting in its window.
      return item.setting && item.owner !== "bot"
        ? { label: "Set in Team", to: { dashboardSettings: "team" } }
        : { label: "Fill in", to: { botId } };
    case "repo":
      if (item.connect)
        return { label: "Connect", to: { createProvider: item.connect } };
      return go({ page: "providers" });
    case "repo-read":
    case "repo-push":
      return go({ page: "providers" });
    case "repo-check":
      return go({ botId });
    case "on":
      return { label: "Turn on", to: { switchOn: [item.owner] } };
    case "commands-asked":
      return { label: "Review and allow", to: { allow: item } };
    case "commands":
      return { label: "Review and turn on", to: { turnOn: true } };
    default:
      return item.provider
        ? go({ page: "providers", providerName: item.provider })
        : go({ botId });
  }
}
