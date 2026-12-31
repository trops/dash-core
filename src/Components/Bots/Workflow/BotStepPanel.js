import React, { useEffect, useState } from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Caption,
  Card,
  FontAwesomeIcon,
  InputText,
  ListRow,
  NumberStepper,
  SubHeading3,
  useDashTokens,
} from "@trops/dash-react";
import { checkCost } from "../checkCost";
import { useCheckStats } from "../useCheckStats";
import { MAX_CHECKS } from "../checksView";
import { turnsState } from "../SettingsPages/ModelPage";
import { checksOf, loopText } from "./workflowModel";
import {
  DetailHead,
  FAIL_INK,
  Field,
  KINDS,
  Section,
  StepFooter,
  stepSummary,
} from "./WorkflowParts";
import { StepOutcome } from "./StepOutcome";
import { HelperStepPanel } from "./HelperStepPanel";
import { StepSays } from "./StepSays";
import { helperOf } from "../helperJobs";
import { useProfileName } from "../../Settings/aiProviders/useProfileName";
import { WaysPicker } from "../../Messages/WaysPicker";

/**
 * A bot step's panel (bot-teams TEAM-018 AC18; screen map mark 99): "Step
 * N", its name and **Edit bot**, a summary, its limits, its **Checks** (its
 * checks and stops in the order they run), and ↑ ↓ / Remove step.
 */

// The most a bot may have (its checks window's own limit).
const FULL = `${MAX_CHECKS} checks and stops is the most a bot can have`;

/** Steps per run from Settings › AI models › Run limits (bots). */
function useDefaultTurns() {
  const [steps, setSteps] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      const b = window.mainApi && window.mainApi.bots;
      if (!b || !b.getSettings) return;
      Promise.resolve(b.getSettings())
        .then((s) => {
          const limits = s && s.aiResolved && s.aiResolved.limits;
          if (alive) setSteps((limits && limits.steps) || null);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener("dash:settings-closed", load);
    return () => {
      alive = false;
      window.removeEventListener("dash:settings-closed", load);
    };
  }, []);
  return steps;
}

/** One limit to a line: its name at the left, − n + at the right. */
function LimitRow({ label, first = false, children }) {
  const t = useDashTokens();
  return (
    <div
      className="flex items-center gap-3 px-3 py-2"
      style={first ? undefined : { borderTop: "1px solid var(--hairline)" }}
    >
      <span className={`flex-1 text-sm ${t.text}`}>{label}</span>
      {children}
    </div>
  );
}

/**
 * Its limits, each a setting the bot already has: Number of tries (its
 * checks' tries: nothing to try again without a check) and Max turns per
 * try (Edit bot › Model's own; the Dash default until it has one).
 */
function BotLimits({ bot, on, onEdit }) {
  const defaultTurns = useDefaultTurns();
  const checks = bot.checks || null;
  const hasChecks = !!(checks && (checks.steps || []).length);
  const own = bot.runLimits || {};
  const turns = turnsState(own.steps, defaultTurns);
  const byDefault = turnsState(undefined, defaultTurns).value;
  return (
    <Section at="work" on={on} label="Limits" testId="workflow-bot-limits">
      <Card variant="outline" padding="p-0">
        <LimitRow first label="Number of tries">
          <NumberStepper
            ariaLabel="Number of tries"
            unit="tries"
            value={(checks && checks.maxTries) || 3}
            min={1}
            max={10}
            disabled={!hasChecks}
            onChange={(maxTries) => onEdit({ checks: { ...checks, maxTries } })}
          />
        </LimitRow>
        <LimitRow label="Max turns per try">
          {turns.isDefault ? (
            <Caption>Dash default</Caption>
          ) : (
            <Button3
              size="sm"
              title={`Use Dash default (${byDefault})`}
              onClick={() => {
                const { steps: _own, ...rest } = own;
                onEdit({ runLimits: rest });
              }}
            />
          )}
          <NumberStepper
            ariaLabel="Max turns per try"
            unit="turns"
            value={turns.value}
            min={1}
            max={200}
            step={5}
            onChange={(steps) => onEdit({ runLimits: { ...own, steps } })}
          />
        </LimitRow>
      </Card>
    </Section>
  );
}

const plus = (words) => (
  <span className="flex items-center gap-1.5">
    <FontAwesomeIcon icon="plus" />
    {words}
  </span>
);

/**
 * **Checks**: its checks and stops, top to bottom as they run, each with its
 * rough cost and time and where a failed one goes. Dragged by ⋮⋮ or moved
 * with ↑ ↓; a click opens its settings in this panel.
 */
