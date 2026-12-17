/**
 * JobBuildLog — a job read like the Build log (DASH-150, DASH-168; John:
 * "this is the model"): its bots as steps, built from the Build log's rows
 * (LeadWorkspace/BuildLogRows). A bot that's done folds to one line with
 * ✓, what it did and its time (open it again with its label); the bot
 * that's working is open, with its start and time so far, what it's doing,
 * its live activity feed and its checks; the bots still to come show as
 * next. An earlier try (Run the job again) folds above, with where it
 * failed and that check's output; its steps and logs open on Show all.
 */
import React, { useEffect, useRef, useState } from "react";
import { Button3, FontAwesomeIcon, useStatusTokens } from "@trops/dash-react";
import { BuildLogRow, useLogTones } from "../LeadWorkspace/BuildLogRows";
import { TextLink } from "../LeadWorkspace/WidgetWizard/TextLink";
import { openRunConversation } from "../Bots/runConversation";
import { useGoal } from "../../hooks/useGoals";
import { useStepLog } from "../../hooks/useJobs";
import { HandoffCard, HandoffJson, StepProse } from "./StepMessage";
import { StepSkips } from "./SelfTestSummary";
import { StepGiven } from "./JobLedger";
import { testCard, withoutPlaceholderPrs } from "./selfTestView";
import { handoffCard, stepParts } from "./stepView";
import { BlockedCard, StepNeedsYou } from "./NeedsYouCards";
import { ActivityFeed, CheckList } from "./JobLog";
import {
  actionRows,
  repoCopyRows,
  compactRows,
  feedLines,
  foldReused,
  jobLogRows,
  latestLine,
  stepOutcome,
  thisTryParts,
  tryHeader,
} from "./jobLogView";
import { earlierRunsLabel, whyText } from "./jobText";

/** The DOM id of a step, for the header's link to it. */
export const stepAnchor = (step) => `job-step-${step.id}`;

// The Jobs panel's feed: its newest lines, one each (DASH-177; the job
// page has the rest).
const COMPACT_LINES = 3;

/**
 * A step's body, opened: its activity, what it said, its handoff, its
 * checks, what it needs from you, and what can be done about it.
 * `compact` (the Jobs panel, DASH-166): its newest activity and its checks
 * only — the rest is on the Jobs page.
 */
