/**
 * JobScreenSteps — the picked job's steps on a dashboard's Jobs screen,
 * told top to bottom like a bot's own run (John's drawing 27, 2026-12-28;
 * jobSequence.js): who asked whom, each try, its checks, what was handed on.
 * Each bot's View its work opens its whole log (JobStepLog; DASH-339, John's
 * approved step-accordion board, 2026-12-16). The step waiting on you or failed
 * opens on its own; a bot at work turns a spinner and stays folded (John,
 * 2026-12-29). A step opened from elsewhere (a "needs you" anywhere) opens
 * and scrolls into view. A step that
 * finishes closes, and once you've answered one, the next bot's step comes
 * into view as it starts (lead-workspace PRD AC10c). The bots still to
 * come say "<bot> hasn't started yet".
 *
 * What the job's Log showed apart from its steps stays here: earlier tries
 * (folded, above), the team's repo copies before its first bot, and what
 * fired after its bots.
 */
import React, { useEffect, useRef, useState } from "react";
import { Button3, useStatusTokens } from "@trops/dash-react";
import { RowTime, SequenceEvent, SequenceRow } from "../Goals/SequenceRow";
import { Pictures } from "../Goals/Pictures";
import { useGoal } from "../../hooks/useGoals";
import { BuildLogRow, useLogTones } from "../LeadWorkspace/BuildLogRows";
import { EarlierTry, stepAnchor } from "./JobBuildLog";
import { JobStepLog } from "./JobStepLog";
import { StepProse } from "./StepMessage";
import { codeText } from "./CodeText";
import { OPEN_ON_ITS_OWN, stepChanges, stepStatuses } from "./followSteps";
import { actionRows, repoCopyRows, thisTryParts } from "./jobLogView";
import { partsOf, sequenceOf, startOf } from "./jobSequence";
import { jobTitleText } from "./jobText";

const timeOf = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const WORK_ICON = {
  // Seen at a glance, with the work folded.
  running: ["spinner", "warning"],
  checking: ["spinner", "warning"],
  "needs-you": ["hand", "warning"],
  failed: ["xmark", "error"],
  stopped: ["circle-stop", null],
  skipped: ["forward", null],
};
const NOW_ICON = {
  done: ["check-double", "success"],
  wait: ["hand", "warning"],
  stop: ["circle-stop", null],
  run: ["spinner", "warning"],
};

/** Who started a step: "You asked Triage · 9:58 AM". */
const StartRow = ({ job, item, now }) => {
  const { muted, strong } = useLogTones();
  const start = startOf(job, item);
  if (!start) return null;
  const quote = item.first && start.who === "You" && !job.test;
  return (
    <SequenceRow icon="comment" testId="job-asked">
      <span className={`text-sm ${strong}`}>
        <span className="font-semibold">{start.who}</span>
        {start.did}
        <RowTime at={start.at} now={now} />
      </span>
      {quote && jobTitleText(job) ? (
        <span
          className={`text-sm italic ${muted}`}
        >{`"${jobTitleText(job)}"`}</span>
      ) : null}
    </SequenceRow>
  );
};

