/**
 * JobStepLog — one bot's step on a dashboard's Jobs screen, opened from
 * its row (DASH-339, John's approved step-accordion board, 2026-12-16: "the
 * logs in an accordion view for each bot"; nothing the old Log showed is
 * lost). In the board's order: when it started and why (with the lines
 * that only show when they apply: reused, ran for real, a self-test's
 * skips, a refusal), what it was told (and What this bot was given), its
 * activity (Copy log), what it said, its checks (each with pass or fail,
 * who judged it, why, its output, earlier tries and what happened then),
 * its handoff (every field; Show handoff JSON), the files it changed, what
 * it needs from you, and See checks / its earlier runs.
 *
 * Built from the job's Build log parts (JobBuildLog, JobLog's feed and
 * CheckList, StepMessage's HandoffCard, JobLedger's StepGiven), as they
 * look in the conversation view.
 */
import React, { useEffect, useState } from "react";
import { Button3, Caption, Code, SectionLabel } from "@trops/dash-react";
import { useLogTones } from "../LeadWorkspace/BuildLogRows";
import { openRunConversation } from "../Bots/runConversation";
import { isTryingAgain } from "../Goals/jobTimeline";
import { useGoal } from "../../hooks/useGoals";
import { useStepLog } from "../../hooks/useJobs";
import { HandoffCard, HandoffJson, StepProse } from "./StepMessage";
import { StepSkips } from "./SelfTestSummary";
import { StepGiven } from "./JobLedger";
import { testCard, withoutPlaceholderPrs } from "./selfTestView";
import { handoffCard, stepParts } from "./stepView";
import { BlockedCard, StepNeedsYou, goalNeedsYou } from "./NeedsYouCards";
import { JobChecksWindow } from "./JobChecksWindow";
import { ActivityFeed, CheckList, FeedLine } from "./JobLog";
import { ReusedChecks, WorkLine } from "./JobBuildLog";
import { feedLines } from "./jobLogView";
import { earlierRunsLabel, stepFilesView, whyText } from "./jobText";
import { logDuration, logTime } from "../LeadWorkspace/workspaceBuild";

const CHECK_KINDS = ["check", "check-end"];

const STATE_WORD = {
  running: "working",
  checking: "checking",
  "needs-you": "waiting on you",
  failed: "failed",
  stopped: "stopped",
  skipped: "skipped",
};

/**
 * "Started 10:12 · 1 min 20 s · failed · Started by Planner's handoff": the
 * board's first line of a step's log.
 */
export function stepStartLine(step, why = "", now = Date.now()) {
  if (!step) return why || "";
  const a = Date.parse(step.startedAt || step.runAt || "");
  const b = step.endedAt ? Date.parse(step.endedAt) : now;
  const at = Number.isNaN(a) ? "" : logTime(step.startedAt || step.runAt);
  const took =
    !Number.isNaN(a) && !Number.isNaN(b) && b >= a ? logDuration(b - a) : "";
  return [at ? `Started ${at}` : "", took, STATE_WORD[step.status] || "", why]
    .filter(Boolean)
    .join(" · ");
}

/**
 * What a step said, less its first line when there's more (its row shows
 * that line): "plan ready\n\nThe plan is ready: …" → "The plan is ready: …".
 */
export function saidAfterFirstLine(text) {
  const lines = String(text || "").split("\n");
  const i = lines.findIndex((l) => l.trim());
  if (i < 0) return "";
  const rest = lines
    .slice(i + 1)
    .join("\n")
    .trim();
  return rest || lines[i].trim();
}

const Part = ({ label, testId, children }) => (
  <div className="flex flex-col gap-1.5" data-testid={testId}>
    <SectionLabel>{label}</SectionLabel>
    {children}
  </div>
);

/**
 * @param {object}  job
 * @param {object}  step
 * @param {Array}   approvals
 * @param {number}  now
 * @param {boolean} needsYouApart  it waits on you, and its buttons are in
 *                                 the job's bar: what its bot said, in full,
 *                                 and its checks come first (PRD AC10b)
 * @param {node}    waits          why it waits, with its fix (a check whose
 *                                 command is off)
 */
