import React, { useState } from "react";
import {
  Button2,
  ButtonIcon3,
  Caption,
  Card,
  FontAwesomeIcon,
  ListRow,
  SelectInput,
  SubHeading3,
} from "@trops/dash-react";
import { Section } from "./WorkflowParts";
import { WaysPicker } from "../../Messages/WaysPicker";

const LINE = { borderTop: "1px solid var(--hairline)" };

/**
 * **On success** / **On failure**, of a step and of the whole workflow
 * (bot-teams TEAM-018 AC30, AC33): what happens then, which isn't a choice,
 * and what else does, added with **+ Add**. Each change saves at once.
 *
 * @param {string} title
 * @param {string} says  what happens anyway
 * @param {string} empty  shown with nothing added
 * @param {object} kinds  what can be added: { [kind]: { icon, label, meta } }
 * @param {object[]} rows  what is (stepActions.actionRows)
 * @param {(kind, action|null) => void} onSet  a message or the lead; null
 *   takes it off
 * @param {object[]} [others]  the widgets that could show it
 * @param {(to|null, was|null) => void} [onWire]  a widget picked, changed
 *   or taken off
 * @param {{ value, label, note, add }[]} [adds]  widgets not on the
 *   dashboard yet; `add` puts one there
 */
export function OutcomeCard({
  at,
  on = false,
  testId,
  title,
  says,
  empty = "Nothing else happens.",
  kinds,
  rows,
  onSet,
  others = [],
  onWire,
  adds = [],
  // Beside + Add: what a helper's step does when it fails (AC36).
  control = null,
}) {
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false); // a widget not picked yet
  const [note, setNote] = useState(null);

  const add = (kind) => {
    setMenu(false);
    setNote(null);
    if (kind === "widget") setPicking(true);
    else onSet(kind, {});
  };
  const pickWidget = async (value, was = null) => {
    if (was && value === was.value) return;
    setPicking(false);
    const made = adds.find((a) => a.value === value);
    if (made) {
      const r = await made.add();
      setNote((r && r.error) || made.note);
      return;
    }
    onWire(
      others.find((o) => o.value === value),
      was,
    );
  };
  const remove = (r) =>
    r.do === "widget" ? onWire(null, r.widget) : onSet(r.do, null);
  // The widgets to pick from; the one it's in is in its own list.
  const picker = (was = null) => (
    <SelectInput
      size="sm"
      ariaLabel="Widget"
      value={was ? was.value : ""}
      placeholder="Pick a widget"
      options={[...(was ? [was] : []), ...others, ...adds].map((o) => ({
        value: o.value,
        label: o.label,
      }))}
      onChange={(v) => pickWidget(v, was)}
    />
  );

  return (
    <Section
      grown={menu || picking}
      at={at}
      on={on}
      label={title}
      testId={testId}
    >
      <Card variant="outline" padding="p-0">
        <div className="flex items-start justify-between gap-3 px-3 py-2.5">
          <div className="flex flex-col min-w-0">
            <SubHeading3 as="h3" padding={false} title={title} />
            <Caption>{says}</Caption>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {control}
            <Button2
              size="sm"
              ariaLabel={`Add to ${title}`}
              onClick={() => setMenu((m) => !m)}
            >
              <span className="flex items-center gap-1.5">
                <FontAwesomeIcon icon={menu ? "xmark" : "plus"} />
                {menu ? "Close" : "Add"}
              </span>
            </Button2>
          </div>
        </div>
        {menu ? (
          <div className="p-1.5" style={LINE}>
            {Object.entries(kinds).map(([kind, a]) => {
              const has = kind !== "widget" && rows.some((r) => r.do === kind);
              return (
                <ListRow
                  key={kind}
                  size="sm"
                  icon={<FontAwesomeIcon icon={a.icon} className="h-3 w-3" />}
                  title={a.label}
                  meta={has ? "Already added" : a.meta}
                  onClick={has ? null : () => add(kind)}
                />
              );
            })}
          </div>
        ) : null}
        {rows.map((r) => (
          <div key={r.key} style={LINE} data-testid="workflow-outcome-action">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <FontAwesomeIcon icon={r.icon} className="h-3 w-3" />
              <span className="flex-1 min-w-0 text-sm">
                {kinds[r.do].label}
              </span>
              {r.do === "widget" ? (
                <div style={{ width: 210 }}>{picker(r.widget)}</div>
              ) : null}
              <ButtonIcon3
                icon="xmark"
                size="sm"
                ariaLabel={`Remove ${kinds[r.do].label}${r.do === "widget" ? `: ${r.widget.label}` : ""}`}
                onClick={() => remove(r)}
              />
            </div>
            {r.do === "message" ? (
              <div className="px-3 pb-3">
                <WaysPicker
                  label="Send it to"
                  value={r.ways}
                  onChange={(ways) => onSet("message", ways ? { ways } : {})}
                />
              </div>
            ) : null}
          </div>
        ))}
        {picking ? (
          <div className="flex items-center gap-2 px-3 py-2" style={LINE}>
            <div className="flex-1 min-w-0">{picker()}</div>
            <ButtonIcon3
              icon="xmark"
              size="sm"
              ariaLabel="Don't show it in a widget"
              onClick={() => setPicking(false)}
            />
          </div>
        ) : null}
        {!rows.length && !menu && !picking ? (
          <div className="px-3 py-2" style={LINE}>
            <Caption>{empty}</Caption>
          </div>
        ) : null}
        {note ? (
          <div className="px-3 py-2" style={LINE} aria-live="polite">
            <Caption>{note}</Caption>
          </div>
        ) : null}
      </Card>
    </Section>
  );
}

export default OutcomeCard;
