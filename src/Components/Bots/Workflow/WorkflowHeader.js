import React from "react";
import {
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  Caption,
  ConfirmationModal,
  FontAwesomeIcon,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { JobCounts } from "../TeamStrip";
import { setupLabel } from "./setupPanelView";

/**
 * The Workflow screen's header (the screen map's Workflow story,
 * DASH-336): "← <the dashboard>", the workflow's name and its state (No
 * steps yet / On / Paused, a label), then the team's run controls — Run
 * now, Pause / Resume, Stop — then Setup and Jobs with its counts. A
 * dashboard has one workflow, so there's no switcher. With no steps, Run
 * now, Pause, Stop and Setup are off, saying "Add a step first".
 *
 * DASH-337 (screen map marks 58, 62, 81; the owner's call, 2026-12-15):
 * Setup is always there and says how the setup stands — "Setup · Ready"
 * (success) or "Setup · N to fix" (warning), checked on its own — and
 * opens the Setup panel (`onSetup`). There's no Test: the Workflow runs no
 * test job. A paused team shows **Resume** (it replaces the setup sheet's
 * Go live), disabled with "Fix setup first" while something a step's bot
 * needs fails (`setupFails`). Whether it was tested never counts.
 *
 * @param {object} controls  useTeamRunControls
 * @param {{ running, needYou }} [jobCounts]  the dashboard's Jobs counts
 * @param {() => void} onSetup  opens the Setup panel
 * @param {{ checking, checked, count }} [setup]  the setup's state
 * @param {boolean} [setupFails]
 * @param {number} [offCount]  its bots that are off, while the team isn't
 *   paused: "3 bots off" in place of "On"
 * @param {() => void} [onDryRun]  opens the Dry run window (DASH-349):
 *   next to Setup, always there; off with "Add a step first" while the
 *   line is empty. A failing setup doesn't turn it off (a dry run may
 *   leave the failing steps out).
 */
const FIX_SETUP = "Fix setup first";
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
  setup = null,
  setupFails = false,
  offCount = 0,
  onOpenJobs = null,
  onDryRun = null,
}) {
  const c = controls;
  const count = (setup && setup.count) || 0;
  const paused = c.paused;
  const runWhy = empty ? NO_STEPS : c.onlyText || undefined;
  const stopping = c.jobsRunning || 0;
  return (
    <div
      ref={c.rootRef}
      className="flex flex-col justify-center shrink-0 px-6 py-3"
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
              state={
                empty ? "neutral" : paused || offCount ? "warning" : "success"
              }
              label={
                empty
                  ? "No steps yet"
                  : paused
                    ? "Paused"
                    : offCount
                      ? `${plural(offCount, "bot", "bots")} off`
                      : "On"
              }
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
          {paused ? (
            <span className="inline-flex items-center gap-2">
              <Button2
                onClick={c.togglePause}
                disabled={empty || setupFails}
                tooltip={
                  empty
                    ? NO_STEPS
                    : setupFails
                      ? FIX_SETUP
                      : "Resume the team, its lead too"
                }
              >
                <Label icon="play">Resume</Label>
              </Button2>
              {setupFails && !empty ? <Caption>{FIX_SETUP}</Caption> : null}
            </span>
          ) : (
            <ButtonIcon3
              icon="pause"
              variant="outline"
              disabled={empty}
              ariaLabel="Pause the workflow"
              tooltip={empty ? NO_STEPS : "Pause the team, its lead too"}
              onClick={c.togglePause}
            />
          )}
          <Button2
            onClick={() => c.setConfirmStop(true)}
            disabled={empty || !c.busy}
            tooltip={empty ? NO_STEPS : undefined}
          >
            <Label icon="stop">Stop</Label>
          </Button2>
          <Button2
            onClick={onSetup}
            disabled={empty}
            tooltip={empty ? NO_STEPS : "What each step's bot needs"}
          >
            {empty ? (
              "Setup"
            ) : (
              <span
                className="inline-flex items-center gap-1.5"
                data-testid="workflow-setup"
              >
                <span
                  aria-hidden="true"
                  data-testid="workflow-setup-state"
                  data-state={
                    count ? "warning" : setup && setup.checked ? "success" : ""
                  }
                  style={{
                    color: count
                      ? "var(--st-wait)"
                      : setup && setup.checked
                        ? "var(--st-done)"
                        : undefined,
                  }}
                >
                  <FontAwesomeIcon
                    icon={
                      count
                        ? "triangle-exclamation"
                        : setup && setup.checked
                          ? "check"
                          : "circle-notch"
                    }
                    className="h-3 w-3"
                  />
                </span>
                {setupLabel({
                  checking: !!(setup && setup.checking),
                  checked: !!(setup && setup.checked),
                  count,
                })}
              </span>
            )}
          </Button2>
          <Button2
            onClick={onDryRun || undefined}
            disabled={empty}
            tooltip={
              empty ? NO_STEPS : "Run the steps you pick, nothing leaves Dash"
            }
          >
            <span
              className="inline-flex items-center gap-1.5"
              data-testid="workflow-dry-run"
            >
              <FontAwesomeIcon icon="flask" className="h-3 w-3" />
              Dry run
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
