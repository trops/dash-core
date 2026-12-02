/**
 * NeedsYouCards — what a job's step needs from you, as a card with its
 * action (DASH-113). One set of cards for both job views — the Jobs page's
 * step timeline (JobsPage) and a bot's job opened from its activity
 * (BotJobDetail) — so they can't drift apart:
 *
 *   ApproveCard       a "You approve" check: its work, Approve / Send back
 *                     (a note), Edit <bot>'s checks (DASH-124); also a
 *                     reviewer's "ask" (DASH-206)
 *   ReviewVerdict     the reviewer's verdict and reason on that card
 *   ApprovalWork      that work: its handoff's fields as labelled rows,
 *                     its full answer and JSON behind links
 *   AskCard           a handoff "ask": the question and an answer box
 *   CameCard          checks that need a look: Send it back / Close
 *   ToolApprovalCard  a tool approval: Allow once / Always allow / Deny
 *   PausedCard        a paused bot: Resume
 *   GoalNeedsYouCard  a bot's checks job (a goal): whichever of the first
 *                     three it waits on, or nothing
 *   BotApprovals      a bot's pending tool approvals, live
 *   BlockedCard       a run its setup refused a command or tool: what,
 *                     why, the fix, and its settings at that section
 *                     (DASH-115)
 *   BotPassedLine     another bot passed the check: a green line, no card
 *   StepNeedsYou      a job step's cards (DASH-124: job, team, conversation)
 *   TeamNeedsYouCards a team's waiting jobs and tool approvals as cards
 *
 *   useApprovals()    every pending tool approval, kept fresh on
 *                     onApprovalsChanged (no leaving or refreshing)
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  FontAwesomeIcon,
  TextArea,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { whenText } from "../Issues/issueText";
import { ApprovalPreview } from "../Bots/ApprovalPreview";
import { approvalText } from "../Bots/DashTeamApprovals";
import { jobBot, jobTimeline, reviewOf } from "../Goals/jobTimeline";
import { jobNumberText, jobTitleText, refusalSectionText } from "./jobText";
import { useGoal } from "../../hooks/useGoals";
import { useJobs } from "../../hooks/useJobs";
import { JobChecksWindow } from "./JobChecksWindow";
import { HandoffJson, StepProse } from "./StepMessage";
import {
  approvalView,
  botPassText,
  botPassesOf,
  canAlwaysAllow,
  jobsNeedingYou,
  looseApprovals,
  reviewAskTitle,
  reviewVerdictText,
  youCheckLine,
  youCheckOf,
  youCheckTitle,
} from "./needsYouView";

// How a too-long question ends: botHandoff's QUESTION_CUT_MARK (a test keeps
// the two equal). The renderer can't load electron code.
export const QUESTION_CUT = "\n… (shortened)";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/** The card's frame: a warning box. */
const Box = ({ testId, children }) => {
  const status = useStatusTokens();
  return (
    <div
      data-testid={testId}
      className={`flex flex-col gap-3 p-4 rounded-lg border ${status.warning.accentBorder} ${status.warning.bg}`}
    >
      {children}
    </div>
  );
};

const Head = ({ children }) => {
  const status = useStatusTokens();
  return (
    <span className={`text-sm font-semibold ${status.warning.strongText}`}>
      {children}
    </span>
  );
};

/** One row of the plan: its value, a list, and why (muted). */
const PlanValue = ({ row }) => {
  const { muted } = useConfigTokens();
  if (row.list) {
    const List = row.key === "steps" ? "ol" : "ul";
    return (
      <List
        className={`${row.key === "steps" ? "list-decimal" : "list-disc"} pl-4 flex flex-col gap-0.5`}
      >
        {row.list.map((t, i) => (
          <li key={i} className="break-words">
            {t}
          </li>
        ))}
      </List>
    );
  }
  return (
    <span className="whitespace-pre-wrap break-words">
      {row.text}
      {row.note ? <span className={muted}>{` · ${row.note}`}</span> : null}
    </span>
  );
};

/**
 * The bot's work on the approve card: its handoff's fields as labelled
 * rows (mockup 6), then its full answer (Markdown) and the handoff's JSON
 * behind links. With no fields, the answer itself, as Markdown. The json
 * block is never shown as text.
 */
