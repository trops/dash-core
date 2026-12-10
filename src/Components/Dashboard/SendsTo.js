import React, { useMemo, useState } from "react";
import {
  Button,
  Button3,
  SelectInput,
  useStatusTokens,
} from "@trops/dash-react";
import { ComponentManager } from "../../ComponentManager";
import { forEachWidget } from "../../utils/providerResolution";
import {
  applyWiringChanges,
  getCurrentWiring,
  getOrphanedListeners,
} from "../../utils/listenerResolution";
import { pickWidgetDisplayName } from "../../utils/widgetIdentity";
import { useConfigTokens } from "./ConfigListRow";
import { humanizeName } from "./widgetPanelText";

const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const configOf = (name) => (name && ComponentManager.config(name)) || null;

/** The widgets on the page, by `${component}|${id}`, with their names. */
function widgetsOn(workspace) {
  const list = [];
  const seen = new Set();
  forEachWidget(workspace, (li) => {
    if (!li || !li.component || li.id == null) return;
    const key = `${li.component}|${li.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({
      item: li,
      key,
      name: pickWidgetDisplayName(li, configOf(li.component)) || li.component,
    });
  });
  return list;
}

/**
 * What this widget sends, one row each: its event → the widget that
 * listens, and what that one does. From the receivers' listeners (the
 * dashboard's wiring), so a link is the same one Listens for shows on the
 * other end. @returns {{ wiring, event, to, handler }[]}
 */
export function sendRows(item, workspace) {
  if (!item) return [];
  const names = new Map(widgetsOn(workspace).map((w) => [w.key, w.name]));
  return getCurrentWiring(workspace)
    .filter(
      (w) =>
        w.sourceComponent === item.component && sameId(w.sourceItemId, item.id),
    )
    .map((w) => ({
      wiring: w,
      event: w.eventName,
      to:
        names.get(`${w.receiverComponent}|${w.receiverItemId}`) ||
        humanizeName(
          String(w.receiverComponent || "")
            .split(".")
            .pop(),
        ),
      handler: w.handlerName,
    }));
}

/**
 * This widget's broken links: what it listens to that's gone (the widget
 * was removed, or no longer sends that). [{ wiring, from, reason }]
 */
export function brokenRows(item, workspace) {
  if (!item) return [];
  return getOrphanedListeners(workspace, configOf)
    .filter(
      (w) =>
        w.receiverComponent === item.component &&
        sameId(w.receiverItemId, item.id) &&
        !String(w.sourceComponent || "").startsWith("bot:"),
    )
    .map((w) => ({
      wiring: w,
      from: humanizeName(
        String(w.sourceComponent || "")
          .split(".")
          .pop(),
      ),
      reason: w.reason,
    }));
}

/**
 * SendsTo — the widget's Events tab, "Sends" (DASH-314, the WidgetMenu
 * board): each event it sends and who listens, with Unlink, and "+ Send to
 * a widget or bot" (its event → another widget's handler). Changes go to
 * onUpdate(workspace) and wait for Save, like Listens for.
 */
export const SendsTo = ({ item, workspace, name, onUpdate }) => {
  const { muted, strong } = useConfigTokens();
  const [adding, setAdding] = useState(false);
  const [pickEvent, setPickEvent] = useState("");
  const [pickTarget, setPickTarget] = useState("");
  const events = Array.isArray(item && item.events)
    ? item.events.filter((e, i, a) => e && a.indexOf(e) === i)
    : [];
  const rows = sendRows(item, workspace);
  // Widgets that can do something when this one sends (not itself).
  const targets = useMemo(
    () =>
      widgetsOn(workspace)
        .filter(
          (w) =>
            !(
              w.item.component === item?.component &&
              sameId(w.item.id, item?.id)
            ),
        )
        .flatMap((w) =>
          (Array.isArray(w.item.eventHandlers) ? w.item.eventHandlers : [])
            .filter(Boolean)
            .map((h) => ({
              value: `${w.key}|${h}`,
              label: `${w.name} — ${humanizeName(h, { handler: true })}`,
              receiverItemId: w.item.id,
              handlerName: h,
            })),
        ),
    [workspace, item],
  );

  const commit = (change) => {
    const next = applyWiringChanges(workspace, change);
    if (onUpdate) onUpdate(next);
  };
  const add = () => {
    const t = targets.find((o) => o.value === pickTarget);
    const event = pickEvent || events[0];
    if (!t || !event) return;
    commit({
      adds: [
        {
          receiverItemId: t.receiverItemId,
          handlerName: t.handlerName,
          sourceComponent: item.component,
          sourceItemId: item.id,
          eventName: event,
        },
      ],
    });
    setAdding(false);
    setPickEvent("");
    setPickTarget("");
  };

  if (!events.length) {
    return (
      <span className={`text-sm ${muted}`}>
        {name} doesn&apos;t send anything.
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="sends-to">
      {rows.length === 0 && !adding ? (
        <span className={`text-sm ${muted}`}>Nothing yet.</span>
      ) : null}
      {rows.map((r) => (
        <div
          key={r.wiring.raw || `${r.event}|${r.to}|${r.handler}`}
          className="flex flex-row items-center gap-2 text-sm"
        >
          <span className={`font-mono text-xs ${strong}`}>{r.event}</span>
          <span className={muted} aria-hidden="true">
            →
          </span>
          <span className={`min-w-0 truncate ${strong}`}>{r.to}</span>
          <span className={`text-xs ${muted}`}>
            {humanizeName(r.handler, { handler: true })}
          </span>
          <span className="ml-auto">
            <Button3
              title="Unlink"
              size="sm"
              danger
              ariaLabel={`Unlink ${r.event} from ${r.to}`}
              onClick={() => commit({ removes: [r.wiring] })}
            />
          </span>
        </div>
      ))}
      {adding ? (
        <div className="flex flex-col gap-2">
          {targets.length === 0 ? (
            <span className={`text-sm ${muted}`}>
              No other widget on this page does anything with events yet.
            </span>
          ) : (
            <>
              {events.length > 1 ? (
                <SelectInput
                  label="When it sends"
                  value={pickEvent}
                  onChange={setPickEvent}
                  options={events.map((e) => ({
                    value: e,
                    label: humanizeName(e),
                  }))}
                  placeholder="Pick what it sends"
                />
              ) : null}
              <SelectInput
                label="Send it to"
                value={pickTarget}
                onChange={setPickTarget}
                options={targets}
                placeholder="Pick a widget and what it does"
              />
            </>
          )}
          <div className="flex flex-row gap-2">
            {targets.length ? (
              <Button
                title="Add"
                size="sm"
                onClick={add}
                disabled={!pickTarget || (events.length > 1 && !pickEvent)}
              />
            ) : null}
            <Button3
              title="Cancel"
              size="sm"
              onClick={() => {
                setAdding(false);
                setPickEvent("");
                setPickTarget("");
              }}
            />
          </div>
        </div>
      ) : (
        <div>
          <Button3
            title="+ Send to a widget or bot"
            size="sm"
            onClick={() => setAdding(true)}
          />
        </div>
      )}
    </div>
  );
};

/**
 * BrokenLinks — what this widget listens to that's gone (the WidgetMenu
 * board's "Broken link" box): Pick another widget (opens Listens for's
 * add) or Remove link.
 */
export const BrokenLinks = ({ item, workspace, onUpdate, onPickAnother }) => {
  const { strong } = useConfigTokens();
  const status = useStatusTokens();
  const rows = brokenRows(item, workspace);
  if (!rows.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="broken-links">
      {rows.map((r) => (
        <div
          key={r.wiring.raw || `${r.from}|${r.wiring.handlerName}`}
          className={`flex flex-col gap-2 rounded-lg border p-3 ${status.error.bg || ""} ${status.error.border || ""}`}
        >
          <div className="flex flex-row flex-wrap items-center gap-2">
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${status.error.bg || ""} ${status.error.icon || ""}`}
            >
              Broken link
            </span>
            <span className={`text-sm font-semibold ${strong}`}>
              {r.reason === "event-not-emitted"
                ? `Listens to "${r.from}", which no longer sends ${humanizeName(r.wiring.eventName)}`
                : `Listens to "${r.from}", which was removed`}
            </span>
          </div>
          <div className="flex flex-row gap-2">
            {onPickAnother ? (
              <Button3
                title="Pick another widget"
                size="sm"
                onClick={() => {
                  onUpdate(
                    applyWiringChanges(workspace, { removes: [r.wiring] }),
                  );
                  onPickAnother();
                }}
              />
            ) : null}
            <Button3
              title="Remove link"
              size="sm"
              danger
              onClick={() =>
                onUpdate(applyWiringChanges(workspace, { removes: [r.wiring] }))
              }
            />
          </div>
        </div>
      ))}
    </div>
  );
};
