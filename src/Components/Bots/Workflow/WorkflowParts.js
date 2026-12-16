import React, { useState } from "react";
import {
  ActionMenu,
  ListRow,
  Button2,
  Button3,
  ButtonIcon3,
  Caption,
  Card,
  FontAwesomeIcon,
  SectionLabel,
  SubHeading3,
  Switch,
  Tag,
  useDashTokens,
} from "@trops/dash-react";
import { loopText } from "./workflowModel";
import { usesHandoffsOf } from "../TeamJobSettings";
import { TeamBudgetDialog } from "../TeamBudgetDialog";
import { STOP_ROWS } from "../TeamSetupParts";
import { noteSetupChanged } from "../teamSetupStore";

// How it runs' words (the board, mark 57).
const HANDOFF_ROW = "Bots pass work in a standard format";

/**
 * The Workflow screen's small parts (DASH-307), composed from dash-react as
 * the approved Workflow story (dash-react Screens/Workflow, DASH-281) does:
 * steps are ListRows in a bordered block, + between them is an ActionMenu,
 * triggers are ListRows with a Switch, a service's triggers sit in an
 * outline Card. Plain divs only lay things out; colours are Aurora tokens.
 */

export const KINDS = {
  bot: {
    icon: "diamond",
    label: "A bot does work",
    bar: "var(--accent)",
    tile: "var(--accent-soft)",
    ink: "var(--accent-text)",
  },
  check: {
    icon: "check",
    label: "Check the work",
    bar: "var(--green)",
    tile: "var(--green-soft)",
    ink: "var(--green)",
  },
  stop: {
    icon: "pause",
    label: "Stop for my OK",
    bar: "var(--amber)",
    tile: "var(--amber-soft)",
    ink: "var(--amber)",
  },
};

const FAIL_INK = {
  back: undefined,
  ask: "var(--amber)",
  stop: "var(--red)",
};

/** The kind's icon on its tinted square (the board's `.ic`). */
export function KindIcon({ icon, tile, ink }) {
  return (
    <span
      aria-hidden="true"
      className="flex items-center justify-center shrink-0 rounded-lg"
      style={{ width: 30, height: 30, background: tile, color: ink }}
    >
      <FontAwesomeIcon icon={icon} className="h-3 w-3" />
    </span>
  );
}

/**
 * One block in the line (`.blk`): a bordered box that is one button (the
 * whole row is clicked, as on the board), laid out by a ListRow inside it.
 */
export function Block({
  bar = null,
  dashed = false,
  selected,
  testId,
  children,
}) {
  // The board's block (DASH-337): a bordered box; the row inside it (a
  // ListRow) is the button, with aria-current when it's picked.
  return (
    <div
      data-testid={testId}
      data-selected={selected ? "true" : undefined}
      className="block w-full shrink-0 overflow-hidden"
      style={{
        border: `1px ${dashed ? "dashed" : "solid"} ${selected ? "var(--accent)" : "var(--hairline-strong)"}`,
        borderLeft: bar ? `3px solid ${bar}` : undefined,
        borderRadius: 10,
        boxShadow: selected ? "0 0 0 4px var(--accent-soft)" : undefined,
      }}
    >
      {children}
    </div>
  );
}

/**
 * The gap between blocks: the stem and its + (an ActionMenu of the step
 * kinds `kinds` it can add there).
 */
export function Gap({ label, kinds = [], onAdd, plus = true }) {
  return (
    <div className="relative shrink-0" style={{ height: 44 }}>
      <div
        className="absolute"
        style={{
          left: 28,
          top: 0,
          bottom: 0,
          borderLeft: "2px solid var(--hairline-strong)",
        }}
      />
      {plus && kinds.length ? (
        <div className="absolute" style={{ left: 15, top: 8 }}>
          <ActionMenu
            variant="outline"
            label={label}
            icon="plus"
            align="left"
            items={kinds.map((k) => ({
              key: k,
              label: KINDS[k].label,
              onSelect: () => onAdd(k),
            }))}
          />
        </div>
      ) : null}
    </div>
  );
}