export const ApprovalWork = ({ botName, work, handoff = null }) => {
  const { muted, strong, hairline, fieldBg } = useConfigTokens();
  const [showAnswer, setShowAnswer] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const view = approvalView(work, handoff);
  const box = `p-3 rounded-md border text-sm ${hairline} ${fieldBg} ${strong}`;
  const prose = view.prose ? (
    <div data-testid="job-work" className={`max-h-72 overflow-y-auto ${box}`}>
      <StepProse text={view.prose} />
    </div>
  ) : null;
  return (
    <div className="flex flex-col gap-2">
      {view.rows.length ? (
        <div
          data-testid="job-plan"
          className={`grid gap-x-4 gap-y-2 ${box}`}
          style={{ gridTemplateColumns: "auto minmax(0, 1fr)" }}
        >
          {view.rows.map((r) => (
            <React.Fragment key={r.key}>
              <span className={`text-xs pt-0.5 ${muted}`}>{r.label}</span>
              <div className="min-w-0" data-testid="job-plan-row">
                <PlanValue row={r} />
              </div>
            </React.Fragment>
          ))}
        </div>
      ) : (
        prose || (
          <div data-testid="job-work" className={box}>
            <span className={muted}>Its answer was empty.</span>
          </div>
        )
      )}
      {view.cut ? (
        <span className={`text-xs ${muted}`} data-testid="job-work-cut">
          Its handoff was cut off. Its activity has the whole answer.
        </span>
      ) : null}
      {view.rows.length && showAnswer ? prose : null}
      {view.handoff && showJson ? <HandoffJson handoff={view.handoff} /> : null}
      {(view.rows.length && view.prose) || view.handoff ? (
        <span className="flex flex-row flex-wrap gap-2">
          {view.rows.length && view.prose ? (
            <Button3
              title={
                showAnswer
                  ? `Hide ${botName || "the bot"}'s full answer`
                  : `Show ${botName || "the bot"}'s full answer`
              }
              size="sm"
              onClick={() => setShowAnswer(!showAnswer)}
            />
          ) : null}
          {view.handoff ? (
            <Button3
              title={showJson ? "Hide handoff JSON" : "Show handoff JSON"}
              size="sm"
              onClick={() => setShowJson(!showJson)}
            />
          ) : null}
        </span>
      ) : null}
    </div>
  );
};

/**
 * The reviewer's verdict on an approval card (DASH-206): passed with its
 * reasons, unsure with its question (or failed), so you can compare it
 * with your own call. Nothing when no reviewer judged this try.
 */
export const ReviewVerdict = ({ review }) => {
  const status = useStatusTokens();
  const { strong } = useConfigTokens();
  const v = reviewVerdictText(review);
  if (!v) return null;
  const tone = status[v.tone] || status.warning;
  return (
    <div
      data-testid="job-review-verdict"
      data-verdict={review.verdict}
      className={`flex flex-col gap-1 px-3 py-2 rounded-md border ${tone.border} ${tone.bg}`}
    >
      <span
        className={`flex flex-row items-center gap-2 text-sm font-semibold ${tone.text}`}
      >
        <FontAwesomeIcon icon={v.icon} />
        <span className="min-w-0 break-words">
          {review.name && review.name !== review.reviewer
            ? `${v.text} · ${review.name}`
            : v.text}
        </span>
      </span>
      {review.said ? (
        <span
          className={`text-sm whitespace-pre-wrap break-words ${strong}`}
          data-testid="job-review-said"
        >
          {review.said}
        </span>
      ) : null}
    </div>
  );
};

/**
 * A "you" check (DASH-124): there's no separate approver — the bot's
 * check whose Who decides is "You approve" waits here. Its work, a note for
 * the bot if you send it back, Approve / Send back, and "Edit <bot>'s
 * checks ›" (the checks window over this page).
 */
