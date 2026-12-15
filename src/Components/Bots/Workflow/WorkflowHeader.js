import React from "react";
import {
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  ConfirmationModal,
  FontAwesomeIcon,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { setupCountText } from "../../../utils/teamChecklist";
import { JobCounts } from "../TeamStrip";

/**
 * The Workflow screen's header (the screen map's Workflow story,
 * DASH-336): "← <the dashboard>", the workflow's name and its state (No
 * steps yet / On / Paused, a label), then the team's run controls — Run
 * now, Pause / Resume, Stop, Test — Setup N/5 (the team's setup sheet,
 * until DASH-337) and Jobs with its counts. A dashboard has one workflow,
 * so there's no switcher. With no steps, Run now, Pause, Stop and Test are
 * off, saying "Add a step first".
 *
 * @param {object} controls  useTeamRunControls
 * @param {{ running, needYou }} [jobCounts]  the dashboard's Jobs counts
 */
const NO_STEPS = "Add a step first";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const Label = ({ icon, children }) => (
  <span className="inline-flex items-center gap-1.5">
    <FontAwesomeIcon icon={icon} className="h-3 w-3" />
    {children}
  </span>
);

export function WorkflowHeader({
  dashboardName,
  wfName,
  empty = false,
  controls,
  jobCounts = null,
  onBack,
  onSetup,
  onOpenJobs = null,
}) {
  const c = controls;
  const paused = c.paused;
  const runWhy = empty ? NO_STEPS : c.onlyText || undefined;
  const stopping = c.jobsRunning || 0;
  return (
    <div
      ref={c.rootRef}
      className="flex flex-col shrink-0 px-6 py-3"
      style={{ borderBottom: "1px solid var(--hairline)", minHeight: 64 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button3
            onClick={onBack || undefined}
            ariaLabel={`Back to ${dashboardName}`}
          >
            <Label icon="arrow-left">{dashboardName}</Label>
          </Button3>
          <SubHeading padding={false} title={wfName} />
          {/* One line, never squeezed into a wrapped pill. */}
          <span
            data-testid="workflow-status"
            className="shrink-0 whitespace-nowrap"
          >
            <StatusBadge
              dot={false}
              state={empty ? "neutral" : paused ? "warning" : "success"}
              label={empty ? "No steps yet" : paused ? "Paused" : "On"}
            />
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={c.runNow}
            disabled={empty || !c.canRunNow}
            tooltip={runWhy}
          >
            <Label icon="play">Run now</Label>
          </Button>
          <ButtonIcon3
            icon={paused ? "play" : "pause"}
            variant="outline"
            disabled={empty}
            ariaLabel={paused ? "Resume the workflow" : "Pause the workflow"}
            tooltip={
              empty
                ? NO_STEPS
                : paused
                  ? "Resume the team, its lead too"
                  : "Pause the team, its lead too"
            }
            onClick={c.togglePause}
          />
          <Button2
            onClick={() => c.setConfirmStop(true)}
            disabled={empty || !c.busy}
            tooltip={empty ? NO_STEPS : undefined}
          >
            <Label icon="stop">Stop</Label>
          </Button2>
          <Button2
            onClick={c.test}
            disabled={empty || !!c.onlyText || c.testing}
            tooltip={runWhy}
          >
            <Label icon="flask">Test</Label>
          </Button2>
          {/* Kept until DASH-337 splits the setup sheet (was "Setup & test"). */}
          <Button2 onClick={onSetup}>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                data-testid="team-setup-dot"
                style={{
                  color: c.setupOk ? "var(--st-done)" : "var(--st-wait)",
                }}
              >
                ●
              </span>
              {setupCountText(c.setup)}
            </span>
          </Button2>
          <Button3 onClick={onOpenJobs || undefined}>
            <span
              className="inline-flex items-center gap-1.5"
              data-testid="workflow-jobs"
            >
              <FontAwesomeIcon icon="clock" className="h-3 w-3" />
              Jobs
              <JobCounts
                running={(jobCounts && jobCounts.running) || 0}
                needYou={(jobCounts && jobCounts.needYou) || 0}
              />
            </span>
          </Button3>
        </div>
      </div>
      {c.note ? (
        <div
          role="status"
          className="mt-2 text-sm dr-role-muted"
          data-testid="workflow-run-status"
        >
          {c.note}
          {c.noteFix ? (
            <>
              {" "}
              <Button3
                size="sm"
                title={
                  c.noteFix === "finish" ? "Finish setup ›" : "Open setup ›"
                }
                onClick={() => {
                  c.clearNote();
                  onSetup();
                }}
              />
            </>
          ) : null}
        </div>
      ) : null}
      <ConfirmationModal
        isOpen={c.confirmStop}
        setIsOpen={c.setConfirmStop}
        title="Stop the team's work?"
        message={
          stopping > 0
            ? `This stops ${plural(stopping, "job", "jobs")} on ${dashboardName} where they are.`
            : "This stops the bots that are running now."
        }
        confirmLabel="Stop"
        cancelLabel="Keep going"
        variant="danger"
        onConfirm={c.stopAll}
        onCancel={() => c.setConfirmStop(false)}
      />
    </div>
  );
}