/** A step in the line: its number, kind, name and (a check) where a fail goes. */
export function StepRow({ step, n, selected = false, onPick }) {
  const m = KINDS[step.k];
  return (
    <Block bar={m.bar} selected={selected} testId="workflow-step">
      <ListRow
        className="rounded-none px-2 py-1"
        onClick={onPick}
        ariaLabel={`Step ${n}: ${step.name}`}
        ariaCurrent={!!selected}
        icon={
          <span className="flex items-center gap-3">
            <span className="flex shrink-0" style={{ width: 22, height: 22 }}>
              <Tag
                rounded="rounded-full"
                padding="p-0"
                className="w-full h-full justify-center"
              >
                {n}
              </Tag>
            </span>
            <KindIcon icon={m.icon} tile={m.tile} ink={m.ink} />
          </span>
        }
        title={<span className="text-xs font-semibold">{step.name}</span>}
        control={
          step.k === "check" ? (
            <Caption
              className="font-mono whitespace-nowrap pr-2"
              style={
                FAIL_INK[step.fail] ? { color: FAIL_INK[step.fail] } : undefined
              }
            >
              {loopText(step)}
            </Caption>
          ) : null
        }
      />
    </Block>
  );
}

/** The trigger row and the end row: dashed, selectable. */
export function EdgeRow({ icon, title, selected, onPick, testId }) {
  return (
    <Block dashed selected={selected} testId={testId}>
      <ListRow
        className="rounded-none px-2 py-1"
        onClick={onPick}
        ariaCurrent={!!selected}
        icon={
          <KindIcon
            icon={icon}
            tile="var(--hairline-strong)"
            ink="var(--text)"
          />
        }
        title={title}
      />
    </Block>
  );
}

/** A labelled field: the label above its control (`.field`). */
export function Field({ label, children }) {
  const t = useDashTokens();
  return (
    <div className="flex flex-col gap-1">
      <span className={`text-xs font-semibold ${t.text}`}>{label}</span>
      {children}
    </div>
  );
}

/** Heading of the detail panel: kind label, title, optional action. */
export function DetailHead({ kicker, title, action = null }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="flex flex-col flex-1 min-w-0">
        <SectionLabel variant="sans" weight="regular" className="pt-1">
          {kicker}
        </SectionLabel>
        <SubHeading3 as="h2" padding={false} title={title} />
      </div>
      {action}
    </div>
  );
}

/**
 * A trigger: its name (and what it's set to) with a Switch at the right,
 * details under it when on. The whole row is a label for the Switch, so a
 * click anywhere on it flips it, as on the board.
 */
