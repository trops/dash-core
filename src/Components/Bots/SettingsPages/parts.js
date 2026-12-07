import React from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Card,
  SectionLabel,
  SubHeading,
  useDashTokens,
} from "@trops/dash-react";

/**
 * The building blocks of the Bot settings pages (DASH-287), composed from
 * dash-react primitives the way dash-react's `Screens/Bot settings` story
 * composes them (BotParts.js): a page heading with its "what / when" boxes,
 * a label over its control, one bordered list split into sections, and the
 * − value + stepper.
 */

/** The page heading and the two "What this is / When you'd change it" boxes. */
export function PageHead({ title, what, when }) {
  const t = useDashTokens();
  const box = (label, text) => (
    <Card variant="outline" padding="px-3 py-2.5" className="flex-1">
      <div className="flex flex-col gap-1">
        <SectionLabel variant="sans" weight="semibold">
          {label}
        </SectionLabel>
        <span className={`text-sm ${t.text}`}>{text}</span>
      </div>
    </Card>
  );
  return (
    <>
      <SubHeading as="h1" title={title} padding={false} />
      <div className="grid grid-cols-2 gap-3" data-testid="bot-page-head">
        {box("What this is", what)}
        {box("When you'd change it", when)}
      </div>
    </>
  );
}

/**
 * A label over its control, with an optional hint: above the control, or
 * under it with `hintBelow`.
 */
export function Field({
  label = null,
  hint = null,
  hintBelow = false,
  testId,
  children,
}) {
  const t = useDashTokens();
  const hintEl = hint ? (
    <span className={`text-sm ${t.muted}`}>{hint}</span>
  ) : null;
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      {label ? (
        <span className={`text-sm font-semibold ${t.text}`}>{label}</span>
      ) : null}
      {hintBelow ? null : hintEl}
      {children}
      {hintBelow ? hintEl : null}
    </div>
  );
}

/** A section heading inside a bordered list, with an optional action. */
function ListHead({ label, action = null, first = false }) {
  const t = useDashTokens();
  return (
    <div
      className={`flex items-center justify-between px-3 pt-2.5 pb-1 ${first ? "" : `border-t ${t.hairline}`}`}
    >
      <SectionLabel variant="sans" weight="semibold">
        {label}
      </SectionLabel>
      {action}
    </div>
  );
}

/**
 * Which rows of `sections` show: the first `initialCount` (all of them with
 * `showAll`), and how many are hidden. Sections left empty are dropped.
 * @returns {{ parts: object[], hidden: number }}
 */
export function visibleRows(
  sections,
  initialCount = Infinity,
  showAll = false,
) {
  let shown = 0;
  let hidden = 0;
  const parts = (sections || [])
    .filter((s) => s.items.length > 0)
    .map((s, si) => {
      const rows = [];
      s.items.forEach((item) => {
        if (showAll || shown < initialCount) {
          rows.push(item);
          shown += 1;
        } else {
          hidden += 1;
        }
      });
      return { ...s, rows, first: si === 0 };
    })
    .filter((s) => s.rows.length > 0);
  return { parts, hidden };
}

/**
 * One bordered list (less is more: one list, chosen on top) in labelled
 * sections, with no scroll of its own: past `initialCount` rows a "Show N
 * more" button shows the rest.
 */
export function OneList({
  sections,
  renderRow,
  initialCount = Infinity,
  showAll = false,
  onShowAll = () => {},
  empty = null,
  testId,
}) {
  const t = useDashTokens();
  const { parts, hidden } = visibleRows(sections, initialCount, showAll);
  return (
    <>
      <Card
        variant="outline"
        padding="p-0"
        className="overflow-hidden"
        testId={testId}
      >
        {parts.length === 0 && empty ? (
          <div className={`px-3 py-2.5 text-sm ${t.muted}`}>{empty}</div>
        ) : null}
        {parts.map((s) => (
          <div key={s.label} role="group" aria-label={s.label}>
            <ListHead label={s.label} action={s.action} first={s.first} />
            {s.rows.map((item, i) => (
              <div key={item.key} className={i ? `border-t ${t.hairline}` : ""}>
                {renderRow(item)}
              </div>
            ))}
          </div>
        ))}
      </Card>
      {hidden > 0 ? (
        <div>
          <Button3
            title={`Show ${hidden} more`}
            size="sm"
            onClick={onShowAll}
          />
        </div>
      ) : null}
    </>
  );
}

/** "Clear all": a ghost Button3 in the accent color, in a list's heading. */
export function ClearAll({ onClick, ariaLabel = "Clear all" }) {
  const t = useDashTokens();
  return (
    <Button3
      title="Clear all"
      ariaLabel={ariaLabel}
      size="xs"
      className={t.accent}
      onClick={onClick}
    />
  );
}

/**
 * − value + in steps of `step`, then "Default" text while it's the default,
 * else a button back to it (the mockup's Max turns stepper).
 *
 * @param {number} value
 * @param {(n: number) => void} onChange
 * @param {number|null} defaultValue  null: no default to go back to
 * @param {() => void} onUseDefault
 */
export function Stepper({
  label,
  value,
  onChange,
  isDefault = false,
  defaultValue = null,
  onUseDefault,
  min = 5,
  max = 200,
  step = 5,
  unitLabel = "turns",
}) {
  const t = useDashTokens();
  return (
    <Field label={label}>
      <div className="flex items-center gap-2.5">
        <ButtonIcon3
          icon="minus"
          variant="outline"
          ariaLabel={`Fewer ${unitLabel}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        />
        <span
          className={`font-mono text-sm text-center w-7 ${t.text}`}
          aria-live="polite"
          data-testid="stepper-value"
        >
          {value}
        </span>
        <ButtonIcon3
          icon="plus"
          variant="outline"
          ariaLabel={`More ${unitLabel}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        />
        {isDefault ? (
          <span className={`text-sm ${t.muted}`}>Dash default</span>
        ) : (
          <Button2
            size="sm"
            className="ml-1.5"
            title={
              defaultValue
                ? `Use Dash default (${defaultValue})`
                : "Use Dash default"
            }
            onClick={onUseDefault}
          />
        )}
      </div>
    </Field>
  );
}

export const bold = (text) => <span className="font-semibold">{text}</span>;

// Fields in a page: 36px with 14px text (the mockup's `.input`).
export const SEARCH = "h-9 py-0 text-sm";
export const SELECT_PAD = "px-2.5 py-[7px] text-sm leading-5";
