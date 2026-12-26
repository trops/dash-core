import React from "react";
import { Button2, Button3, Caption, StatusBadge } from "@trops/dash-react";
import { checksOn } from "../../../utils/dashboardBrief";
import { endsSay, useMessageSettings } from "../../Messages/messageWays";
import { OutcomeCard } from "./OutcomeCard";
import {
  ACTIONS,
  ADD_ACTIVITY,
  ADD_RESULTS,
  OUTCOME,
  actionRows,
  widgetsFor,
  wireWidget,
  withAction,
} from "./stepActions";
import { DetailHead, Field } from "./WorkflowParts";
import { hasActivity } from "./WorkflowStartsWhen";

const MESSAGE = { message: ACTIONS.message };
const WIDGET = {
  widget: { ...ACTIONS.widget, label: "Show the result in a widget" },
};
const SAYS = {
  pass: "Every step passed.",
  fail: "A step failed and the job stopped.",
};

/** The last bot with the workflow's own actions in place of its own. */
const endOf = (lastBot, actions) => ({ ...(lastBot || {}), after: actions });

/** What one end does. The result is the last bot's, so only a pass has one. */
const rowsOf = (workspace, lastBot, actions, side) =>
  actionRows(
    endOf(lastBot, actions),
    side,
    side === "pass" && lastBot ? workspace : null,
  );

/** What the line's last row says under **Workflow complete**. */
export function endSays(workspace, lastBot, actions) {
  const pass = rowsOf(workspace, lastBot, actions, "pass");
  const fail = rowsOf(workspace, lastBot, actions, "fail");
  const messages = (rows) => rows.some((r) => r.do === "message");
  const when =
    messages(pass) && messages(fail)
      ? "Messages me"
      : messages(pass)
        ? "Messages me on success"
        : messages(fail)
          ? "Messages me on failure"
          : null;
  return (
    [
      when,
      ...pass
        .filter((r) => r.do === "widget")
        .map((r) => `Shows in ${r.widget.widget.label}`),
    ]
      .filter(Boolean)
      .join(" · ") || "No actions"
  );
}

/**
 * **Workflow complete** (bot-teams TEAM-018 AC33): what happens when a job
 * of this workflow succeeds or fails. Nothing until it's added. **Show the
 * result in a widget** wires the last bot's result, the same listener as
 * Dashboard settings › Wiring. Then the dashboard brief's done checks with
 * "Change in the brief" (DASH-316).
 *
 * @param {{ pass, fail }|null} actions  the team's `endActions`
 * @param {(actions) => void} onChange
 */
export function WorkflowComplete({
  workspace,
  lastBot = null,
  actions = null,
  onChange,
  onOpenNotifications = null,
  onAddActivity = null,
  onAddResults = null,
  onOpenBrief = null,
}) {
  const settings = useMessageSettings();
  const doneChecks = checksOn(workspace && workspace.brief);
  const end = endOf(lastBot, actions);
  // A message of the workflow's own is sent instead of the settings' one.
  const own = (side) =>
    rowsOf(workspace, lastBot, actions, side).some((r) => r.do === "message");
  const theirs = {
    ...settings,
    when: {
      ...settings.when,
      finished: settings.when.finished && !own("pass"),
      failed: settings.when.failed && !own("fail"),
    },
  };
  const card = (side) => {
    const widgets = side === "pass" && !!lastBot;
    return (
      <OutcomeCard
        key={side}
        at={`end-${side}`}
        testId={`workflow-end-${side}`}
        title={OUTCOME[side]}
        says={SAYS[side]}
        empty="No actions"
        kinds={widgets ? { ...MESSAGE, ...WIDGET } : MESSAGE}
        rows={rowsOf(workspace, lastBot, actions, side)}
        onSet={(kind, action) => onChange(withAction(end, side, kind, action))}
        others={widgets ? widgetsFor(workspace, lastBot, "pass").others : []}
        onWire={(to, was) =>
          wireWidget({ workspace, bot: lastBot, side: "pass", to, was })
        }
        adds={
          widgets
            ? [
                ...(onAddResults
                  ? [{ ...ADD_RESULTS, add: onAddResults }]
                  : []),
                ...(onAddActivity && !hasActivity(workspace)
                  ? [
                      {
                        ...ADD_ACTIVITY,
                        note: "Added to this dashboard. It shows all this team's work.",
                        add: onAddActivity,
                      },
                    ]
                  : []),
              ]
            : []
        }
      />
    );
  };
  return (
    <>
      <DetailHead kicker="After the last step" title="Workflow complete" />
      {card("pass")}
      {card("fail")}
      <div>
        <Caption>Every job also shows in the lead&apos;s panel.</Caption>
        {theirs.when.finished ||
        theirs.when.failed ||
        !(own("pass") || own("fail")) ? (
          <div className="flex items-center gap-2">
            <Caption>{endsSay(theirs)}</Caption>
            {onOpenNotifications ? (
              <Button3 title="Change" size="sm" onClick={onOpenNotifications} />
            ) : null}
          </div>
        ) : null}
      </div>
      {onOpenBrief ? (
        <Field label="Done when these pass">
          <Caption>
            Set in the dashboard brief. Every bot reads them with the brief.
          </Caption>
          {doneChecks.length ? (
            <div className="flex flex-wrap gap-2" data-testid="workflow-done">
              {doneChecks.map((c) => (
                <StatusBadge
                  dot={false}
                  key={c.id}
                  state="success"
                  label={c.label}
                />
              ))}
            </div>
          ) : null}
          <div>
            <Button2
              title="Change in the brief"
              size="sm"
              onClick={onOpenBrief}
            />
          </div>
        </Field>
      ) : null}
    </>
  );
}

export default WorkflowComplete;
