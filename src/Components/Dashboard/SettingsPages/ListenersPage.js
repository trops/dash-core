import React, { useMemo, useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  Caption,
  Card,
  Checkbox,
  FontAwesomeIcon,
  ListRow,
  PanelHeader,
  SearchInput,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import {
  listEvents,
  listenersFor,
  needsLook,
  removedText,
  sendersText,
} from "./eventWiring";
import { SEARCH } from "../../Bots/SettingsPages/parts";

// Rows shown before "Show N more" (no scroll inside the page's scroll).
export const LISTENERS_SHOWN = 10;
const VIEW = { picked: null, query: "", allEvents: false, allListeners: false };

/**
 * Dashboard settings › Listeners (DASH-289; dash-react's `Screens/Dashboard
 * settings › Listeners`): by event. The events widgets and bots send, each
 * with its sender, on the left; the picked event's listeners on the right,
 * ticked when wired. Ticking stages an add, unticking a remove (onAdd /
 * onRemove: the window's staged { adds, removes }, saved by its footer). An
 * event whose sender was removed says so, with "Unwire all".
 *
 * @param {Array} emitters   widgets and bots that send events
 * @param {Array} receivers  widgets with handlers
 * @param {Array} wiring     the wiring with staged changes applied
 * @param {Array} persisted  the saved wiring
 * @param {Array} orphans    getOrphanedListeners()
 * @param {(entry) => void} onAdd
 * @param {(entry) => void} onRemove
 * @param {{ name, offers(event), isOn(event), flip(event) }|null} [workflow]
 *   the dashboard's workflow as a listener: it starts a job on a widget's
 *   event ("trigger", DASH-316 Wiring board; workflowListeners.js)
 */
export function ListenersPage({
  emitters = [],
  receivers = [],
  wiring = [],
  persisted = [],
  orphans = [],
  onAdd,
  onRemove,
  // The picked event, search and "Show more": the window keeps them so a
  // page switch doesn't lose them (DASH-289 review). Kept here without.
  view = null,
  onViewChange = null,
  workflow = null,
}) {
  const t = useDashTokens();
  const events = useMemo(
    () => listEvents({ emitters, wiring, persisted, orphans }),
    [emitters, wiring, persisted, orphans],
  );
  const [ownView, setOwnView] = useState(VIEW);
  const v = view || ownView;
  const setView = (patch) =>
    onViewChange
      ? onViewChange(patch)
      : setOwnView((prev) => ({ ...prev, ...patch }));
  const { picked, query, allEvents, allListeners } = v;
  const setPicked = (key) => setView({ picked: key });
  const setQuery = (next) => setView({ query: next });

  const q = query.trim().toLowerCase();
  const matching = q
    ? events.filter(
        (e) =>
          e.eventName.toLowerCase().includes(q) ||
          String(e.sender || "")
            .toLowerCase()
            .includes(q),
      )
    : events;
  const event =
    events.find((e) => e.key === picked) ||
    // An event that needs a look (nothing sends it, or a listener on it
    // lost its handler) comes first.
    events.find(needsLook) ||
    events[0] ||
    null;
  const listeners = useMemo(
    () => listenersFor(event, { receivers, wiring, persisted, emitters }),
    [event, receivers, wiring, persisted, emitters],
  );

  const offers = (e) => !!(workflow && e && workflow.offers(e));
  if (receivers.length === 0 && wiring.length === 0 && !events.some(offers)) {
    const senders = sendersText(emitters);
    return (
      <div
        className={`flex flex-col gap-2 text-sm ${t.muted}`}
        data-testid="listeners-empty"
      >
        <span>No widget on this dashboard can listen for events yet.</span>
        {senders ? (
          <span>
            {`${senders} ${emitters.length === 1 ? "sends" : "send"} events. Add a widget that listens to use them.`}
          </span>
        ) : null}
      </div>
    );
  }
  if (events.length === 0) {
    return (
      <span className={`text-sm ${t.muted}`} data-testid="listeners-empty">
        Nothing on this dashboard sends events yet.
      </span>
    );
  }

  const shownEvents =
    allEvents || q
      ? matching
      : matching.slice(
          0,
          Math.max(LISTENERS_SHOWN, matching.indexOf(event) + 1),
        );
  const hiddenEvents = matching.length - shownEvents.length;
  const shownListeners = allListeners
    ? listeners
    : listeners.slice(
        0,
        Math.max(LISTENERS_SHOWN, listeners.filter((l) => l.entry).length),
      );
  const hiddenListeners = listeners.length - shownListeners.length;
  const row = `rounded-none pl-1.5 pr-3.5 py-0.5 border-b ${t.hairline}`;
  const banner = event && event.count > 0 ? removedText(event) : null;

  // Acting on the auto-picked event pins it, so the list doesn't jump to
  // the next one that needs a look.
  const flip = (l) => {
    setPicked(event.key);
    if (l.entry) {
      onRemove(l.entry);
      return;
    }
    onAdd({
      receiverItemId: l.receiverItemId,
      receiverComponent: l.receiverComponent,
      handlerName: l.handlerName,
      sourceComponent: event.component,
      sourceItemId: event.itemId,
      eventName: event.eventName,
    });
  };
  const unwireAll = () => {
    setPicked(event.key);
    wiring
      .filter(
        (w) =>
          w.sourceComponent === event.component &&
          String(w.sourceItemId) === String(event.itemId) &&
          w.eventName === event.eventName,
      )
      .forEach((w) => onRemove(w));
  };
  const more = (n, onClick, testId) => (
    <div className="px-2 py-1.5">
      <Button3
        title={`Show ${n} more`}
        size="sm"
        testId={testId}
        onClick={onClick}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-3" data-testid="listeners-page">
      {events.length > LISTENERS_SHOWN ? (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Find an event or a sender"
          ariaLabel="Find an event"
          inputClassName={SEARCH}
        />
      ) : null}
      {/* overflow-clip, not hidden: the listeners column stays pinned
          while the page scrolls past a long list of events. */}
      <Card variant="outline" padding="p-0" className="overflow-clip">
        <div className="grid grid-cols-2 items-start">
          <div
            className={`flex flex-col min-w-0 border-r ${t.hairline}`}
            data-testid="listeners-events"
          >
            <PanelHeader title="Events" className="py-3" />
            {shownEvents.map((e) => (
              <ListRow
                key={e.key}
                testId={`event-${e.key}`}
                className={row}
                selected={event && e.key === event.key}
                onClick={() => {
                  setView({ picked: e.key, allListeners: false });
                }}
                mono
                title={e.eventName}
                meta={
                  <Caption>
                    {!e.removed
                      ? e.sender
                      : e.removed === "event-not-emitted"
                        ? `${e.sender} (no longer sent)`
                        : `${e.sender} (removed)`}
                  </Caption>
                }
                control={
                  <div className="flex items-center gap-2.5">
                    {needsLook(e) ? (
                      <StatusBadge compact state="warning" />
                    ) : null}
                    <Caption>{e.count || ""}</Caption>
                    <Caption aria-hidden="true">›</Caption>
                  </div>
                }
              />
            ))}
            {matching.length === 0 ? (
              <Caption className="p-3">No event matches.</Caption>
            ) : null}
            {hiddenEvents > 0
              ? more(
                  hiddenEvents,
                  () => setView({ allEvents: true }),
                  "events-more",
                )
              : null}
          </div>
          <div
            className={`sticky top-0 flex flex-col min-w-0 -ml-px border-l ${t.hairline}`}
            data-testid="listeners-detail"
          >
            <PanelHeader
              title={event ? `Listening to ${event.eventName}` : "Listening"}
              className="py-3"
            />
            {banner ? (
              <AlertBanner
                variant="error"
                quiet
                showIcon={false}
                animate={false}
                className="mx-3.5 my-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span>{banner}</span>
                  <Button2 title="Unwire all" size="sm" onClick={unwireAll} />
                </div>
              </AlertBanner>
            ) : null}
            {shownListeners.map((l) => {
              const on = !!l.entry;
              return (
                <ListRow
                  key={l.key}
                  testId={`listener-${l.key}`}
                  className={row}
                  chosen={on}
                  leading={
                    <Checkbox
                      checked={on}
                      onChange={() => flip(l)}
                      ariaLabel={`${l.label} ${l.handlerName} listens to ${event.eventName}`}
                    />
                  }
                  icon={
                    // A 22px tile on the accent tint (the mockup's `.wi2`).
                    <span
                      className={`flex items-center justify-center rounded-md ${t.accentSoft}`}
                      style={{ width: 22, height: 22 }}
                    >
                      <FontAwesomeIcon
                        icon="table-cells-large"
                        className={`h-2.5 w-2.5 ${t.accent}`}
                      />
                    </span>
                  }
                  title={l.label}
                  onClick={() => flip(l)}
                  control={
                    <div className="flex items-center gap-2.5">
                      {l.stale ? <StatusBadge compact state="warning" /> : null}
                      <Caption className="font-mono">{l.handlerName}</Caption>
                    </div>
                  }
                />
              );
            })}
            {offers(event) ? (
              <ListRow
                testId="listener-workflow"
                className={row}
                chosen={workflow.isOn(event)}
                leading={
                  <Checkbox
                    checked={workflow.isOn(event)}
                    onChange={() => {
                      setPicked(event.key);
                      workflow.flip(event);
                    }}
                    ariaLabel={`${workflow.name} starts on ${event.eventName}`}
                  />
                }
                icon={
                  <span
                    className={`flex items-center justify-center rounded-md ${t.accentSoft}`}
                    style={{ width: 22, height: 22 }}
                  >
                    <FontAwesomeIcon
                      icon="play"
                      className={`h-2.5 w-2.5 ${t.accent}`}
                    />
                  </span>
                }
                title={workflow.name}
                onClick={() => {
                  setPicked(event.key);
                  workflow.flip(event);
                }}
                control={<Caption className="font-mono">trigger</Caption>}
              />
            ) : null}
            {listeners.length === 0 && !offers(event) ? (
              <Caption className="p-3">
                Nothing on this dashboard handles this event.
              </Caption>
            ) : null}
            {hiddenListeners > 0
              ? more(
                  hiddenListeners,
                  () => setView({ allListeners: true }),
                  "listeners-more",
                )
              : null}
          </div>
        </div>
      </Card>
    </div>
  );
}