const StepBody = ({
  job,
  step,
  approvals,
  now,
  live,
  events,
  cut,
  compact = false,
  // Its needs-you cards show above the log (Settings › Jobs, DASH-302).
  needsYouApart = false,
}) => {
  const { muted } = useLogTones();
  // Its checks job, read live (goals:changed), and again whenever the
  // job's step moves — so a step that starts waiting shows its action.
  const { goal, refresh: refreshGoal } = useGoal(step.goalId || null);
  useEffect(() => {
    if (step.goalId) refreshGoal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.status, step.summary]);
  const [showJson, setShowJson] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  const inLead =
    step.botId === job.leadId || (step.why && step.why.kind === "asked");
  const parts = stepParts(step);
  const { handoff, cut: handoffCut } = parts;
  // A self-test opens no PR: a made-up PR link isn't shown as one (DASH-121).
  const prose = job.test ? withoutPlaceholderPrs(parts.prose) : parts.prose;
  const card = testCard(handoffCard(handoff, job), job);
  const lines = feedLines(events);
  const checking = step.status === "checking";
  // While its checks run, its own work folds to a line (Main mockup).
  const workLines = checking
    ? lines.filter((l) => !["check", "check-end"].includes(l.kind))
    : lines;
  const why = whyText(step.why, job);
  if (compact) {
    return (
      <div className="flex flex-col gap-2" data-testid="job-step-body">
        {!checking ? (
          <ActivityFeed
            lines={workLines}
            cut={cut}
            live={live}
            who={step.botName}
            recent={COMPACT_LINES}
            brief
          />
        ) : null}
        {goal ? (
          <CheckList goal={goal} lines={lines} now={now} live={live} brief />
        ) : null}
        {step.status === "failed" && step.refusal ? (
          <BlockedCard
            refusal={step.refusal}
            botId={step.botId}
            botName={step.botName}
          />
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="job-step-body">
      {why ? (
        <span className={`text-xs ${muted}`} data-testid="job-step-why">
          {why}
        </span>
      ) : null}
      {step.reused ? <ReusedChecks reused={step.reused} /> : null}
      {step.rerunWhy ? (
        // Why it ran for real in this rerun (DASH-185).
        <span className={`text-xs ${muted}`} data-testid="job-step-rerun-why">
          {`Ran for real: ${step.rerunWhy}`}
        </span>
      ) : null}
      {checking ? (
        <WorkLine
          step={step}
          open={workOpen}
          onToggle={() => setWorkOpen(!workOpen)}
        />
      ) : null}
      {!checking || workOpen ? (
        <ActivityFeed
          lines={workLines}
          cut={cut}
          live={live && !checking}
          who={step.botName}
        />
      ) : null}
      {prose ? <SaidLine step={step} prose={prose} /> : null}
      {step.checksSaid ? (
        // What its checks said when they passed it (DASH-178): theirs,
        // apart from what the bot said.
        <span className={`text-xs ${muted}`} data-testid="job-step-checks-said">
          {`Its checks: ${step.checksSaid}`}
        </span>
      ) : null}
      {job.test ? <StepSkips job={job} step={step} /> : null}
      {card ? <HandoffCard card={card} /> : null}
      {handoffCut ? (
        <span className={`text-xs ${muted}`} data-testid="handoff-cut">
          Its handoff was cut off when this step was saved. Its activity has the
          whole answer.
        </span>
      ) : null}
      {handoff && showJson ? <HandoffJson handoff={handoff} job={job} /> : null}
      <StepGiven step={step} />
      {goal ? (
        <CheckList goal={goal} lines={lines} now={now} live={live} />
      ) : step.status === "running" ? (
        <span className={`text-xs ${muted}`} data-testid="job-checks-after">
          Its checks, if it has any, run after it answers.
        </span>
      ) : null}
      {step.status === "failed" && step.refusal ? (
        <BlockedCard
          refusal={step.refusal}
          botId={step.botId}
          botName={step.botName}
        />
      ) : null}
      {needsYouApart ? null : (
        <StepNeedsYou
          step={step}
          goal={goal}
          approvals={approvals}
          refreshGoal={refreshGoal}
        />
      )}
      <span className="flex flex-row flex-wrap gap-2">
        {handoff ? (
          <Button3
            title={showJson ? "Hide handoff JSON" : "Show handoff JSON"}
            size="sm"
            onClick={() => setShowJson(!showJson)}
          />
        ) : null}
        {step.goalId ? (
          <Button3
            title="See checks"
            size="sm"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("dash:open-job", {
                  detail: { workspaceId: job.workspaceId, goalId: step.goalId },
                }),
              )
            }
          />
        ) : null}
        {inLead ? (
          <Button3
            title="Open conversation"
            size="sm"
            onClick={() =>
              openRunConversation({
                key: `lead:${job.leadId}`,
                ...(step.conversationId || job.conversationId
                  ? { recentId: step.conversationId || job.conversationId }
                  : {}),
              })
            }
          />
        ) : (
          <Button3
            title={earlierRunsLabel(step.botName)}
            size="sm"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("dash:open-bot", {
                  detail: { botId: step.botId, tab: "activity" },
                }),
              )
            }
          />
        )}
      </span>
    </div>
  );
};

/**
 * A reused step's checks (DASH-185): "Reused from try 1", then each check
 * that passed again, and the approvals and reviewers reused with it.
 */
export const ReusedChecks = ({ reused }) => {
  const { muted, strong, tone } = useLogTones();
  const checks = reused.checks || [];
  return (
    <div className="flex flex-col gap-1" data-testid="job-step-reused">
      <span className={`text-xs ${strong}`}>
        {reused.noChecks
          ? `Reused from try ${reused.fromTry}: it has no checks, so its handoff was handed on again.`
          : `Reused from try ${reused.fromTry}: its checks passed again, so it wasn't run.`}
      </span>
      {checks.map((c, i) => (
        <span key={i} className="flex flex-row items-center gap-2 text-xs">
          <FontAwesomeIcon
            icon={c.pass ? "circle-check" : "circle-xmark"}
            className={c.pass ? tone.ok : tone.bad}
          />
          <span className={muted}>
            {`${c.name}${c.reason ? ` · ${c.reason}` : ""}`}
          </span>
        </span>
      ))}
      {(reused.approvals || []).length ? (
        <span className={`text-xs ${muted}`}>
          {`Approval reused: ${reused.approvals.join(", ")} (the same handoff you approved)`}
        </span>
      ) : null}
      {(reused.reviewers || []).length ? (
        <span className={`text-xs ${muted}`}>
          {`Verdict reused: ${reused.reviewers.join(", ")} (the same work it passed)`}
        </span>
      ) : null}
    </div>
  );
};