export const ApproveCard = ({
  botName,
  work,
  handoff = null,
  since,
  now,
  checkName = null,
  busy = false,
  onApprove,
  onSendBack,
  onEditChecks = null,
  review = null,
  title = null,
}) => {
  const { muted } = useConfigTokens();
  const [reason, setReason] = useState("");
  const line = [
    youCheckLine(botName, checkName),
    since ? `waiting since ${whenText(since, now)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Box testId="job-waiting">
      <div className="flex flex-col gap-0.5">
        <Head>{title || youCheckTitle(botName)}</Head>
        {line ? (
          <span className={`text-xs ${muted}`} data-testid="job-waiting-check">
            {line}
          </span>
        ) : null}
      </div>
      <ReviewVerdict review={review} />
      <ApprovalWork botName={botName} work={work} handoff={handoff} />
      <TextArea
        label={`Note for ${botName} if you send it back`}
        rows={2}
        value={reason}
        onChange={(v) => setReason(v)}
      />
      <div className="flex flex-row flex-wrap items-center gap-2">
        {onEditChecks ? (
          <Button3
            title={`Edit ${botName}'s checks ›`}
            size="sm"
            onClick={() => onEditChecks()}
          />
        ) : null}
        <span className="flex-1" />
        <Button3
          title="Send back"
          size="sm"
          disabled={busy || !reason.trim()}
          onClick={() => onSendBack(reason.trim())}
        />
        <Button
          title="Approve"
          size="sm"
          disabled={busy}
          onClick={() => onApprove()}
        />
      </div>
    </Box>
  );
};

/**
 * Another bot passed the check ("A bot reviews"): a compact green line in
 * place of a card — nothing needed from you.
 */
export const BotPassedLine = ({ goal }) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const passes = botPassesOf(goal);
  if (!passes.length) return null;
  const botName = jobBot(goal).name;
  return (
    <div className="flex flex-col gap-1" data-testid="job-bot-passed">
      {passes.map((p, i) => (
        <div
          key={i}
          className={`flex flex-col gap-0.5 px-3 py-2 rounded-md border ${status.success.border} ${status.success.bg}`}
        >
          <span className={`text-sm ${status.success.text}`}>
            {`✓ ${botPassText(p, botName)}`}
          </span>
          {p.said ? <span className={`text-xs ${muted}`}>{p.said}</span> : null}
        </div>
      ))}
    </div>
  );
};

/**
 * A handoff's question (DASH-101): the question, an answer box (the
 * answer goes back to the bot, which goes on), and Close.
 */
export const AskCard = ({
  botName,
  question,
  work = "",
  busy = false,
  onAnswer,
  onClose,
}) => {
  const { muted, strong, hairline, fieldBg } = useConfigTokens();
  const [answer, setAnswer] = useState("");
  const [showFull, setShowFull] = useState(false);
  const cut = typeof question === "string" && question.endsWith(QUESTION_CUT);
  const shown = cut ? question.slice(0, -QUESTION_CUT.length) : question;
  return (
    <Box testId="job-asking">
      <Head>{`${botName} asks you`}</Head>
      <div
        className={`max-h-72 overflow-y-auto p-3 rounded-md border text-sm whitespace-pre-wrap break-words ${hairline} ${fieldBg} ${strong}`}
        data-testid="job-question"
      >
        {shown}
      </div>
      {cut ? (
        <span className={`text-xs ${muted}`} data-testid="job-question-cut">
          The question was shortened.
          {work ? " Show the full answer to read all of it." : ""}
        </span>
      ) : null}
      {cut && work ? (
        <span className="flex flex-row">
          <Button3
            title={
              showFull
                ? `Hide ${botName}'s full answer`
                : `Show ${botName}'s full answer`
            }
            size="sm"
            onClick={() => setShowFull(!showFull)}
          />
        </span>
      ) : null}
      {cut && work && showFull ? (
        <div
          data-testid="job-question-full"
          className={`max-h-72 overflow-y-auto p-3 rounded-md border text-sm ${hairline} ${fieldBg} ${strong}`}
        >
          <StepProse text={work} />
        </div>
      ) : null}
      <TextArea
        label={`Your answer. ${botName} gets it and goes on.`}
        rows={2}
        value={answer}
        onChange={(v) => setAnswer(v)}
      />
      <div className="flex flex-row items-center justify-end gap-2">
        <Button3
          title="Close it (it fails)"
          size="sm"
          disabled={busy}
          onClick={() => onClose()}
        />
        <Button
          title="Send answer"
          size="sm"
          disabled={busy || !answer.trim()}
          onClick={() => onAnswer(answer.trim())}
        />
      </div>
    </Box>
  );
};

/**
 * What the "came to you" card says and does (DASH-223), from the timeline's
 * stoppedAt: why it waits, and a button named for what it really does.
 */
