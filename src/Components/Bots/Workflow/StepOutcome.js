import React from "react";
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
import { passSays } from "./stepFlowModel";

/**
 * A step's **On success** / **On failure** (bot-teams TEAM-018 AC30).
 *
 * @param {"pass"|"fail"} side
 * @param {object} bot
 * @param {object} workspace
 * @param {string|null} nextBot
 * @param {boolean} on  its line was picked in the open step
 * @param {(patch) => void} onChange  saves some of the bot
 * @param {(botId, side) => Promise} [onAddWidget]  puts a widget that shows
 *   it on the dashboard
 */
export function StepOutcome({
  side,
  bot,
  workspace,
  nextBot = null,
  on = false,
  onChange,
  onAddWidget = null,
  says = null,
  control = null,
}) {
  const pass = side === "pass";
  return (
    <OutcomeCard
      at={side}
      on={on}
      testId={`workflow-${side}`}
      title={OUTCOME[side]}
      says={
        says ||
        (pass
          ? passSays(nextBot)
          : "The job stops. A step fails when it runs out of tries, or a check stops it.")
      }
      control={control}
      kinds={ACTIONS}
      rows={actionRows(bot, side, workspace)}
      onSet={(kind, action) =>
        onChange({ after: withAction(bot, side, kind, action) })
      }
      others={widgetsFor(workspace, bot, side).others}
      onWire={(to, was) => wireWidget({ workspace, bot, side, to, was })}
      adds={
        onAddWidget
          ? [
              {
                ...(pass ? ADD_RESULTS : ADD_ACTIVITY),
                add: () => onAddWidget(bot.id, side),
              },
            ]
          : []
      }
    />
  );
}

export default StepOutcome;