/** A bot's part of the job: its tries, their checks, and its whole log. */
const StepRows = ({
  job,
  row,
  next,
  now,
  approvals,
  isOpen,
  onToggle,
  needsYouApart,
  waits,
  last,
}) => {
  const { muted, strong } = useLogTones();
  const status = useStatusTokens();
  const step = row.step;
  const { goal, refresh } = useGoal(step.goalId || null);
  useEffect(() => {
    if (step.goalId) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.status, step.summary]);
  // An earlier try's own answer, opened in place.
  const [openTry, setOpenTry] = useState(null);
  // At work, but stopped to ask you something (a tool to allow).
  const asks = needsYouApart && ["running", "checking"].includes(step.status);
  const parts = partsOf(step, goal).map((r) =>
    asks && r.type === "work"
      ? { ...r, state: "needs-you", words: "is waiting on you" }
      : r,
  );
  const viewButton = (open, onClick, of = "") => (
    <Button3
      title={open ? "Hide its work" : "View its work"}
      ariaLabel={`${open ? "Hide" : "View"} its work: ${row.name}${of}`}
      size="sm"
      onClick={onClick}
    />
  );
  return parts.map((r, i) => {
    const end = last && i === parts.length - 1;
    if (r.type === "work" || r.type === "try") {
      const [icon, tone] = WORK_ICON[r.state] || ["robot", null];
      const earlier = !r.log && !!r.answer;
      const tryOpen = earlier && openTry === r.n;
      return (
        <SequenceRow
          key={i}
          icon={icon}
          iconClass={tone ? status[tone].icon : ""}
          testId={r.log ? "job-step-line" : "job-try"}
          last={end}
        >
          <span className="flex flex-row flex-wrap items-center gap-2">
            <span className={`text-sm ${strong}`}>
              <span className="font-semibold">{row.name}</span>
              {r.type === "try"
                ? ` finished, try ${r.n} of ${r.of}`
                : ` ${r.words}`}
              <RowTime at={r.at} ms={r.ms} now={now} />
            </span>
            {r.log
              ? viewButton(isOpen, () => onToggle(!isOpen))
              : earlier
                ? viewButton(
                    tryOpen,
                    () => setOpenTry(tryOpen ? null : r.n),
                    `, try ${r.n}`,
                  )
                : null}
          </span>
          {r.log && row.text ? (
            <span className={`text-sm ${muted}`}>{codeText(row.text)}</span>
          ) : null}
          <Pictures
            pictures={r.pictures}
            title={[job.item && job.item.id, row.name]
              .filter(Boolean)
              .join(" · ")}
          />
          {tryOpen ? (
            <div data-testid="job-try-work">
              <StepProse text={r.answer} full />
            </div>
          ) : null}
          {r.log && isOpen ? (
            <div className="pt-2">
              <JobStepLog
                job={job}
                step={step}
                approvals={approvals}
                now={now.getTime()}
                needsYouApart={needsYouApart}
                waits={waits}
              />
            </div>
          ) : null}
        </SequenceRow>
      );
    }
    if (r.type === "now") {
      const [icon, tone] = NOW_ICON[r.state];
      return (
        <SequenceRow
          key={i}
          icon={icon}
          iconClass={tone ? status[tone].icon : muted}
          testId="job-now"
          last={end}
        >
          <span className={`text-sm ${strong}`}>
            <span className="font-semibold">{r.words}</span>
            {r.state === "done" && next ? (
              <span className={muted}>{` → ${next}`}</span>
            ) : null}
          </span>
        </SequenceRow>
      );
    }
    return (
      <SequenceEvent key={i} row={r} botName={row.name} now={now} last={end} />
    );
  });
};

/**
 * @param {object} job
 * @param {Array}  steps           jobScreenSteps rows
 * @param {Array}  approvals
 * @param {number} now
 * @param {string} needsYouStepId  the step that waits on you (its buttons
 *                                 are in the job's bar)
 * @param {node}   waits           why a step waits (its fix), in that step
 * @param {string} waitsStepId     that step
 * @param {object} goTo            { stepId, nonce }: open it and go there
 */
