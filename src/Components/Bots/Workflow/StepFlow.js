import React from "react";
import {
  Caption,
  FontAwesomeIcon,
  ListRow,
  SectionLabel,
} from "@trops/dash-react";
import {
  forAsking,
  useMessageSettings,
  wayNames,
} from "../../Messages/messageWays";
import { KINDS } from "./WorkflowParts";
import { OUTCOME, actionRows } from "./stepActions";
import { checksOf, plural } from "./workflowModel";
import { failSays, passSays, triesOf } from "./stepFlowModel";

const Icon = ({ icon, ink }) => (
  <FontAwesomeIcon icon={icon} className="h-3 w-3" style={{ color: ink }} />
);

/** One line of the flow: a button; the picked one is filled grey. */
function Line({ icon, ink, title, says, on = false, onClick, testId }) {
  return (
    <div
      style={{
        borderRadius: 7,
        background: on ? "var(--hairline-strong)" : undefined,
      }}
    >
      <ListRow
        size="sm"
        ariaCurrent={on}
        testId={testId}
        icon={<Icon icon={icon} ink={ink} />}
        title={<span className="text-xs font-medium">{title}</span>}
        control={
          says ? (
            <Caption className="whitespace-nowrap pr-2">{says}</Caption>
          ) : null
        }
        onClick={onClick}
      />
    </div>
  );
}

/** What follows from the line above it, further in. */
function Under({ icon = null, label = null, ink, says, onClick }) {
  return (
    <div className="pl-6">
      <ListRow
        size="sm"
        icon={icon ? <Icon icon={icon} ink="var(--text-3)" /> : null}
        title={
          <span className="text-xs font-normal">
            {label ? (
              <>
                <span style={{ color: ink }}>{label}</span>{" "}
                <span aria-hidden="true">→</span>{" "}
              </>
            ) : null}
            <span style={{ color: "var(--text-2)" }}>{says}</span>
          </span>
        }
        onClick={onClick}
      />
    </div>
  );
}

/**
 * A step, opened on the line (bot-teams TEAM-018 AC28): what happens in it,
 * top to bottom, and where each outcome goes. It only shows: a line opens
 * its settings in the details panel.
 *
 * @param {object} bot
 * @param {object[]} steps       workflowModel.lineSteps
 * @param {object} workspace     the dashboard (what shows in its widgets)
 * @param {string|null} nextBot  the name of the bot after it
 * @param {string|null} at       what the panel shows: "work" | "pass" |
 *   "fail" | "check:<index>"
 * @param {(at: string) => void} onOpen
 */
export function StepFlow({
  bot,
  steps,
  workspace,
  nextBot = null,
  at = null,
  onOpen,
}) {
  const settings = useMessageSettings();
  const asks = forAsking(settings);
  const own = checksOf(steps, bot.id);
  const saved = (bot.checks && bot.checks.steps) || [];
  const after = (side) =>
    actionRows(bot, side, workspace).map((a) => (
      <Under
        key={a.key}
        icon={a.icon}
        says={a.says(settings)}
        onClick={() => onOpen(side)}
      />
    ));
  return (
    <div
      className="flex flex-col px-3 pb-3 pt-1"
      style={{ borderTop: "1px solid var(--hairline)" }}
      data-testid="workflow-step-flow"
      role="group"
      aria-label={`What ${bot.name || "this step"} does`}
    >
      <div
        className="flex flex-col ml-4 pl-2"
        style={{ borderLeft: "2px solid var(--hairline-strong)" }}
      >
        <Line
          icon={KINDS.bot.icon}
          ink={KINDS.bot.ink}
          title="Does the work"
          says={
            own.length ? `up to ${plural(triesOf(bot), "try", "tries")}` : null
          }
          on={at === "work"}
          onClick={() => onOpen("work")}
        />
        {own.map((s) => {
          const key = `check:${s.index}`;
          const step = saved[s.index] || {};
          return (
            <React.Fragment key={step.id || key}>
              <Line
                icon={KINDS[s.k].icon}
                ink={KINDS[s.k].ink}
                title={`${s.name}${step.held ? " (off)" : ""}`}
                says={
                  s.k === "stop"
                    ? `waits for my OK (${wayNames(step.askIn || null, asks)})`
                    : null
                }
                on={at === key}
                onClick={() => onOpen(key)}
              />
              {s.k === "check" ? (
                <Under
                  label="If it fails"
                  ink="var(--red)"
                  says={failSays(s, step, asks)}
                  onClick={() => onOpen(key)}
                />
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
      <SectionLabel variant="sans" weight="regular" className="pt-2 pb-1 pl-4">
        Then
      </SectionLabel>
      <Line
        icon="check"
        ink="var(--green)"
        title={OUTCOME.pass}
        says={passSays(nextBot)}
        on={at === "pass"}
        onClick={() => onOpen("pass")}
      />
      {after("pass")}
      <Line
        icon="xmark"
        ink="var(--red)"
        title={OUTCOME.fail}
        says="Stops the job"
        on={at === "fail"}
        onClick={() => onOpen("fail")}
      />
      {after("fail")}
    </div>
  );
}

export default StepFlow;
