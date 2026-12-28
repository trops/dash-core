/**
 * JobScreenSteps — the picked job's steps on a dashboard's Jobs screen
 * (DASH-339, John's approved step-accordion board, 2026-12-16): each step
 * is a row that opens to its bot's log (JobStepLog). The step waiting on
 * you, failed or working opens on its own; a step opened from elsewhere
 * (a "needs you" anywhere) opens and scrolls into view. A step that
 * finishes closes, and once you've answered one, the next bot's step comes
 * into view as it starts (lead-workspace PRD AC10c). The bots still to
 * come open to "<bot> hasn't started yet."
 *
 * What the job's Log showed apart from its steps stays here: earlier tries
 * (folded, above), the team's repo copies before its first bot, and what
 * fired after its bots.
 */
import React, { useEffect, useRef, useState } from "react";
import { Caption, ListRow, StatusBadge } from "@trops/dash-react";
import { BuildLogRow, useLogTones } from "../LeadWorkspace/BuildLogRows";
import { EarlierTry, stepAnchor } from "./JobBuildLog";
import { JobStepLog } from "./JobStepLog";
import { codeText } from "./CodeText";
import { OPEN_ON_ITS_OWN, stepChanges, stepStatuses } from "./followSteps";
import { actionRows, repoCopyRows, thisTryParts } from "./jobLogView";

const timeOf = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const botOf = (r) => String(r.title || "").split(" · ")[0];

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
    return !!(r.step && OPEN_ON_ITS_OWN.includes(r.step.status));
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
      <div>
        {steps.map((r) => (
          <div key={r.key} id={r.step ? stepAnchor(r.step) : undefined}>
            <ListRow
              testId="job-step-line"
              title={codeText(r.title)}
              expanded={isOpen(r)}
              onToggle={(next) => toggle(r, next)}
              expandLabel={`${botOf(r)}'s log`}
              details={
                isOpen(r) ? (
                  r.step ? (
                    <JobStepLog
                      job={job}
                      step={r.step}
                      approvals={approvals}
                      now={now}
                      needsYouApart={
                        needsYouStepId != null && r.step.id === needsYouStepId
                      }
                      waits={r.step.id === waitsStepId ? waits : null}
                    />
                  ) : (
                    <Caption block>{`${botOf(r)} hasn't started yet.`}</Caption>
                  )
                ) : null
              }
              leading={<StatusBadge compact state={r.state} />}
              control={
                r.time ? (
                  <Caption>{r.time}</Caption>
                ) : (
                  <StatusBadge dot={false} state={r.state}>
                    {r.word}
                  </StatusBadge>
                )
              }
            />
          </div>
        ))}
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