export function cameCardText({ botName, tries = 1, stoppedAt = null }) {
  const at = stoppedAt || {};
  const name = at.name || "A check";
  if (at.setup) {
    return {
      title: `A check couldn't run: ${name}`,
      why: at.reason || "",
      means: `${botName} did nothing wrong: the check's own settings need fixing. Fix them in Edit checks, then run the check again on the same work.`,
      retry: "Run the check again",
    };
  }
  if (at.isCheck) {
    return {
      title: `Waiting for you · ${name} didn't pass on try ${Math.max(1, tries)}`,
      why: at.reason || "",
      means: `Send it back and ${botName} works on it again with what failed; or close it and the job fails.`,
      retry: `Send it back to ${botName}`,
    };
  }
  return {
    title: "Waiting for you",
    why: at.reason || "",
    means: `Send it back and ${botName} runs again; or close it and the job fails.`,
    retry: `Send it back to ${botName}`,
  };
}

/** Checks that need a look: why, then one more try (named for what it does), or close it. */
export const CameCard = ({
  botName,
  title,
  why = "",
  means = "",
  retryTitle = "",
  busy = false,
  onRetry,
  onClose,
  onEditChecks = null,
}) => (
  <Box testId="job-came-card">
    <Head>{title || "Waiting for you"}</Head>
    {why ? (
      <span className="text-sm" data-testid="job-came-why">
        {why}
      </span>
    ) : null}
    {means ? (
      <span className="text-xs" data-testid="job-came-means">
        {means}
      </span>
    ) : null}
    <div className="flex flex-row flex-wrap gap-2">
      {onEditChecks ? (
        <Button3
          title="Edit checks"
          size="sm"
          disabled={busy}
          onClick={() => onEditChecks()}
        />
      ) : null}
      <Button2
        title={retryTitle || `Send it back to ${botName}`}
        size="sm"
        disabled={busy}
        onClick={() => onRetry()}
      />
      <Button3
        title="Close it (it fails)"
        size="sm"
        disabled={busy}
        onClick={() => onClose()}
      />
    </div>
  </Box>
);

/**
 * A bot waiting on a tool approval: what it wants, Allow once, Always allow
 * for <bot> (when it can be remembered), or Deny.
 */
export const ToolApprovalCard = ({
  approval,
  botName,
  busy = false,
  allowAlways = true,
  onAnswer,
}) => {
  const { muted } = useConfigTokens();
  const request = (approval && approval.request) || {};
  const always = allowAlways && canAlwaysAllow(request);
  const who = botName || "it";
  return (
    <Box testId="job-approval">
      <Head>{approvalText(request, botName)}</Head>
      <ApprovalPreview request={request} />
      <span className={`text-xs ${muted}`} data-testid="approval-means">
        {`Its run waits for your answer. Allow once lets ${who} do this now${always ? `; Always allow lets ${who} do it again without asking` : ""}; Deny and it's told no.`}
      </span>
      <div className="flex flex-row flex-wrap items-center justify-end gap-2">
        <Button3
          title="Deny"
          size="sm"
          disabled={busy}
          onClick={() => onAnswer({ allow: false })}
        />
        {always ? (
          <Button3
            title={`Always allow for ${botName || "this bot"}`}
            size="sm"
            disabled={busy}
            onClick={() => onAnswer({ allow: true, remember: true })}
          />
        ) : null}
        <Button
          title="Allow once"
          size="sm"
          disabled={busy}
          onClick={() => onAnswer({ allow: true })}
        />
      </div>
    </Box>
  );
};

/** A paused bot holds the job: Resume. */
export const PausedCard = ({ title, resumeTitle, busy = false, onResume }) => (
  <Box testId="job-paused">
    <Head>{title}</Head>
    <div>
      <Button
        title={resumeTitle}
        size="sm"
        disabled={busy}
        onClick={() => onResume()}
      />
    </div>
  </Box>
);

/**
 * What a bot's checks job waits on you for, from its timeline's last row:
 * { kind: "approve"|"review"|"ask"|"came", now, task, bot, tries } or
 * null. "review": its reviewer said "ask" (DASH-206).
 */