export const JobStepLog = ({
  job,
  step,
  approvals = [],
  now,
  needsYouApart = false,
  waits = null,
}) => {
  const { muted } = useLogTones();
  const live = ["running", "checking"].includes(step.status);
  const { events, cut } = useStepLog(job.id, step.id, {});
  const { goal, refresh: refreshGoal } = useGoal(step.goalId || null);
  useEffect(() => {
    if (step.goalId) refreshGoal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.status, step.summary]);
  const [showJson, setShowJson] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const lines = feedLines(events);
  const told = lines.filter((l) => l.kind === "told");
  // Redoing its work (you answered, or a check sent it back) isn't checking.
  const checking = step.status === "checking" && !(goal && isTryingAgain(goal));
  const work = lines.filter(
    (l) => l.kind !== "told" && !(checking && CHECK_KINDS.includes(l.kind)),
  );
  const parts = stepParts(step);
  const { handoff, cut: handoffCut } = parts;
  // A self-test opens no PR: a made-up PR link isn't shown as one.
  const prose = job.test ? withoutPlaceholderPrs(parts.prose) : parts.prose;
  // Its row already says the first line ("Planner · plan ready"): what it
  // said is the rest, when there is more.
  const said = saidAfterFirstLine(prose);
  const card = testCard(handoffCard(handoff, job), job);
  const why = whyText(step.why, job);
  const files = stepFilesView(step);
  const inLead =
    step.botId === job.leadId || (step.why && step.why.kind === "asked");
  const bot = step.botName || "the bot";
  const need = needsYouApart && goal ? goalNeedsYou(goal) : null;
  const approves = !!need && ["approve", "review"].includes(need.kind);
  // Waiting on you: what its bot said, in full, then its checks, first. (A
  // working bot that asks for a tool keeps its log's order.)
  const first = needsYouApart && step.status === "needs-you";
  const saidPart = said ? (
    <Part label={`What ${bot} said`} testId="job-step-said">
      <StepProse key={first ? "full" : "short"} text={said} full={first} />
    </Part>
  ) : null;
  const checksPart = (
    <div className="flex flex-col gap-1.5" data-testid="job-step-checks">
      {goal ? (
        <CheckList goal={goal} lines={lines} now={now} live={live} />
      ) : (
        <>
          <SectionLabel>Checks</SectionLabel>
          <Caption block>
            {step.status === "running"
              ? "Its checks, if it has any, run after it answers."
              : "It has no checks."}
          </Caption>
        </>
      )}
      {step.checksSaid ? (
        <span className={`text-xs ${muted}`} data-testid="job-step-checks-said">
          {`Its checks: ${step.checksSaid}`}
        </span>
      ) : null}
      {approves && step.botId ? (
        <span>
          <Button3
            title={`Edit ${bot}'s checks ›`}
            size="sm"
            onClick={() => setEditing(true)}
          />
        </span>
      ) : null}
    </div>
  );
  return (
    <div className="flex flex-col gap-3.5" data-testid="job-step-log">
      {waits}
      {first ? (
        <>
          {saidPart}
          {checksPart}
        </>
      ) : null}
      {editing ? (
        <JobChecksWindow botId={step.botId} onClose={() => setEditing(false)} />
      ) : null}
      {stepStartLine(step, why, now) ? (
        <span className={`text-xs ${muted}`} data-testid="job-step-why">
          {stepStartLine(step, why, now)}
        </span>
      ) : null}
      {step.reused ? <ReusedChecks reused={step.reused} /> : null}
      {step.rerunWhy ? (
        <span className={`text-xs ${muted}`} data-testid="job-step-rerun-why">
          {`Ran for real: ${step.rerunWhy}`}
        </span>
      ) : null}
      {job.test ? <StepSkips job={job} step={step} /> : null}
      {step.status === "failed" && step.refusal ? (
        <BlockedCard
          refusal={step.refusal}
          botId={step.botId}
          botName={step.botName}
        />
      ) : null}

      <Part label="What it was told" testId="job-step-told">
        {told.length ? (
          <ol className="flex flex-col gap-1">
            {told.map((l, i) => (
              <FeedLine key={l.n || i} line={l} live={live} />
            ))}
          </ol>
        ) : (
          <Caption block>{live ? "Starting…" : "It wasn't kept."}</Caption>
        )}
        <StepGiven step={step} />
      </Part>

      <Part label="Its activity" testId="job-step-activity">
        {checking ? (
          <WorkLine
            step={step}
            open={workOpen}
            onToggle={() => setWorkOpen(!workOpen)}
          />
        ) : null}
        {!checking || workOpen ? (
          <ActivityFeed
            lines={work}
            cut={cut}
            live={live && !checking}
            who={step.botName}
            copyLines={lines}
          />
        ) : null}
      </Part>

      {first ? null : (
        <>
          {saidPart}
          {checksPart}
        </>
      )}

      <Part label="Its handoff (what it passed on)" testId="job-step-handoff">
        {card ? (
          <HandoffCard card={card} />
        ) : (
          <Caption block>It hasn't passed anything on.</Caption>
        )}
        {handoffCut ? (
          <span className={`text-xs ${muted}`} data-testid="handoff-cut">
            Its handoff was cut off when this step was saved. Its activity has
            the whole answer.
          </span>
        ) : null}
        {handoff && showJson ? (
          <HandoffJson handoff={handoff} job={job} />
        ) : null}
        {handoff ? (
          <span>
            <Button3
              title={showJson ? "Hide handoff JSON" : "Show handoff JSON"}
              size="sm"
              onClick={() => setShowJson(!showJson)}
            />
          </span>
        ) : null}
      </Part>

      <Part label={files.label} testId="job-step-files">
        {files.names ? (
          <Code>{files.names}</Code>
        ) : (
          <Caption block>No files changed.</Caption>
        )}
      </Part>

      {needsYouApart ? null : (
        <StepNeedsYou
          job={job}
          step={step}
          goal={goal}
          approvals={approvals}
          refreshGoal={refreshGoal}
        />
      )}

      <span className="flex flex-row flex-wrap gap-2">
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

export default JobStepLog;