export function TriggerRow({
  label,
  meta = null,
  on,
  onFlip,
  disabled = false,
  first = false,
  tight = false,
  children = null,
}) {
  const t = useDashTokens();
  return (
    <div
      className="min-w-0"
      style={{ borderTop: first ? undefined : "1px solid var(--hairline)" }}
    >
      <label
        className={`flex items-center gap-3 min-w-0 ${disabled ? "" : "cursor-pointer"}`}
        style={{ padding: tight ? "2px 0" : "10px 0" }}
      >
        <span className="flex-1 min-w-0 flex flex-col">
          <span className={t.text} style={{ fontSize: 13 }}>
            {label}
          </span>
          {meta ? <Caption>{meta}</Caption> : null}
        </span>
        <span className="shrink-0 flex">
          <Switch
            size="sm"
            checked={on}
            disabled={disabled}
            onChange={disabled ? () => {} : onFlip}
            ariaLabel={meta ? `${label} ${meta}` : label}
          />
        </span>
      </label>
      {on && children ? (
        <div className="flex flex-wrap items-center gap-2 min-w-0 pb-2.5">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The triggers in one bordered box, with an optional bold heading (the board's
 * `.svcbox`: 1px hairline, 10px corners, rows inset 14px, heading 8px from
 * the top). Plain layout around dash-react parts; it never grows past its
 * panel.
 */
export function ServiceCard({ name, label, children }) {
  const t = useDashTokens();
  return (
    <section
      aria-label={name || label}
      className="w-full min-w-0 box-border"
      style={{
        border: "1px solid var(--hairline-strong)",
        borderRadius: 10,
        padding: name ? "4px 14px 6px" : "2px 14px 4px",
      }}
    >
      {name && (
        <div
          className={`flex items-center gap-2 text-sm font-semibold ${t.text}`}
          style={{ padding: "8px 0 6px" }}
        >
          <span className="flex shrink-0" style={{ width: 22, height: 22 }}>
            <Tag
              rounded="rounded-md"
              padding="p-0"
              className="w-full h-full justify-center"
            >
              {name.slice(0, 1)}
            </Tag>
          </span>
          {name}
        </div>
      )}
      {children}
    </section>
  );
}

const namesOf = (list) =>
  (Array.isArray(list) ? list : [])
    .map((x) =>
      typeof x === "string" ? x : x && (x.name || x.label || x.id || null),
    )
    .filter(Boolean);

/** A bot step's summary rows: SOUL.md, Skills, Tools, Model. */
export function botSummary(bot) {
  const soul = String((bot && bot.instructions) || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  const skills = [
    ...namesOf(bot && bot.skills),
    ...namesOf(bot && bot.alwaysSkills),
  ];
  const tools = namesOf(bot && bot.mcpServers);
  return [
    ["SOUL.md", soul || "—"],
    ["Skills", skills.length ? skills.join(", ") : "None"],
    ["Tools", tools.length ? tools.join(", ") : "None"],
    ["Model", (bot && bot.model) || "Recommended"],
  ];
}

/**
 * A bot step's panel (the Workflow Bot Step story, DASH-336): "Step N",
 * its name and **Edit bot** (its window over the workflow), a summary, and
 * Move up / Move down / Remove step. The story's "Which bot" swap, Tries
 * and Max turns steppers and Repos list aren't here: nothing behind them
 * yet.
 */
export function BotStepPanel({
  bot,
  n,
  canUp,
  canDown,
  onEdit,
  onUp,
  onDown,
  onRemove,
}) {
  const t = useDashTokens();
  return (
    <>
      <DetailHead
        kicker={`Step ${n}`}
        title={bot.name || "Bot"}
        action={<Button2 title="Edit bot" size="sm" onClick={onEdit} />}
      />
      <Card variant="outline" padding="px-3 py-3">
        <div
          className="grid gap-x-3 gap-y-2 text-sm"
          style={{ gridTemplateColumns: "80px minmax(0,1fr)" }}
          data-testid="workflow-bot-summary"
        >
          {botSummary(bot).map(([k, v]) => (
            <React.Fragment key={k}>
              <span className={`text-xs ${t.muted}`}>{k}</span>
              <span className={`min-w-0 truncate ${t.text}`}>{v}</span>
            </React.Fragment>
          ))}
        </div>
      </Card>
      <div
        className="flex items-center gap-2 pt-3"
        style={{ borderTop: "1px solid var(--hairline)" }}
      >
        <ButtonIcon3
          icon="arrow-up"
          variant="outline"
          size="sm"
          ariaLabel="Move up"
          disabled={!canUp}
          onClick={onUp}
        />
        <ButtonIcon3
          icon="arrow-down"
          variant="outline"
          size="sm"
          ariaLabel="Move down"
          disabled={!canDown}
          onClick={onDown}
        />
        <div className="flex-1" />
        <Button3
          title="Remove step"
          size="sm"
          danger="text"
          onClick={onRemove}
        />
      </div>
    </>
  );
}

/**
 * The "Stop and ask me before" rows a team's package lets you choose
 * (TeamSetupParts.STOP_ROWS: approvePlans is Starting the work,
 * mergeWhenGreen is Merging), each { name, label, stopWhen, on, offered }.
 * A row the package doesn't declare is shown off and not offered.
 */
export function stopRows(teamSettings) {
  const declared =
    (teamSettings &&
      Array.isArray(teamSettings.declared) &&
      teamSettings.declared) ||
    [];
  const values = (teamSettings && teamSettings.values) || {};
  return STOP_ROWS.map((r) => {
    const s = declared.find((d) => d && d.name === r.name);
    if (!s || s.type !== "boolean") return { ...r, on: false, offered: false };
    const v = Object.prototype.hasOwnProperty.call(values, r.name)
      ? !!values[r.name]
      : !!s.default;
    return { ...r, on: v === r.stopWhen, offered: true };
  });
}

/**
 * How it runs (John's call 1 B; screen map mark 57): the Workflow's right
 * panel with nothing picked — "Bots pass work in a standard format" (the
 * team's standard handoff, saved right away), **Budget…** (the team
 * budget), then **Stop and ask me before** Starting the work and Merging
 * (from the Team setup sheet, DASH-337; saved right away as team values).
 * Queue jobs (One job at a time) is in What starts a job, not here.
 */
export function HowItRuns({ workspace, teamSettings, onChanged }) {
  const workspaceId = workspace ? workspace.id : null;
  const [error, setError] = useState(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [flipping, setFlipping] = useState(null);
  const api = () =>
    typeof window !== "undefined" && window.mainApi
      ? window.mainApi.bots
      : null;
  const setHandoffs = async (next) => {
    const b = api();
    if (!b || !b.setUsesHandoffs || workspaceId == null) return;
    setError(null);
    try {
      const r = await b.setUsesHandoffs(workspaceId, next);
      if (r && r.error) throw new Error(r.error);
    } catch (err) {
      setError((err && err.message) || "Couldn't change it. Try again.");
    }
    if (onChanged) onChanged();
  };
  const flipStop = async (row, on) => {
    const b = api();
    if (!b || !b.setTeamValues || workspaceId == null) return;
    setError(null);
    setFlipping(row.name);
    try {
      const r = await b.setTeamValues(workspaceId, {
        values: { [row.name]: on ? row.stopWhen : !row.stopWhen },
      });
      if (r && r.errors && r.errors.length) throw new Error(r.errors.join(" "));
      noteSetupChanged(workspaceId);
    } catch (err) {
      setError((err && err.message) || "Couldn't change it. Try again.");
    } finally {
      setFlipping(null);
    }
    if (onChanged) onChanged();
  };
  const stops = stopRows(teamSettings);
  const offered = stops.some((r) => r.offered);
  return (
    <>
      <DetailHead kicker="The whole workflow" title="How it runs" />
      <Card variant="outline" padding="px-4 pt-1 pb-2">
        <TriggerRow
          first
          label={HANDOFF_ROW}
          on={usesHandoffsOf(teamSettings)}
          onFlip={setHandoffs}
        />
      </Card>
      <Field label="Stop and ask me before">
        <Card variant="outline" padding="px-4 pt-1 pb-2">
          {stops.map((r, i) => (
            <TriggerRow
              key={r.name}
              first={i === 0}
              label={r.label}
              on={r.on}
              disabled={!r.offered || flipping === r.name}
              onFlip={(on) => flipStop(r, on)}
            />
          ))}
        </Card>
        {offered ? null : (
          <Caption>
            This team&apos;s package doesn&apos;t offer these stops.
          </Caption>
        )}
      </Field>
      {error ? <Caption>{error}</Caption> : null}
      <div>
        <Button2
          title="Budget…"
          size="sm"
          onClick={() => setBudgetOpen(true)}
        />
      </div>
      <TeamBudgetDialog
        open={budgetOpen}
        workspace={workspace}
        onClose={() => setBudgetOpen(false)}
      />
    </>
  );
}