export function goalNeedsYou(goal) {
  if (!goal || goal.closed) return null;
  const rows = jobTimeline(goal);
  const now = rows[rows.length - 1];
  const task = (goal.tasks || [])[0] || null;
  if (!now || !task) return null;
  const tries = rows.filter((r) => r.type === "try").length;
  const bot = jobBot(goal);
  if (now.state === "waiting")
    return { kind: "approve", now, task, bot, tries, check: youCheckOf(goal) };
  if (now.state === "needs-you" && now.asks)
    return { kind: "ask", now, task, bot, tries };
  // Its reviewer is unsure (DASH-206): the approval card, with its reason.
  if (now.state === "needs-you" && now.reviewAsk)
    return { kind: "review", now, task, bot, tries };
  if (now.state === "needs-you") return { kind: "came", now, task, bot, tries };
  return null;
}

/**
 * The card a bot's checks job waits on you with, or nothing. `onAction`
 * (taskId, action) is the goals' task move (goals.taskAction).
 */
export const GoalNeedsYouCard = ({
  goal,
  busy = false,
  onAction,
  now,
  editChecks = true,
  handoff = null,
}) => {
  const [editing, setEditing] = useState(false);
  const need = goalNeedsYou(goal);
  if (!need) return null;
  const { task, bot, tries } = need;
  if (need.kind === "approve" || need.kind === "review") {
    const asked = need.kind === "review" ? need.now.reviewAsk : null;
    // The reviewer that ran just before (DASH-206): its verdict on the card.
    const review = asked
      ? {
          name: asked.name,
          reviewer: asked.reviewer,
          verdict: "ask",
          said: asked.reason,
        }
      : reviewOf(goal);
    return (
      <>
        <ApproveCard
          botName={bot.name}
          work={need.now.work}
          handoff={handoff}
          since={need.now.since}
          now={now}
          checkName={asked ? asked.name : need.check ? need.check.name : null}
          title={asked ? reviewAskTitle(asked.reviewer, bot.name) : null}
          review={review}
          busy={busy}
          onApprove={() => onAction(task.id, "done")}
          onSendBack={(reason) =>
            onAction(task.id, { type: "send-back", reason })
          }
          onEditChecks={editChecks && bot.id ? () => setEditing(true) : null}
        />
        {/* Over this page; closing leaves you on the same step (4b). */}
        {editing ? (
          <JobChecksWindow botId={bot.id} onClose={() => setEditing(false)} />
        ) : null}
      </>
    );
  }
  if (need.kind === "ask") {
    return (
      <AskCard
        botName={bot.name}
        question={need.now.asks}
        work={need.now.work}
        busy={busy}
        onAnswer={(reason) => onAction(task.id, { type: "answer", reason })}
        onClose={() => onAction(task.id, "close")}
      />
    );
  }
  const text = cameCardText({
    botName: bot.name,
    tries,
    stoppedAt: need.now.stoppedAt,
  });
  return (
    <>
      <CameCard
        botName={bot.name}
        title={text.title}
        why={text.why}
        means={text.means}
        retryTitle={text.retry}
        busy={busy}
        onRetry={() => onAction(task.id, "one-more-round")}
        onClose={() => onAction(task.id, "close")}
        onEditChecks={editChecks && bot.id ? () => setEditing(true) : null}
      />
      {editing ? (
        <JobChecksWindow botId={bot.id} onClose={() => setEditing(false)} />
      ) : null}
    </>
  );
};

/** Every pending tool approval, kept fresh as they come and go. */
export function useApprovals({ skip = false } = {}) {
  const [approvals, setApprovals] = useState([]);
  const reload = useCallback(async () => {
    const b = botsApi();
    if (skip || !b || typeof b.listApprovals !== "function") return;
    try {
      const list = await b.listApprovals();
      setApprovals(Array.isArray(list) ? list : []);
    } catch (_e) {
      // keep what's shown on a transient IPC error
    }
  }, []);
  useEffect(() => {
    reload();
    const b = botsApi();
    if (skip || !b) return undefined;
    const ids = [];
    // A change carries the whole list; a new one alone means read again.
    if (typeof b.onApprovalsChanged === "function") {
      ids.push(
        b.onApprovalsChanged((payload) =>
          payload && Array.isArray(payload.approvals)
            ? setApprovals(payload.approvals)
            : reload(),
        ),
      );
    }
    if (typeof b.onApprovalPending === "function") {
      ids.push(b.onApprovalPending(() => reload()));
    }
    return () => {
      for (const id of ids) {
        try {
          if (typeof b.removeListener === "function") b.removeListener(id);
        } catch (_e) {
          // already gone
        }
      }
    };
  }, [reload, skip]);
  return { approvals, reload };
}

