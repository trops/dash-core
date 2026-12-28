/**
 * An event a click sent on one page can be heard on another: a ticket
 * opened on Home, read on Tickets. The widget publishes it with
 * `show: true` and the dashboard goes to the first page whose widgets
 * listen to it, unless the page that's open already does. Which widget
 * hears it is the user's own wiring, so no widget names a page.
 */
export const SHOW_LISTENER = "dash:show-listener";

export function showListener(workspaceId, event) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(SHOW_LISTENER, { detail: { workspaceId, event } }),
  );
}

const hears = (page, event) =>
  (page.layout || []).some((item) =>
    Object.values((item && item.listeners) || {}).some((sources) =>
      [].concat(sources || []).includes(event),
    ),
  );

/** The page to go to for this event, or null to stay. */
export function pageThatHears(pages, activePageId, event) {
  const list = [...(pages || [])].sort(
    (a, b) => (a.order || 0) - (b.order || 0),
  );
  const open = list.find((p) => p.id === activePageId);
  if (!open || hears(open, event)) return null;
  const page = list.find((p) => hears(p, event));
  return page ? page.id : null;
}