/** "✓ Its work · <what it said> · See its activity" while its checks run. */
export const WorkLine = ({ step, open, onToggle }) => {
  const { strong, tone, hairline } = useLogTones();
  const first = stepOutcome(step, 120);
  return (
    <div
      className={`flex flex-row items-center gap-2 text-xs rounded-md border px-2 py-1.5 ${hairline}`}
      data-testid="job-step-work"
    >
      <FontAwesomeIcon icon="circle-check" className={tone.ok} />
      <span className={`flex-1 min-w-0 truncate ${strong}`}>
        {`Its work${first ? ` · ${first}` : ""}`}
      </span>
      <TextLink
        title={open ? "Hide its activity" : "See its activity"}
        onClick={onToggle}
      />
    </div>
  );
};

/** "What the Coder said ›": its whole answer, as Markdown. */
const SaidLine = ({ step, prose }) => {
  const { muted } = useLogTones();
  // Open, but while it works: then its feed is what to read.
  const [open, setOpen] = useState(
    !["running", "checking"].includes(step.status),
  );
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`self-start text-left text-xs ${muted}`}
        data-testid="job-step-said"
      >
        {`What ${step.botName || "the bot"} said`}
        <FontAwesomeIcon
          icon={open ? "chevron-down" : "chevron-right"}
          className="ml-2"
        />
      </button>
      {open ? <StepProse text={prose} /> : null}
    </div>
  );
};

/** One step of the job: its row, and its body when open. */
const JobLogStep = ({
  job,
  row,
  first,
  approvals,
  now,
  opened,
  onToggle,
  compact = false,
  needsYouStepId = null,
}) => {
  const step = row.step;
  const going = ["running", "checking"].includes(step.status);
  // A step waiting on you stays open: its card is what you act on.
  const forced =
    going || step.status === "failed" || step.status === "needs-you";
  const body = forced || opened;
  const { events, cut } = useStepLog(job.id, step.id, { skip: !body });
  const lines = going ? feedLines(events) : null;
  // Running: its newest line, live (DASH-178); never a check's output.
  const doing = lines ? latestLine(lines) : "";
  const shown = {
    ...row,
    sub:
      going && doing
        ? `· ${doing}`
        : // Opened, what it said is below: not twice.
          opened && step.status === "done"
          ? ""
          : row.sub,
  };
  return (
    <BuildLogRow
      row={shown}
      first={first}
      isOpen={opened}
      onToggle={onToggle}
      open={step.status === "needs-you"}
      testId="job-step"
      // The Jobs page's anchor; the panel's copy has none of its own.
      id={compact ? undefined : stepAnchor(step)}
    >
      {body ? (
        <StepBody
          job={job}
          step={step}
          approvals={approvals}
          now={now}
          live={going}
          events={events}
          cut={cut}
          compact={compact}
          needsYouApart={needsYouStepId != null && step.id === needsYouStepId}
        />
      ) : (
        // Folded: something to open (its log is read when it opens).
        <span />
      )}
    </BuildLogRow>
  );
};

