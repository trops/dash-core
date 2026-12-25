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
import {
  ACTIONS,
  actionRows,
  widgetsFor,
  wireWidget,
  withAction,
} from "./stepActions";
import { passSays } from "./stepFlowModel";

const LINE = { borderTop: "1px solid var(--hairline)" };
const ADD_WIDGET = "+";

/**
 * **When the step passes** / **When the step fails** (bot-teams TEAM-018
 * AC30): what the job does then, which isn't a choice, and what else
 * happens, added with **+ Add**. Each change saves at once.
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
}) {
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false); // a widget not picked yet
  const [note, setNote] = useState(null);
  const pass = side === "pass";
  const title = pass ? "When the step passes" : "When the step fails";
  const rows = actionRows(bot, side, workspace);
  const { others } = widgetsFor(workspace, bot, side);
  const set = (kind, action) =>
    onChange({ after: withAction(bot, side, kind, action) });

  const add = (kind) => {
    setMenu(false);
    setNote(null);
    if (kind === "widget") setPicking(true);
    else set(kind, {});
  };
  const pickWidget = async (value, was = null) => {
    if (was && value === was.value) return;
    setPicking(false);
    if (value === ADD_WIDGET) {
      const r = await onAddWidget(bot.id, side);
      setNote(
        (r && r.error) ||
          (pass
            ? "Added to this dashboard."
            : "Added to this dashboard. It shows every step that fails."),
      );
      return;
    }
    const to = others.find((o) => o.value === value);
    wireWidget({ workspace, bot, side, to, was });
  };
  const remove = (r) =>
    r.do === "widget"
      ? wireWidget({ workspace, bot, side, was: r.widget })
      : set(r.do, null);
  // The widgets to pick from; the one it's in is in its own list.
  const picker = (was = null) => (
    <SelectInput
      size="sm"
      ariaLabel="Widget"
      value={was ? was.value : ""}
      placeholder="Pick a widget"
      options={[
        ...(was ? [was] : []),
        ...others,
        ...(onAddWidget
          ? [
              {
                value: ADD_WIDGET,
                label: pass
                  ? "+ Add a Bot results widget"
                  : "+ Add a Bot activity widget",
              },
            ]
          : []),
      ].map((o) => ({ value: o.value, label: o.label }))}
      onChange={(v) => pickWidget(v, was)}
    />
  );

  return (
    <Section
      grown={menu || picking}
      at={side}
      on={on}
      label={title}
      testId={`workflow-${side}`}
    >
      <Card variant="outline" padding="p-0">
        <div className="flex items-start justify-between gap-3 px-3 py-2.5">
          <div className="flex flex-col min-w-0">
            <SubHeading3 as="h3" padding={false} title={title} />
            <Caption>
              {pass
                ? passSays(nextBot)
                : "The job stops. A step fails when it runs out of tries, or a check stops it."}
            </Caption>
          </div>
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
        {menu ? (
          <div className="p-1.5" style={LINE}>
            {Object.entries(ACTIONS).map(([kind, a]) => {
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
                {ACTIONS[r.do].label}
              </span>
              {r.do === "widget" ? (
                <div style={{ width: 210 }}>{picker(r.widget)}</div>
              ) : null}
              <ButtonIcon3
                icon="xmark"
                size="sm"
                ariaLabel={`Remove ${ACTIONS[r.do].label}${r.do === "widget" ? `: ${r.widget.label}` : ""}`}
                onClick={() => remove(r)}
              />
            </div>
            {r.do === "message" ? (
              <div className="px-3 pb-3">
                <WaysPicker
                  label="Send it to"
                  value={r.ways}
                  onChange={(ways) => set("message", ways ? { ways } : {})}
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
            <Caption>Nothing else happens.</Caption>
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

export default StepOutcome;
