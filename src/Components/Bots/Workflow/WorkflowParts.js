import React from "react";
import {
  ActionMenu,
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
  onClick,
  testId,
  children,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "true" : undefined}
      data-testid={testId}
      className="block w-full shrink-0 text-left overflow-hidden"
      style={{
        border: `1px ${dashed ? "dashed" : "solid"} ${selected ? "var(--accent)" : "var(--hairline-strong)"}`,
        borderLeft: bar ? `3px solid ${bar}` : undefined,
        borderRadius: 10,
        boxShadow: selected ? "0 0 0 3px var(--accent-soft)" : undefined,
      }}
    >
      {children}
    </button>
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
    <Block
      bar={m.bar}
      selected={selected}
      onClick={onPick}
      testId="workflow-step"
    >
      <span className="flex items-center gap-3 px-3.5 py-2.5">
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
        <span className="flex-1 min-w-0 truncate text-xs font-semibold">
          {step.name}
        </span>
        {step.k === "check" ? (
          <Caption
            className="font-mono whitespace-nowrap"
            style={
              FAIL_INK[step.fail] ? { color: FAIL_INK[step.fail] } : undefined
            }
          >
            {loopText(step)}
          </Caption>
        ) : null}
      </span>
    </Block>
  );
}

/** The trigger row and the end row: dashed, selectable. */
export function EdgeRow({ icon, title, selected, onPick, testId }) {
  return (
    <Block dashed selected={selected} onClick={onPick} testId={testId}>
      <span className="flex items-center gap-3 px-3.5 py-2.5">
        <KindIcon icon={icon} tile="var(--hairline-strong)" ink="var(--text)" />
        <span className="flex-1 min-w-0 text-sm font-semibold">{title}</span>
      </span>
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