export const JobScreenSteps = ({
  job,
  steps,
  approvals = [],
  now,
  needsYouStepId = null,
  waits = null,
  waitsStepId = null,
  goTo = null,
}) => {
  const { muted, hairline } = useLogTones();
  const at = new Date(now || Date.now());
  const sequence = sequenceOf(job, steps);
  const [opened, setOpened] = useState(() => new Set());
  const [closed, setClosed] = useState(() => new Set());
  const goStep = goTo ? goTo.stepId : null;
  const goNonce = goTo ? goTo.nonce : null;
  useEffect(() => {
    if (!goStep) return;
    setOpened((was) => new Set([...was, goStep]));
    setClosed((was) => {
      const next = new Set(was);
      next.delete(goStep);
      return next;
    });
  }, [goStep, goNonce]);
  // Follow the work: what you opened to answer closes once it's over, and
  // after your answer the next step to start is brought into view.
  const seen = useRef({ jobId: null, statuses: new Map() });
  const following = useRef(false);
  const statuses = stepStatuses(job);
  const statusKey = JSON.stringify([...statuses]);
  useEffect(() => {
    const was = seen.current;
    seen.current = { jobId: job.id, statuses };
    if (was.jobId !== job.id) {
      following.current = false;
      return;
    }
    const { finished, answered, started } = stepChanges(was.statuses, statuses);
    if (finished.length) {
      setOpened((o) => new Set([...o].filter((id) => !finished.includes(id))));
    }
    if (answered) following.current = true;
    if (!started || !following.current) return;
    following.current = false;
    const el = document.getElementById(stepAnchor({ id: started }));
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, statusKey]);
  const isOpen = (r) => {
    const id = r.step ? r.step.id : r.key;
    if (closed.has(id)) return false;
    if (opened.has(id)) return true;
    return !!(
      r.step &&
      (OPEN_ON_ITS_OWN.includes(r.step.status) || id === needsYouStepId)
    );
  };
  const toggle = (r, next) => {
    const id = r.step ? r.step.id : r.key;
    // You're looking at something else: don't take you away from it.
    following.current = false;
    setOpened((was) => {
      const s = new Set(was);
      if (next) s.add(id);
      else s.delete(id);
      return s;
    });
    setClosed((was) => {
      const s = new Set(was);
      if (next) s.delete(id);
      else s.add(id);
      return s;
    });
  };
  const tries = job.tries || [];
  const copies = repoCopyRows(job, { time: timeOf });
  const actions = actionRows(job, { time: timeOf });
  return (
    <div className="flex flex-col gap-2" data-testid="job-screen-steps">
      {tries.map((t) => (
        <EarlierTry key={t.try} job={job} t={t} now={now} flat />
      ))}
      {tries.length ? (
        <span
          className={`text-xs font-semibold uppercase tracking-wider ${muted}`}
          data-testid="job-this-try"
        >
          {thisTryParts(job, { time: timeOf }).join(" · ")}
        </span>
      ) : null}
      {copies.length ? (
        <div className="flex flex-col" data-testid="job-repo-copies">
          {copies.map((r, i) => (
            <BuildLogRow key={r.id} row={r} first={!i} testId="job-repo-copy" />
          ))}
        </div>
      ) : null}
      <div className="flex flex-col">
        {sequence.map((item, i) => {
          const r = item.row;
          const last = i === sequence.length - 1;
          if (item.kind === "start")
            return (
              <StartRow key={`start:${r.key}`} job={job} item={item} now={at} />
            );
          if (item.kind === "ahead")
            return (
              <SequenceRow
                key={r.key}
                icon="robot"
                iconClass={muted}
                testId="job-step-ahead"
                last={last}
              >
                <span className={`text-sm ${muted}`}>
                  {`${r.name} hasn't started yet`}
                </span>
              </SequenceRow>
            );
          return (
            <div key={r.key} id={stepAnchor(r.step)} data-testid="job-step">
              <StepRows
                job={job}
                row={r}
                next={item.next}
                now={at}
                approvals={approvals}
                isOpen={isOpen(r)}
                onToggle={(open) => toggle(r, open)}
                needsYouApart={
                  needsYouStepId != null && r.step.id === needsYouStepId
                }
                waits={r.step.id === waitsStepId ? waits : null}
                last={last}
              />
            </div>
          );
        })}
      </div>
      {actions.length ? (
        <div
          className={`flex flex-col rounded-md border ${hairline}`}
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

export default JobScreenSteps;
