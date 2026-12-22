import React from "react";
import { Button2, FontAwesomeIcon, StatusBadge } from "@trops/dash-react";
import { scheduleLabel } from "../Create/planChecklist";
import { entryBot } from "./teamRun";
import { diagramEdges } from "./teamDiagram";
import { helperIds, workOrder } from "./teamFlow";

/**
 * TeamStrip — the team bar on the dashboard (the screen map's Dashboard
 * story, DASH-329): its bots' faces (small grey circles), "<team> team ·
 * N bots", when it next runs, and On / Paused, then **Workflow** (this
 * dashboard's Workflow screen) and **Jobs** with "N running" and "N need
 * you". It shows on every dashboard, a lead-only team included. The name,
 * faces and badges are labels, not buttons (C2).
 *
 * Run now, Pause, Stop, Test, Setup N/5 and + Add bot are on the Workflow
 * screen's header now (useTeamRunControls). What needs you is in the
 * lead's panel's Inbox and in Jobs.
 *
 * The count is every bot of the team, the lead included; a team that is
 * only its lead says "just its lead", as the New Dashboard story draws.
 *
 * @param {object} workspace  the dashboard
 * @param {object} team       useTeamBots(workspace.id)
 * @param {number} [jobsRunning]  its jobs being worked on
 * @param {number} [jobsNeedYou]  its jobs waiting for you
 * @param {() => void} [onOpenWorkflow]  the Workflow screen
 * @param {() => void} [onOpenJobs]  its jobs (Jobs view)
 */

const EMPTY = [];
const EMPTY_SET = new Set();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// A bot's state under its face.
const FACE_STATE = {
  Running: "Working now",
  "Needs approval": "Needs you",
  Failed: "Last run failed",
  Idle: "Ready",
};

/** The team's bots in the order work passes between them, helpers last. */
function inWorkOrder(members) {
  const edges = diagramEdges(members, null);
  const ids = workOrder(members, edges, helperIds(members, edges)).flatMap(
    (c) => c.ids,
  );
  const at = (b) => (ids.includes(b.id) ? ids.indexOf(b.id) : ids.length);
  return [...members].sort((a, b) => at(a) - at(b));
}

/** "Tr" — a bot's face: the first two letters of its name. */
export function initialsOf(bot) {
  const name = String((bot && (bot.name || bot.id)) || "?").trim();
  const letters = name.replace(/[^A-Za-z0-9]/g, "");
  const two = (letters || name).slice(0, 2);
  return two.charAt(0).toUpperCase() + two.slice(1).toLowerCase();
}

// The bot a team's Run now starts (DASH-311: shared with the command bar).
export { entryBot };

/** "Next run every weekday at 9:00 AM", or what starts it. */
export function nextRunText(members = [], entry = null) {
  const cronOf = (b) => {
    const s = ((b && b.schedules) || []).find((x) => x && x.cron);
    return s ? s.cron : null;
  };
  const cron =
    cronOf(entry) || (members || []).map(cronOf).find(Boolean) || null;
  if (cron) {
    const when = scheduleLabel(cron);
    if (when) return `Next run ${when}`;
  }
  return "No schedule · runs when you start it";
}

/** "1 running" / "2 need you": the Jobs button's counts. */
export function JobCounts({ running = 0, needYou = 0 }) {
  if (!running && !needYou) return null;
  return (
    <span className="inline-flex items-center gap-1 ml-1">
      {running > 0 ? (
        <StatusBadge dot={false} state="info" size="xs">
          {`${running} running`}
        </StatusBadge>
      ) : null}
      {needYou > 0 ? (
        <StatusBadge dot={false} state="warning" size="xs">
          {`${needYou} need${needYou === 1 ? "s" : ""} you`}
        </StatusBadge>
      ) : null}
    </span>
  );
}

/** Workflow and Jobs: in the title row on the dashboard, else in the strip. */
export const TeamActions = ({
  jobsRunning = 0,
  jobsNeedYou = 0,
  onOpenWorkflow = null,
  onOpenJobs = null,
}) => (
  <div
    className="flex flex-row flex-wrap items-center gap-2"
    data-testid="team-actions"
  >
    <Button2 onClick={onOpenWorkflow || undefined}>
      <span className="inline-flex items-center gap-1.5">
        <FontAwesomeIcon icon="bars-staggered" className="h-3 w-3" />
        Workflow
      </span>
    </Button2>
    <Button2 onClick={onOpenJobs || undefined}>
      <span
        className="inline-flex items-center gap-1.5"
        data-testid="team-jobs"
      >
        <FontAwesomeIcon icon="clock" className="h-3 w-3" />
        Jobs
        <JobCounts running={jobsRunning} needYou={jobsNeedYou} />
      </span>
    </Button2>
  </div>
);

export const TeamStrip = ({
  workspace,
  team,
  jobsRunning = 0,
  jobsNeedYou = 0,
  onOpenWorkflow = null,
  onOpenJobs = null,
  actions = true,
}) => {
  const members = (team && team.members) || EMPTY;
  const all = (team && team.bots) || EMPTY;
  const lead = (team && team.lead) || null;
  const pausedIds = (team && team.pausedIds) || EMPTY_SET;

  if (!workspace) return null;
  const hasMembers = members.length > 0;
  const entry = entryBot(members);

  const paused = hasMembers && members.every((b) => pausedIds.has(b.id));

  // Its bots in the order work passes; a team of only its lead shows it.
  const faces = hasMembers ? inWorkOrder(members) : [lead].filter(Boolean);
  const badge = team && team.badge && team.badge.count ? team.badge : null;

  return (
    <section aria-label="Team" data-testid="team-strip" className="dash-team">
      <div className="dash-team-top">
        <span className="dr-role-text">
          <span data-testid="team-name">
            {`${workspace.name || "This dashboard"} team · ${
              !hasMembers && lead
                ? "just its lead"
                : plural(all.length, "bot", "bots")
            }`}
          </span>
          <span className="dr-role-muted">
            {" · "}
            <span data-testid="team-next-run">
              {hasMembers ? nextRunText(members, entry) : "No workflow yet"}
            </span>
          </span>
        </span>
        <span data-testid="team-state">
          <StatusBadge
            dot={false}
            state={!hasMembers ? "neutral" : paused ? "warning" : "success"}
          >
            {!hasMembers ? "Off" : paused ? "Paused" : "On"}
          </StatusBadge>
        </span>
        {badge ? (
          <span title={badge.label || undefined} data-testid="team-attention">
            <StatusBadge dot={false} state="warning">
              {badge.label || `${badge.count} need attention`}
            </StatusBadge>
          </span>
        ) : null}
        {actions ? (
          <TeamActions
            jobsRunning={jobsRunning}
            jobsNeedYou={jobsNeedYou}
            onOpenWorkflow={onOpenWorkflow}
            onOpenJobs={onOpenJobs}
          />
        ) : null}
      </div>
      <div className="dash-flow" data-testid="team-faces">
        {faces.map((b) => {
          const st = team && team.statusOf ? team.statusOf(b.id) : "Idle";
          return (
            <span key={b.id} data-state={st}>
              <i aria-hidden="true" />
              <b>{b.name}</b>
              <small>{FACE_STATE[st] || st}</small>
            </span>
          );
        })}
      </div>
    </section>
  );
};

export default TeamStrip;
