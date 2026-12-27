import React, { useMemo, useState } from "react";
import {
  AlertBanner,
  Button2,
  Caption,
  Card,
  Checkbox,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SectionLabel,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import {
  eventTitle,
  goneText,
  groupBySender,
  handlerTitle,
  listEvents,
  listenersFor,
  matchesQuery,
  needsLook,
  removedText,
  sendersText,
  whenText,
} from "./eventWiring";
import { SEARCH } from "../../Bots/SettingsPages/parts";

// A search shows once there are more events than this.
const SEARCH_FROM = 10;
// `open`: the sender whose events show; null: the picked event's.
const VIEW = { picked: null, query: "", open: null };
const senderKey = (e) => (e ? `${e.component}|${e.itemId}` : null);
const wiredText = (n) => (n ? `${n} wired` : "");

/**
 * Dashboard settings › Wiring (was Listeners; DASH-289, restyled to the
 * screen map's Wiring by DASH-333; grouped by sender 2026-12-25). "When this
 * happens" lists the bots, then the widgets; a click opens one to its
 * events. "Tell these" lists the picked event's listeners (the lead,
 * the workflow, then the widgets), ticked when wired. Ticking stages an add, unticking a remove (onAdd /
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
 * @param {{ name, offers(event), isOn(event), flip(event) }|null} [lead]
 *   the dashboard's lead as a listener: a widget's event arrives in its
 *   conversation (TEAM-019)
 */
export function ListenersPage({
  emitters = [],
  receivers = [],
  wiring = [],
  persisted = [],
  orphans = [],
  onAdd,
  onRemove,
  // The picked event, search and open sender: the window keeps them so a
  // page switch doesn't lose them (DASH-289 review). Kept here without.
  view = null,
  onViewChange = null,
  workflow = null,
  lead = null,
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
  const { picked, query } = v;
  const setPicked = (key) => setView({ picked: key });

  const setQuery = (next) => setView({ query: next });

  const q = query.trim().toLowerCase();
  const matching = q ? events.filter((e) => matchesQuery(e, q)) : events;
  const groups = groupBySender(matching);
  const event =
    events.find((e) => e.key === picked) ||
    // An event that needs a look (nothing sends it, or a listener on it
    // lost its handler) comes first.
    events.find(needsLook) ||
    (groupBySender(events)[0] || { senders: [{ events: [] }] }).senders[0]
      .events[0] ||
    null;
  const listeners = useMemo(
    () => listenersFor(event, { receivers, wiring, persisted, emitters }),
    [event, receivers, wiring, persisted, emitters],
  );

  // The lead, then the workflow: each hears a widget's event.
  const bots = [
    lead && {
      ...lead,
      key: "lead",
      group: "Lead",
      title: `Message ${lead.name}`,
      does: "gets a message on",
    },
    workflow && {
      ...workflow,
      key: "workflow",
      group: "Workflow",
      title: `Start a job in ${workflow.name}`,
      does: "starts on",
    },
  ].filter(Boolean);
  const offers = (e) => !!e && bots.some((b) => b.offers(e));
  const wiredTo = (e) =>
    (e.count || 0) + bots.filter((b) => b.offers(e) && b.isOn(e)).length;
  if (receivers.length === 0 && wiring.length === 0 && !events.some(offers)) {
    const sending = emitters.filter((e) => !e.lead);
    const senders = sendersText(sending);
    return (
      <div
        className={`flex flex-col gap-2 text-sm ${t.muted}`}
        data-testid="listeners-empty"
      >
        <span>No widget on this dashboard can listen for events yet.</span>
        {senders ? (
          <span>
            {`${senders} ${sending.length === 1 ? "sends" : "send"} events. Add a widget that listens to use them.`}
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

  const open =
    v.open === null || v.open === undefined ? senderKey(event) : v.open;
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
  // Opening a sender picks its first event, so the right side is always
  // about what's open.
  const toggle = (sender) => {
    if (open === sender.key) setView({ open: "" });
    else setView({ open: sender.key, picked: sender.events[0].key });
  };
  const eventRow = (e) => (
    <ListRow
      key={e.key}
      testId={`event-${e.key}`}
      selected={!!event && e.key === event.key}
      onClick={() => setView({ picked: e.key, open: senderKey(e) })}
      // The bolt sits under the sender's name; the highlight runs full width.
      icon={<FontAwesomeIcon icon="bolt" className="ml-6 h-3 w-3" />}
      title={eventTitle(e)}
      control={
        <div className="flex items-center gap-2.5 pr-3">
          {needsLook(e) ? <StatusBadge compact state="warning" /> : null}
          <Caption>
            {[goneText(e), wiredText(wiredTo(e))].filter(Boolean).join(" · ")}
          </Caption>
        </div>
      }
    />
  );
  const senderRow = (kind) => (sender) => {
    const isOpen = !!q || open === sender.key;
    return (
      <div key={sender.key} className="flex flex-col gap-1">
        <ListRow
          testId={`sender-${sender.key}`}
          icon={kind === "bots" ? "robot" : "puzzle-piece"}
          className="rounded-lg border"
          title={sender.name}
          expanded={isOpen}
          onToggle={() => toggle(sender)}
          expandLabel={`${isOpen ? "Hide" : "Show"} events from ${sender.name}`}
          control={
            <div className="flex items-center gap-2.5">
              {sender.look ? <StatusBadge compact state="warning" /> : null}
              <Caption>
                {[
                  sender.gone ? "removed" : "",
                  wiredText(sender.events.reduce((n, e) => n + wiredTo(e), 0)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Caption>
            </div>
          }
        />
        {isOpen ? (
          <div className="flex flex-col gap-0.5">
            {sender.events.map(eventRow)}
          </div>
        ) : null}
      </div>
    );
  };
  const group = (title, children) => (
    <div key={title} className="flex flex-col gap-1.5">
      <SectionLabel variant="sans" className="px-1">
        {title}
      </SectionLabel>
      {children}
    </div>
  );
  const listenerRow = (l) => (
    <ListRow
      key={l.key}
      testId={`listener-${l.key}`}
      className="rounded-lg border"
      leading={
        <Checkbox
          checked={!!l.entry}
          onChange={() => flip(l)}
          ariaLabel={`${l.label} ${l.handlerName} listens to ${event.eventName}`}
        />
      }
      title={l.label}
      control={
        <div className="flex items-center gap-2.5 pr-3">
          {l.stale ? <StatusBadge compact state="warning" /> : null}
          <Caption>{handlerTitle(l.handlerName)}</Caption>
        </div>
      }
    />
  );
  return (
    <div className="flex flex-col gap-3" data-testid="listeners-page">
      {events.length > SEARCH_FROM ? (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Find an event or a sender"
          ariaLabel="Find an event"
          inputClassName={SEARCH}
        />
      ) : null}
      {/* Two outline cards side by side (DASH-333). "Tell these" stays
          pinned while the page scrolls past an open sender. */}
      <div className="grid grid-cols-2 items-start gap-4">
        <Card
          variant="outline"
          title="When this happens"
          padding="px-4 py-3"
          testId="listeners-events"
        >
          <div className="flex flex-col gap-4">
            {groups.map((g) =>
              group(g.title, g.senders.map(senderRow(g.kind))),
            )}
            {groups.length === 0 ? <Caption>No event matches.</Caption> : null}
          </div>
        </Card>
        <div className="sticky top-0 min-w-0">
          <Card
            variant="outline"
            title="Tell these"
            padding="px-4 py-3"
            testId="listeners-detail"
          >
            <div className="flex flex-col gap-4">
              {banner ? (
                <AlertBanner
                  variant="error"
                  quiet
                  showIcon={false}
                  animate={false}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{banner}</span>
                    <Button2 title="Unwire all" size="sm" onClick={unwireAll} />
                  </div>
                </AlertBanner>
              ) : (
                <Caption>{whenText(event)}</Caption>
              )}
              {offers(event)
                ? bots.map((b) =>
                    group(
                      b.group,
                      <ListRow
                        testId={`listener-${b.key}`}
                        className="rounded-lg border"
                        leading={
                          <Checkbox
                            checked={b.isOn(event)}
                            onChange={() => {
                              setPicked(event.key);
                              b.flip(event);
                            }}
                            ariaLabel={`${b.name} ${b.does} ${event.eventName}`}
                          />
                        }
                        title={b.title}
                      />,
                    ),
                  )
                : null}
              {/* Only the checkbox ticks: the row is its label. */}
              {listeners.length
                ? group("Widgets", listeners.map(listenerRow))
                : null}
              {listeners.length === 0 && !offers(event) ? (
                <Caption>Nothing on this dashboard handles this event.</Caption>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