/** A list of steps as one Build log card. */
const StepsCard = ({
  job,
  rows,
  approvals,
  now,
  testId,
  compact = false,
  flat = false,
  needsYouStepId = null,
}) => {
  const { hairline } = useLogTones();
  const [opened, setOpened] = useState(() => new Set());
  const toggle = (id) =>
    setOpened((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div
      className={`dr-chat-card flex flex-col flex-shrink-0 min-w-0 ${compact || flat ? "" : `rounded-xl border overflow-hidden ${hairline}`}`}
      data-testid={testId}
    >
      {rows.map((r, i) =>
        r.step ? (
          <JobLogStep
            key={r.id}
            job={job}
            row={r}
            first={!i}
            approvals={approvals}
            now={now}
            opened={opened.has(r.id)}
            onToggle={() => toggle(r.id)}
            compact={compact}
            needsYouStepId={needsYouStepId}
          />
        ) : (
          <BuildLogRow
            key={r.id}
            row={r}
            first={!i}
            testId={r.folded ? "job-steps-folded" : "job-step-ahead"}
          />
        ),
      )}
    </div>
  );
};

/**
 * An earlier try (DASH-165, Failed mockup), folded: where it failed and
 * how far it got, the failed step's checks with their output, and all its
 * steps on Show all.
 */
export const EarlierTry = ({ job, t, now, flat = false }) => {
  const status = useStatusTokens();
  const { hairline } = useLogTones();
  // Folded to one line until you open it (DASH-217).
  const [isOpen, setIsOpen] = useState(false);
  const [all, setAll] = useState(false);
  const failed = (t.steps || []).find((s) => s.status === "failed");
  const { goal } = useGoal((isOpen && failed && failed.goalId) || null);
  const tryJob = { ...job, steps: t.steps || [], status: t.status };
  return (
    <section
      aria-label={`Try ${t.try}`}
      className={`dr-chat-card flex flex-col flex-shrink-0 min-w-0 ${flat ? "" : `rounded-xl border overflow-hidden ${hairline}`}`}
    >
      <BuildLogRow
        row={tryHeader(t)}
        first
        isOpen={isOpen}
        onToggle={() => setIsOpen(!isOpen)}
        testId="job-earlier-try"
      >
        <div className="flex flex-col gap-2">
          {!all && failed ? (
            <div className="flex flex-col gap-1">
              {failed.failed || (t.failedAt && t.failedAt.summary) ? (
                <span className={`text-xs ${status.error.text}`}>
                  {failed.failed || t.failedAt.summary}
                </span>
              ) : null}
              {goal ? (
                <CheckList
                  goal={goal}
                  now={now}
                  title="Its checks"
                  hideNotRun
                />
              ) : null}
            </div>
          ) : null}
          <span className="flex flex-row">
            <TextLink
              title={all ? `Hide try ${t.try}` : `Show all of try ${t.try}`}
              onClick={() => setAll(!all)}
            />
          </span>
          {all ? (
            <StepsCard
              job={tryJob}
              rows={jobLogRows(tryJob, { now })}
              approvals={[]}
              now={now}
              testId="job-earlier-try-steps"
              flat={flat}
            />
          ) : null}
        </div>
      </BuildLogRow>
    </section>
  );
};

/**
 * The job's bots, like the Build log: earlier tries folded, then this
 * try's steps, then the bots still to come (`ahead`). `compact` (the Jobs
 * panel on a dashboard, DASH-166): bots done in a row fold to one line,
 * the bots to come to another, the working one shows its newest activity
 * and its checks; earlier tries are on the Jobs page.
 */
export const JobBuildLog = ({
  job,
  approvals = [],
  now,
  ahead = [],
  compact = false,
  // Settings › Jobs (DASH-302): no boxes, in a flat section; the step
  // waiting on you has its cards in Needs you, above, not twice.
  flat = false,
  needsYouStepId = null,
}) => {
  const { muted, hairline } = useLogTones();
  const box = flat ? "" : `rounded-xl border overflow-hidden ${hairline}`;
  const all = jobLogRows(job, { now, ahead });
  const actions = actionRows(job, { time: timeOf });
  const copies = repoCopyRows(job, { time: timeOf });
  // Reused steps in a row fold to one line (DASH-185).
  const rows = compact ? compactRows(all) : foldReused(all);
  const tries = compact ? [] : job.tries || [];
  // With earlier tries folded above, the current try is brought into view.
  const thisTry = useRef(null);
  const hasTries = tries.length > 0;
  useEffect(() => {
    const el = thisTry.current;
    if (hasTries && el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "start" });
    }
  }, [hasTries]);
  return (
    <div className="flex flex-col gap-3 min-w-0" data-testid="job-build-log">
      {tries.map((t) => (
        <EarlierTry key={t.try} job={job} t={t} now={now} flat={flat} />
      ))}
      {tries.length ? (
        <span
          ref={thisTry}
          className={`text-xs font-semibold uppercase tracking-wider ${muted}`}
          data-testid="job-this-try"
        >
          {thisTryParts(job, { time: timeOf }).join(" · ")}
        </span>
      ) : null}
      {/* The team's repo copies, updated before its first bot (DASH-204). */}
      {copies.length ? (
        <div
          className={`dr-chat-card flex flex-col flex-shrink-0 min-w-0 ${box}`}
          data-testid="job-repo-copies"
        >
          {copies.map((r, i) => (
            <BuildLogRow key={r.id} row={r} first={!i} testId="job-repo-copy" />
          ))}
        </div>
      ) : null}
      {rows.length ? (
        <StepsCard
          job={job}
          rows={rows}
          approvals={approvals}
          now={now}
          testId="job-steps"
          compact={compact}
          flat={flat}
          needsYouStepId={needsYouStepId}
        />
      ) : null}
      {/* What fired after its bots (DASH-187): run fresh, pause, notify. */}
      {actions.length && !compact ? (
        <div
          className={`dr-chat-card flex flex-col flex-shrink-0 min-w-0 ${box}`}
          data-testid="job-actions"
        >
          {actions.map((r, i) => (
            <BuildLogRow key={r.id} row={r} first={!i} testId="job-action" />
          ))}
        </div>
      ) : null}
    </div>
  );
};

const timeOf = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default JobBuildLog;