/** A bot's pending approvals, from the list. */
export const approvalsOf = (approvals, botId) =>
  (approvals || []).filter(
    (a) =>
      a &&
      a.request &&
      botId != null &&
      String(a.request.botId) === String(botId),
  );

/** Answer a tool approval in Dash. */
export async function answerApproval(id, decision) {
  const b = botsApi();
  if (!b || typeof b.approve !== "function") return null;
  return b.approve(id, decision);
}

/**
 * A bot's pending tool approvals as cards. `approvals`: the list, when the
 * caller already reads it (else this reads it, live).
 */
export const BotApprovals = ({ botId, botName, approvals = null }) => {
  const own = useApprovals({ skip: !!approvals });
  const list = approvalsOf(approvals || own.approvals, botId);
  const [busy, setBusy] = useState(null);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="job-approvals">
      {list.map((a) => (
        <ToolApprovalCard
          key={a.id}
          approval={a}
          botName={botName}
          busy={busy === a.id}
          onAnswer={async (decision) => {
            setBusy(a.id);
            try {
              await answerApproval(a.id, decision);
            } finally {
              setBusy(null);
              if (!approvals) own.reload();
            }
          }}
        />
      ))}
    </div>
  );
};

/** Open a bot's settings at a section ("commands", "folders", …). */
export function openBotSettings(botId, section = null) {
  if (typeof window === "undefined" || !botId) return;
  window.dispatchEvent(
    new CustomEvent("dash:open-bot", {
      detail: {
        botId,
        tab: "settings",
        ...(section ? { focus: section } : {}),
      },
    }),
  );
}

/**
 * Its setup refused a command or tool, so the run failed (DASH-115): the
 * exact command or tool, why, the fix, and a way to the bot's settings at
 * that section. Nothing to approve: the bot's setup is the answer.
 */
export const BlockedCard = ({ refusal, botId, botName }) => {
  const { muted, strong, hairline, fieldBg } = useConfigTokens();
  const status = useStatusTokens();
  if (!refusal) return null;
  return (
    <div
      data-testid="job-blocked"
      className={`flex flex-col gap-2 p-4 rounded-lg border ${status.error.accentBorder} ${status.error.bg}`}
    >
      <span className={`text-sm font-semibold ${status.error.text}`}>
        {`Blocked: ${botName || "the bot"} can't ${refusal.kind === "command" ? "run this command" : "use this tool"}`}
      </span>
      <div
        data-testid="job-blocked-what"
        className={`rounded-md border px-2 py-1.5 font-mono text-xs whitespace-pre-wrap break-all select-text ${hairline} ${fieldBg} ${strong}`}
      >
        {refusal.what}
      </div>
      <span className={`text-sm ${strong}`} data-testid="job-blocked-why">
        {`Why: ${refusal.why}.`}
      </span>
      <span className={`text-sm ${muted}`} data-testid="job-blocked-fix">
        {refusal.fix}
      </span>
      <div>
        <Button2
          title={`Open ${botName || "the bot"}'s ${refusalSectionText(refusal.section)}`}
          size="sm"
          onClick={() => openBotSettings(botId, refusal.section)}
        />
      </div>
    </div>
  );
};

const goalsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.goals) ||
  null;

const resume = (botId) => {
  const api = botsApi();
  if (api && api.resumeBot) return api.resumeBot(botId);
  return null;
};

const ACTIVE_STEP = new Set(["running", "checking"]);

/**
 * What a job's step waits on you for, with its action (DASH-113/124): a
 * "you" check, a handoff's question or checks that need a look (its goal,
 * read live), a tool approval, or a paused bot. The same cards on the job,
 * the team page and the conversation. `withApprovals`: false when the
 * caller shows the tool approvals itself.
 */
