import React, { useMemo, useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  Caption,
  Card,
  Checkbox,
  ListRow,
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
 * Dashboard settings › Wiring (was Listeners; DASH-289, restyled to the
 * screen map's Wiring by DASH-333): by event. "When this happens" lists
 * the events widgets and bots send, each "from <sender>"; "Tell these"
 * lists the picked event's listeners, ticked when wired. Ticking stages an add, unticking a remove (onAdd /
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
      {/* The screen map's Wiring (DASH-333, mark 15): two outline cards
          side by side. The "Tell these" card stays pinned while the page
          scrolls past a long list of events. */}
      <div className="grid grid-cols-2 items-start gap-4">
        <Card
          variant="outline"
          title="When this happens"
          padding="p-2"
          testId="listeners-events"
        >
          {shownEvents.map((e) => (
            <ListRow
              key={e.key}
              testId={`event-${e.key}`}
              chosen={!!event && e.key === event.key}
              ariaCurrent={!!event && e.key === event.key}
              onClick={() => {
                setView({ picked: e.key, allListeners: false });
              }}
              title={e.eventName}
              meta={
                !e.removed
                  ? `from ${e.sender}`
                  : e.removed === "event-not-emitted"
                    ? `from ${e.sender} (no longer sent)`
                    : `from ${e.sender} (removed)`
              }
              control={
                <div className="flex items-center gap-2.5">
                  {needsLook(e) ? (
                    <StatusBadge compact state="warning" />
                  ) : null}
                  <Caption>{e.count || ""}</Caption>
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
        </Card>
        <div className="sticky top-0 min-w-0">
          <Card
            variant="outline"
            title="Tell these"
            padding="p-2"
            testId="listeners-detail"
          >
            {banner ? (
              <AlertBanner
                variant="error"
                quiet
                showIcon={false}
                animate={false}
                className="mx-1.5 mb-2"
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
                  leading={
                    <Checkbox
                      checked={on}
                      onChange={() => flip(l)}
                      ariaLabel={`${l.label} ${l.handlerName} listens to ${event.eventName}`}
                    />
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
                title={`${workflow.name} (starts a job)`}
                onClick={() => {
                  setPicked(event.key);
                  workflow.flip(event);
                }}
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
          </Card>
        </div>
      </div>
    </div>
  );
}