function BotChecks({ bot, steps, added, onPick, onMove, onRemove, onAdd }) {
  const stats = useCheckStats(bot);
  const [from, setFrom] = useState(null);
  const own = checksOf(steps, bot.id);
  const saved = (bot.checks && bot.checks.steps) || [];
  const name = bot.name || "Bot";
  const full = own.length >= MAX_CHECKS;
  return (
    <div role="group" aria-label="Checks" className="flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between gap-3 min-h-8">
        <SubHeading3 as="h3" padding={false} title="Checks" />
        <div className="flex items-center gap-2">
          <Button3
            size="sm"
            disabled={full}
            tooltip={full ? FULL : undefined}
            onClick={() => onAdd("stop")}
          >
            {plus("Add a stop for my OK")}
          </Button3>
          <Button2
            size="sm"
            disabled={full}
            tooltip={full ? FULL : undefined}
            onClick={() => onAdd("check")}
          >
            {plus("Add a check")}
          </Button2>
        </div>
      </div>
      <Card variant="outline" padding="p-0" className="overflow-hidden">
        {own.length ? (
          <div role="list" aria-label={`${name}'s checks`}>
            {own.map((s, at) => {
              const step = saved[s.index] || {};
              return (
                <div
                  key={step.id || s.index}
                  role="listitem"
                  data-testid="workflow-bot-check"
                  draggable
                  onDragStart={() => setFrom(s.index)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (from !== null && from !== s.index)
                      onMove(from, s.index);
                    setFrom(null);
                  }}
                  onDragEnd={() => setFrom(null)}
                  style={{
                    opacity: from === s.index ? 0.5 : 1,
                    borderTop: at ? "1px solid var(--hairline)" : undefined,
                  }}
                >
                  <ListRow
                    size="sm"
                    className="rounded-none pr-2"
                    leading={
                      <span
                        title="Drag to reorder"
                        aria-hidden="true"
                        style={{ cursor: "grab" }}
                      >
                        <Caption>⋮⋮</Caption>
                      </span>
                    }
                    selected={!!added && added.index === s.index}
                    onClick={() => onPick(s.index)}
                    icon={
                      <FontAwesomeIcon
                        icon={KINDS[s.k].icon}
                        className="h-3 w-3"
                        style={{ color: KINDS[s.k].ink }}
                      />
                    }
                    title={
                      <span className="text-xs font-semibold">
                        {/* Came with a package: off until turned on. */}
                        {`${s.name}${step.held ? " (off)" : ""}`}
                      </span>
                    }
                    meta={checkCost(step, stats[step.id])}
                    control={
                      <div className="flex items-center gap-1">
                        {s.k === "check" ? (
                          <Caption
                            className="font-mono whitespace-nowrap pr-2"
                            style={
                              FAIL_INK[s.fail]
                                ? { color: FAIL_INK[s.fail] }
                                : undefined
                            }
                          >
                            {loopText(s)}
                          </Caption>
                        ) : null}
                        <ButtonIcon3
                          icon="arrow-up"
                          size="sm"
                          ariaLabel={`Move ${s.name} up`}
                          disabled={at === 0}
                          onClick={() => onMove(s.index, s.index - 1)}
                        />
                        <ButtonIcon3
                          icon="arrow-down"
                          size="sm"
                          ariaLabel={`Move ${s.name} down`}
                          disabled={at === own.length - 1}
                          onClick={() => onMove(s.index, s.index + 1)}
                        />
                        <ButtonIcon3
                          icon="trash"
                          size="sm"
                          ariaLabel={`Remove ${s.name}`}
                          onClick={() => onRemove(s.index)}
                        />
                      </div>
                    }
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-3 py-2">
            <Caption block>
              No checks yet: {name}&apos;s work goes straight on.
            </Caption>
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * @param {object} bot
 * @param {object[]} [bots]  the team's bots (a helper's step reads its helper)
 * @param {object} [team]    the team's settings (what its bots may do)
 * @param {number} n         its number on the line (only bots are numbered)
 * @param {number} of        how many bots the line has
 * @param {object} workspace the dashboard (its widgets show results)
 * @param {string} [nextBot] the name of the bot after it
 * @param {string} [prevBot] the name of the bot before it
 * @param {string} [at]      the part its picked line shows (AC28)
 * @param {(d: -1|1) => void} onGo  ‹ ›: the step before or after (AC29)
 * @param {(botId) => Promise} [onAddWidget]  a Bot results widget for it
 * @param {() => Promise} [onAddActivity]  the team's Bot activity widget
 * @param {object[]} steps   workflowModel.lineSteps
 * @param {() => void} onEdit        Edit bot
 * @param {(patch) => void} onChange saves some of the bot's settings
 * @param {(index) => void} onPickCheck
 * @param {(from, to) => void} onMoveCheck
 * @param {(index) => void} onRemoveCheck
 * @param {(kind: "check"|"stop") => void} onAddCheck
 * @param {{ index }} [added]  the stop just added
 */
export function BotStepPanel({
  bot,
  bots = [],
  team = null,
  n,
  of = n,
  workspace = null,
  nextBot = null,
  prevBot = null,
  at = null,
  onGo,
  onAddWidget = null,
  onAddActivity = null,
  steps = [],
  canUp,
  canDown,
  onEdit,
  onChange,
  onPickCheck,
  onMoveCheck,
  onRemoveCheck,
  onAddCheck,
  added = null,
  onUp,
  onDown,
  onRemove,
}) {
  const t = useDashTokens();
  const helper = helperOf(bot, bots);
  const profile = useProfileName(bot);
  return (
    <>
      <DetailHead
        kicker={`Step ${n} of ${of}`}
        title={bot.name || "Bot"}
        action={
          <div className="flex items-center gap-1.5">
            <ButtonIcon3
              icon="chevron-left"
              variant="outline"
              size="sm"
              ariaLabel="Previous step"
              tooltip={
                prevBot ? `Previous step: ${prevBot}` : "This is the first step"
              }
              disabled={!prevBot}
              onClick={() => onGo(-1)}
            />
            <ButtonIcon3
              icon="chevron-right"
              variant="outline"
              size="sm"
              ariaLabel="Next step"
              tooltip={
                nextBot ? `Next step: ${nextBot}` : "This is the last step"
              }
              disabled={!nextBot}
              onClick={() => onGo(1)}
            />
            <Button2 title="Edit bot" size="sm" onClick={onEdit} />
          </div>
        }
      />
      <StepSays bot={bot} onChange={onChange} />
      {helper ? (
        <HelperStepPanel
          bot={bot}
          helper={helper}
          onChange={onChange}
          outcome={{
            bot,
            workspace,
            nextBot,
            onChange,
            onAddWidget: null,
          }}
        />
      ) : (
        <>
          <Card variant="outline" padding="px-3 py-3">
            <div
              className="grid gap-x-3 gap-y-2 text-sm"
              style={{ gridTemplateColumns: "80px minmax(0,1fr)" }}
              data-testid="workflow-bot-summary"
            >
              {stepSummary(bot, team, profile).map(([k, v]) => (
                <React.Fragment key={k}>
                  <span className={`text-xs ${t.muted}`}>{k}</span>
                  <div
                    className={`min-w-0 break-words ${t.text}`}
                    // SOUL.md's first two lines, so the checks stay in view;
                    // Edit bot has all of it.
                    style={
                      k === "SOUL.md"
                        ? {
                            display: "-webkit-box",
                            WebkitBoxOrient: "vertical",
                            WebkitLineClamp: 2,
                            overflow: "hidden",
                          }
                        : undefined
                    }
                  >
                    {v.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </Card>
          <BotLimits bot={bot} on={at === "work"} onEdit={onChange} />
          <BotChecks
            bot={bot}
            steps={steps}
            added={added}
            onPick={onPickCheck}
            onMove={onMoveCheck}
            onRemove={onRemoveCheck}
            onAdd={onAddCheck}
          />
          {["pass", "fail"].map((side) => (
            <StepOutcome
              key={`${bot.id}-${side}`}
              side={side}
              bot={bot}
              workspace={workspace}
              nextBot={nextBot}
              on={at === side}
              onChange={onChange}
              onAddWidget={side === "pass" ? onAddWidget : onAddActivity}
            />
          ))}
        </>
      )}
      <StepFooter
        canUp={canUp}
        canDown={canDown}
        onUp={onUp}
        onDown={onDown}
        onRemove={onRemove}
      />
    </>
  );
}

/** The way back from a check or a stop to its bot's panel. */
export function BackToBot({ name, onBack }) {
  return (
    <div>
      <Button3 size="sm" ariaLabel={`Back to ${name}`} onClick={onBack}>
        <span className="flex items-center gap-1.5">
          <FontAwesomeIcon icon="arrow-left" />
          {name}
        </span>
      </Button3>
    </div>
  );
}

/**
 * A stop's panel: "<bot> · stop for my OK" and its name, which the job's
 * approval card shows, and where it asks you (AC31); ↑ ↓ among its bot's checks, and Remove stop.
 */
export function StopStepPanel({
  place,
  name,
  onName,
  askIn = null,
  onAskIn,
  dashOnly = false,
  onDashOnly,
  ...footer
}) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const save = () => {
    const v = text.trim();
    if (!v) setText(name);
    else if (v !== name) onName(v);
  };
  return (
    <>
      <DetailHead kicker={place} title={name} />
      <div data-testid="workflow-stop-step">
        <Field label="Name">
          <InputText
            ariaLabel="Name"
            value={text}
            onChange={setText}
            onBlur={save}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
        </Field>
      </div>
      <WaysPicker
        asking
        label="Ask me in"
        value={askIn}
        onChange={onAskIn}
        dashOnly={dashOnly}
        onDashOnly={onDashOnly}
      />
      <StepFooter {...footer} what="stop" />
    </>
  );
}