export const StepNeedsYou = ({
  step,
  goal,
  approvals,
  refreshGoal,
  withApprovals = true,
}) => {
  const { muted } = useConfigTokens();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (fn) => {
    setBusy(true);
    setError("");
    try {
      const r = await fn();
      if (r && r.error) setError(r.error);
    } catch (e) {
      setError((e && e.message) || "That didn't work.");
    } finally {
      setBusy(false);
      // It updates in place: read its goal again (its change also comes
      // over goals:changed and the job's own change).
      if (refreshGoal) refreshGoal();
    }
  };
  const cards = [];
  if (step.status === "needs-you" && step.waiting === "paused") {
    cards.push(
      <PausedCard
        key="paused"
        title={`${step.botName} is paused, so it hasn't started`}
        resumeTitle={`Resume ${step.botName}`}
        busy={busy}
        onResume={() => act(() => resume(step.botId))}
      />,
    );
  }
  if (goal && goalNeedsYou(goal)) {
    cards.push(
      <GoalNeedsYouCard
        key="goal"
        goal={goal}
        handoff={step.handoff || null}
        busy={busy}
        onAction={(taskId, action) =>
          act(() => {
            const api = goalsApi();
            return api && api.taskAction
              ? api.taskAction(taskId, action)
              : null;
          })
        }
      />,
    );
  }
  if (
    withApprovals &&
    (ACTIVE_STEP.has(step.status) || step.status === "needs-you")
  ) {
    cards.push(
      <BotApprovals
        key="approvals"
        botId={step.botId}
        botName={step.botName}
        approvals={approvals}
      />,
    );
  }
  if (!cards.length) return null;
  return (
    <div className="flex flex-col gap-2 pt-1" data-testid="job-step-needs-you">
      {cards}
      {error ? (
        <span className={`text-xs ${muted}`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
};

/** One job's needs-you step, away from the job: its title, then its cards. */
const JobNeedsYouCard = ({ job, step, approvals, withApprovals }) => {
  const { muted } = useConfigTokens();
  const { goal, refresh } = useGoal(step.goalId || null);
  useEffect(() => {
    if (step.goalId) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.status, step.summary]);
  return (
    <div className="flex flex-col gap-1" data-testid="needs-you-job">
      <span className="flex flex-row flex-wrap items-center gap-2 text-xs">
        <span className={muted} data-testid="needs-you-job-line">
          {[jobNumberText(job), jobTitleText(job), step.botName]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <Button3
          title="Open the job"
          size="sm"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("dash:open-page", {
                detail: { page: "jobs", jobId: job.id },
              }),
            )
          }
        />
      </span>
      <StepNeedsYou
        step={step}
        goal={goal}
        approvals={approvals}
        refreshGoal={refresh}
        withApprovals={withApprovals}
      />
    </div>
  );
};

/**
 * Everything a team waits on you for, as cards with their buttons
 * (DASH-124): its jobs' needs-you steps (a "You approve" check, a
 * question, a paused bot) and its bots' tool approvals. Renders nothing
 * when nothing waits. Used by the team page banner and a lead's
 * conversation.
 *
 * @param {string|number} [workspaceId]  the team's dashboard (its jobs)
 * @param {string} [leadId]  only this lead's jobs
 * @param {object[]} bots   the team's bots ({ id, name }), for approvals
 * @param {object[]} [approvals]  every pending tool approval, when the
 *   caller already reads them (else this reads them, live)
 */
export const TeamNeedsYouCards = ({
  workspaceId = null,
  leadId = null,
  bots = [],
  approvals: given = null,
  testId = "team-needs-you",
}) => {
  const { jobs } = useJobs(workspaceId, {
    open: true,
    skip: workspaceId == null,
  });
  const own = useApprovals({ skip: !!given });
  const approvals = given || own.approvals;
  const reload = given ? () => {} : own.reload;
  const [busy, setBusy] = useState(null);
  const waiting = jobsNeedingYou(jobs, { leadId });
  const loose = looseApprovals(
    approvals,
    (bots || []).map((b) => b && b.id),
    waiting.map((w) => w.step.botId),
  );
  if (!waiting.length && !loose.length) return null;
  const nameOf = (id) =>
    ((bots || []).find((b) => b && String(b.id) === String(id)) || {}).name;
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      {waiting.map(({ job, step }) => (
        <JobNeedsYouCard
          key={job.id}
          job={job}
          step={step}
          approvals={approvals}
          withApprovals
        />
      ))}
      {loose.map((a) => (
        <ToolApprovalCard
          key={a.id}
          approval={a}
          botName={nameOf(a.request.botId)}
          busy={busy === a.id}
          onAnswer={async (decision) => {
            setBusy(a.id);
            try {
              await answerApproval(a.id, decision);
            } finally {
              setBusy(null);
              reload();
            }
          }}
        />
      ))}
    </div>
  );
};
