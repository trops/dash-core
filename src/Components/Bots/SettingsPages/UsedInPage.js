import React, { useEffect, useState } from "react";
import {
  AlertBanner,
  Button2,
  Card,
  ListRow,
  useDashTokens,
} from "@trops/dash-react";
import { lineBots, lineSteps } from "../Workflow/workflowModel";
import { isHandOnSub } from "../triggerActionView";
import {
  TRACKER_INFO,
  TRACKER_TYPE,
  trackerEmpty,
} from "../../../utils/trackerSetting";

/**
 * Used in (DASH-338, screen map mark 24; dash-react `Screens/Screen map ›
 * Bot Used In`): every team the bot is on and what that team adds — its
 * repos, its work folder and the bot's place there (step N of its
 * workflow, its lead, or not in the workflow). A bot on a team is a
 * member, never a copy (John, 2026-12-11): its own settings are the same
 * on every team. Two of its teams in one work folder get a warning, never
 * a block (W2).
 *
 * Today a bot is on one team (`bot.workspaceId`); DASH-347 lets it be on
 * several. `botTeamIds` is the one place here that reads membership, so
 * the rows, the title's "On N teams: …" and the footer's "Saving changes
 * … on N teams" (25) follow it when that lands.
 */

const EMPTY = [];
const has = (v) => v !== null && v !== undefined && v !== "";

/** The ids of the teams (dashboards) a bot is on. */
export function botTeamIds(bot) {
  if (!bot) return [];
  return has(bot.workspaceId) ? [String(bot.workspaceId)] : [];
}

/** Is `bot` on team `wsId`? */
export function isOnTeam(bot, wsId) {
  return botTeamIds(bot).includes(String(wsId));
}

/**
 * One row per team the bot is on, in its membership order.
 *
 * @param {object} bot
 * @param {object[]} bots  every bot
 * @param {object[]} workspaces  dashboards ({ id, name })
 * @param {object} [names]  { [workspaceId]: its workflow's name } (team
 *   settings' workflowName); the dashboard's name otherwise
 * @returns {Array<{ key, team, workflow, step, lead, place, ws }>}
 *   `step` is 1-based, or null when the bot isn't on the team's line
 */
export function usedIn(bot, bots = [], workspaces = [], names = {}) {
  // A Dash team role: on the Dash team, which has no dashboard to open.
  if (bot && bot.system === "dash-team") {
    return [
      {
        key: "dash-team",
        team: "Dash team",
        workflow: null,
        step: null,
        lead: false,
        dashTeam: true,
        place: DASH_TEAM_PLACES[bot.role] || "its role",
        ws: null,
      },
    ];
  }
  const isLead = !!bot && bot.role === "lead";
  return botTeamIds(bot).map((id) => {
    const ws = (workspaces || []).find((w) => w && String(w.id) === id) || {
      id: bot.workspaceId,
      name: "Its dashboard",
    };
    const workflow = (names && names[id]) || ws.name;
    const team = (bots || []).filter((b) => b && isOnTeam(b, id));
    // Its row number on the Workflow, checks and stops counted ("step 5 of
    // Fix DASH bugs", as the Workflow numbers it).
    const at = isLead
      ? -1
      : lineSteps(lineBots(team)).findIndex(
          (s) => s.k === "bot" && s.botId === bot.id,
        );
    const step = at < 0 ? null : at + 1;
    return {
      key: id,
      team: ws.name,
      workflow,
      step,
      lead: isLead,
      place: isLead
        ? "its lead"
        : step
          ? `step ${step} of ${workflow}`
          : "not in the workflow",
      ws,
    };
  });
}

// A Dash team role's place, in the board's words.
const DASH_TEAM_PLACES = {
  dashlead: "its lead",
  planner: "plans",
  scout: "looks around",
  builder: "builds",
  checker: "checks",
};

/** Why a Dash team row has no Open (the board's tooltip). */
export const DASH_TEAM_NO_OPEN =
  "Part of Dash itself; it has no dashboard to open";

/** Is the bot a step in any of its teams' workflows? */
export const inAnyWorkflow = (rows = []) => rows.some((r) => !!r.step);

const cleanPath = (p) =>
  String(p || "")
    .trim()
    .replace(/[\\/]+$/, "");
const REPO_RE =
  /^(?:https:\/\/github\.com\/|git@github\.com:)[A-Za-z0-9_.-]+\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

