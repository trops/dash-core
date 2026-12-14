import React from "react";
import {
  Button2,
  Card,
  ChatAvatar,
  FontAwesomeIcon,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { scheduleLabel } from "../Create/planChecklist";
import { entryBot } from "./teamRun";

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

const SHOWN = 4;
const EMPTY = [];
const EMPTY_SET = new Set();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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

export const TeamStrip = ({
  workspace,
  team,
  jobsRunning = 0,
  jobsNeedYou = 0,
  onOpenWorkflow = null,
  onOpenJobs = null,
}) => {
  const { strong } = useConfigTokens();
  const members = (team && team.members) || EMPTY;
  const all = (team && team.bots) || EMPTY;
  const lead = (team && team.lead) || null;
  const pausedIds = (team && team.pausedIds) || EMPTY_SET;

  if (!workspace) return null;
  const hasMembers = members.length > 0;
  const entry = entryBot(members);

  const paused = hasMembers && members.every((b) => pausedIds.has(b.id));

  // The lead first, then its bots.
  const faces = [lead, ...members].filter(Boolean);
  const shown = faces.slice(0, SHOWN);
  const more = faces.length - shown.length;
  const badge = team && team.badge && team.badge.count ? team.badge : null;

  return (
    <section aria-label="Team" data-testid="team-strip">
      <Card variant="outline" padding="px-3.5 py-3" rounded="rounded-xl">
        <div className="flex flex-row flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex flex-row flex-wrap items-center gap-3 min-w-0">
            {/* The faces: small grey circles, each ringed in the bar's
                colour so they overlap neatly. */}
            <span
              className="flex flex-row items-center"
              aria-hidden="true"
              data-testid="team-faces"
            >
              {[...shown, ...(more > 0 ? [null] : [])].map((b, i) => (
                <span
                  key={b ? b.id : "more"}
                  className="flex rounded-full"
                  title={
                    b
                      ? b.name
                      : faces
                          .slice(SHOWN)
                          .map((x) => x.name)
                          .join(", ")
                  }
                  style={{
                    width: 30,
                    height: 30,
                    boxSizing: "border-box",
                    border: "2px solid var(--raised)",
                    marginLeft: i ? -6 : 0,
                  }}
                >
                  <ChatAvatar
                    variant="soft"
                    className="h-full w-full rounded-full text-xs"
                  >
                    {b ? initialsOf(b) : `+${more}`}
                  </ChatAvatar>
                </span>
              ))}
            </span>
            <div className="flex flex-col min-w-0">
              <span
                className={`text-left text-sm font-semibold ${strong}`}
                data-testid="team-name"
              >
                {`${workspace.name || "This dashboard"} team · ${
                  !hasMembers && lead
                    ? "just its lead"
                    : plural(all.length, "bot", "bots")
                }`}
              </span>
              <span
                className="text-xs dr-role-faint"
                style={{ fontSize: 12.5 }}
                data-testid="team-next-run"
              >
                {hasMembers ? nextRunText(members, entry) : "No workflow yet"}
              </span>
            </div>
            <span data-testid="team-state">
              <StatusBadge
                dot={false}
                state={!hasMembers ? "neutral" : paused ? "warning" : "success"}
              >
                {!hasMembers ? "Off" : paused ? "Paused" : "On"}
              </StatusBadge>
            </span>
            {badge ? (
              <span
                title={badge.label || undefined}
                data-testid="team-attention"
              >
                <StatusBadge dot={false} state="warning">
                  {badge.label || `${badge.count} need attention`}
                </StatusBadge>
              </span>
            ) : null}
          </div>
          <div className="flex flex-row flex-wrap items-center gap-3">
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
        </div>
      </Card>
    </section>
  );
};

export default TeamStrip;
