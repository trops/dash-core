import React from "react";
import { Gap, StepRow } from "./WorkflowParts";
import { checksOf } from "./workflowModel";
import { isJobStep } from "../teamUtils";

// Before the first bot there's no work to check yet, nor after a helper's
// step, which does the same every time: only a bot.
const kindsAt = (before) =>
  before && !isJobStep(before) ? ["bot", "check", "stop"] : ["bot"];

/**
 * WorkflowLine — the Workflow's line between its start and its end
 * (bot-teams TEAM-018 AC18): its bots, numbered, with a + over each (A bot
 * does work / Check the work / Stop for my OK) and one after the last. A
 * bot's checks and stops are in its step panel, so a check or a stop added
 * with a + goes to the end of the list of the bot above it.
 *
 * @param {object[]} line   the bots, in order (workflowModel.lineBots)
 * @param {object[]} steps  workflowModel.lineSteps (each bot's checks)
 * @param {string} picked   the bot whose panel shows
 * @param {number|null} newAt   where a bot being added goes, or null
 * @param {boolean} newPicked
 * @param {(botId) => void} onPick
 * @param {() => void} onPickNew
 * @param {(at, kind) => void} onAdd  the + over the bot at `at`
 * @param {(bot, i) => ReactNode} [flowOf]  what happens in a bot's step (AC28)
 */
export function WorkflowLine({
  line = [],
  steps = [],
  picked = null,
  newAt = null,
  newPicked = false,
  onPick,
  onPickNew,
  onAdd,
  flowOf = () => null,
}) {
  const adding = newAt !== null;
  const gap = (at, label) => (
    <Gap
      label={label}
      kinds={kindsAt(line[at - 1])}
      onAdd={(k) => onAdd(at, k)}
    />
  );
  // The + over the new step adds before it (the board, DASH-337): what it
  // adds lands above, and the new step stays before the bot it was put
  // before.
  const newRow = adding ? (
    <>
      {gap(newAt, `Add a step before step ${newAt + 1}`)}
      <StepRow
        name="New step"
        n={newAt + 1}
        selected={newPicked}
        onPick={onPickNew}
      />
    </>
  ) : null;
  return (
    <>
      {line.map((b, i) => {
        const n = i + 1 + (adding && newAt <= i ? 1 : 0);
        return (
          <React.Fragment key={b.id}>
            {newAt === i ? newRow : null}
            {gap(i, `Add a step before step ${n}`)}
            <StepRow
              name={b.name || "Bot"}
              n={n}
              bot={b}
              checks={checksOf(steps, b.id)}
              selected={picked === b.id}
              onPick={() => onPick(b.id)}
              flow={flowOf(b, i)}
            />
          </React.Fragment>
        );
      })}
      {adding && newAt >= line.length ? newRow : null}
      {gap(
        line.length,
        line.length ? "Add a step at the end" : "Add the first step",
      )}
    </>
  );
}

export default WorkflowLine;