/**
 * A team's shared values (`bots.getTeamValues`: { declared, values }) as
 * what it adds to its bots: its work folder (the first folder value) and
 * its repos (the GitHub links in its tables, by repo name).
 */
export function teamShared(team) {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || EMPTY;
  const values = (team && team.values) || {};
  let folder = null;
  const repos = [];
  // Every other value with something in it: { name, text } as "<label>:
  // <value>" (a tracker as "Jira project: DASH").
  const others = [];
  for (const d of declared) {
    if (!d || !d.name) continue;
    const v = Object.prototype.hasOwnProperty.call(values, d.name)
      ? values[d.name]
      : d.default;
    if (d.type === "folder") {
      if (!folder && cleanPath(v)) folder = cleanPath(v);
      continue;
    }
    if (d.type === TRACKER_TYPE) {
      const info = !trackerEmpty(v) && TRACKER_INFO[v.source];
      if (info && info.project && String(v.project || "").trim())
        others.push({
          name: d.name,
          text: `${info.label} ${info.project.toLowerCase()}: ${String(v.project).trim()}`,
        });
      continue;
    }
    if (d.type !== "table") {
      if (d.type === "boolean" || v === undefined || v === null) continue;
      const t = String(v).trim();
      if (t) others.push({ name: d.name, text: `${d.label || d.name}: ${t}` });
      continue;
    }
    const urls = (d.columns || []).filter((c) => c && c.type === "url");
    const rows = Array.isArray(values[d.name]) ? values[d.name] : EMPTY;
    for (const row of rows) {
      for (const c of urls) {
        const m = String((row && row[c.name]) || "")
          .trim()
          .match(REPO_RE);
        if (m) {
          if (!repos.includes(m[1])) repos.push(m[1]);
          break;
        }
      }
    }
  }
  return { folder, repos, values: others };
}

const USE_RE = /\{([A-Za-z][A-Za-z0-9_]*)(?:\.[A-Za-z][A-Za-z0-9_]*)?\}/g;

/**
 * The team values a bot reads: each {name} (or {name.field}) in its
 * instructions, folders, checks, steps and its schedules' and events'
 * prompts — the parts the engine fills in (teamValues.js usedParts).
 */
export function botReads(bot) {
  const names = new Set();
  if (!bot) return names;
  const text = JSON.stringify([
    bot.instructions,
    bot.projects,
    bot.checks,
    bot.step,
    bot.setup,
    bot.teardown,
    bot.always,
    (bot.schedules || []).map((x) => x && x.prompt),
    (bot.subscriptions || []).map((x) => x && x.note),
  ]);
  for (const m of text.matchAll(USE_RE)) names.add(m[1]);
  return names;
}

/**
 * How a bot that's in no workflow starts: "schedule" (its own schedule),
 * "events" (events it listens for, other than a hand-on), or null (the
 * lead, or you, run it).
 */
export function ownStart(bot) {
  if (!bot) return null;
  if ((bot.schedules || []).some((x) => x && x.cron)) return "schedule";
  if ((bot.subscriptions || []).some((x) => x && !isHandOnSub(x)))
    return "events";
  return null;
}
const OWN_START = {
  schedule: "Runs on its own schedule",
  events: "Runs on its own events",
};

/**
 * What a team adds, in the board's words: "Works in dash-core,
 * dash-electron · ~/Code/dash", each value the bot reads ("Jira project:
 * DASH", "Index: products-prod"), "Run by the lead · ~/Code/dash" (not in
 * the workflow; "Runs on its own schedule" when it has one), "Talks to you
 * for this team" (its lead) or "Built into Dash" (a Dash team role). Null
 * when the team adds nothing to show.
 */
export function teamAdds(row, shared = {}, bot = null) {
  if (row.dashTeam) return "Built into Dash";
  if (row.lead) return "Talks to you for this team";
  const { folder = null, repos = [], values = [] } = shared || {};
  const reads = botReads(bot);
  const own = row.step ? null : OWN_START[ownStart(bot)];
  const parts = [
    row.step
      ? repos.length
        ? `Works in ${repos.join(", ")}`
        : null
      : own || "Run by the lead",
    ...values.filter((v) => reads.has(v.name)).map((v) => v.text),
    folder,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

const andList = (names) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * W2: two of the bot's teams in one work folder. A warning, never a block.
 * @param {Array<{ team, folder }>} teams
 */
export function sharedFolderNote(teams = []) {
  const byFolder = new Map();
  for (const t of teams) {
    const f = cleanPath(t && t.folder);
    if (!f) continue;
    if (!byFolder.has(f)) byFolder.set(f, []);
    byFolder.get(f).push(t.team);
  }
  const hit = [...byFolder.entries()].find(([, names]) => names.length > 1);
  if (!hit) return null;
  const [folder, names] = hit;
  return `${andList(names)} both use ${folder}. If both teams run a job at the same time, they can overwrite each other's changes.`;
}

/** The title's "On 2 teams: Code Factory, Probe" (25), or null for one. */
export function teamsLine(names = []) {
  return names.length > 1
    ? `On ${names.length} teams: ${names.join(", ")}`
    : null;
}

/** The footer's "Saving changes Coder on 2 teams: …" (25), or null. */
export function savingNote(name, names = []) {
  return names.length > 1
    ? `Saving changes ${name || "this bot"} on ${names.length} teams: ${names.join(", ")}`
    : null;
}

/**
 * Each of the bot's teams' workflow name and shared values, read once per
 * set of teams: { [workspaceId]: { workflowName, shared } }.
 */
export function useTeamFacts(bot) {
  const ids = botTeamIds(bot).join("|");
  const [facts, setFacts] = useState({});
  useEffect(() => {
    let alive = true;
    const b = typeof window !== "undefined" && window.mainApi?.bots;
    if (!b || !ids) return undefined;
    Promise.all(
      ids.split("|").map(async (id) => {
        const [settings, values] = await Promise.all([
          b.getTeamSettings
            ? Promise.resolve(b.getTeamSettings(id)).catch(() => null)
            : null,
          b.getTeamValues
            ? Promise.resolve(b.getTeamValues(id)).catch(() => null)
            : null,
        ]);
        return [
          id,
          {
            workflowName: (settings && settings.workflowName) || null,
            shared: teamShared(values),
          },
        ];
      }),
    )
      .then((pairs) => alive && setFacts(Object.fromEntries(pairs)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ids]);
  return facts;
}

/** { [workspaceId]: workflow name } from useTeamFacts. */
export const workflowNames = (facts = {}) =>
  Object.fromEntries(
    Object.entries(facts)
      .filter(([, f]) => f && f.workflowName)
      .map(([id, f]) => [id, f.workflowName]),
  );

/**
 * Used in: one row per team — "<team> · <its place>", what the team adds
 * under it, and Open (that team's workflow; greyed for the Dash team,
 * which has no dashboard) — then W2's warning when two
 * of its teams share a work folder. Read-only.
 */
export const UsedInPage = ({
  bot,
  rows = EMPTY,
  facts = {},
  onOpenInBotsView = null,
}) => {
  const t = useDashTokens();
  const name = bot.name || "This bot";
  // Open: the host's (its team's workflow), else the app's "open this
  // dashboard's team" request (DashboardStage answers it).
  const openTeam =
    onOpenInBotsView ||
    ((ws) =>
      ws &&
      window.dispatchEvent(
        new CustomEvent("dash:open-bots-view", {
          detail: { workspaceId: ws.id, botId: null },
        }),
      ));
  const teams = rows.map((r) => {
    const shared = (facts[r.key] || {}).shared || {};
    return {
      ...r,
      folder: shared.folder || null,
      adds: teamAdds(r, shared, bot),
    };
  });
  const warn = sharedFolderNote(teams);
  return (
    <>
      <Card
        variant="outline"
        padding={teams.length ? "p-2" : "p-0"}
        className="overflow-hidden"
        testId="bot-used-in"
      >
        {teams.length === 0 ? (
          <div className={`px-3 py-2.5 text-sm ${t.muted}`}>
            {`${name} is on no dashboard: you talk to it directly.`}
          </div>
        ) : null}
        {teams.map((r) => (
          <ListRow
            key={r.key}
            testId="used-in-row"
            title={`${r.team} · ${r.place}`}
            meta={r.adds}
            control={
              <Button2
                size="sm"
                title="Open"
                ariaLabel={`Open ${name} on ${r.team}`}
                disabled={!!r.dashTeam}
                tooltip={r.dashTeam ? DASH_TEAM_NO_OPEN : undefined}
                onClick={() => openTeam(r.ws, bot.id)}
              />
            }
          />
        ))}
      </Card>
      {warn ? (
        <div data-testid="used-in-shared-folder">
          <AlertBanner
            variant="warning"
            size="compact"
            quiet
            animate={false}
            message={warn}
          />
        </div>
      ) : null}
    </>
  );
};

export default UsedInPage;
