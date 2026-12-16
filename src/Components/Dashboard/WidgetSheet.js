import React, { useMemo, useRef, useState } from "react";
import { SettingsModal, Tabs3 } from "@trops/dash-react";
import { LayoutModel } from "../../Models";
import { ComponentManager } from "../../ComponentManager";
import {
  pickWidgetDisplayName,
  widgetPackageLabel,
} from "../../utils/widgetIdentity";
import { WidgetPanel } from "./WidgetPanel";
import {
  PendingSettingsContext,
  createPendingSettings,
} from "./pendingSettings";

/**
 * Where a widget is on a dashboard, ready for its panel: its page's (or the
 * pinned sidebar's) layout as a workspace, the item as LayoutModel prepares
 * it (keeping its own uuid), and where it lives. Null when it isn't there.
 * @returns {{ workspace, item, where: { pageId?: any, sidebar?: boolean,
 *   root?: boolean } }|null}
 */
export function widgetTarget(dashboard, uuid) {
  if (!dashboard || !uuid) return null;
  const places = [
    ...(dashboard.pages || []).map((p) => ({
      layout: p.layout || [],
      where: { pageId: p.id },
    })),
    { layout: dashboard.sidebarLayout || [], where: { sidebar: true } },
  ];
  if (!(dashboard.pages || []).length) {
    places.unshift({ layout: dashboard.layout || [], where: { root: true } });
  }
  const place = places.find((p) => p.layout.some((i) => i && i.uuid === uuid));
  if (!place) return null;
  const raw = place.layout.find((i) => i && i.uuid === uuid);
  const copy = { ...raw };
  delete copy.api;
  delete copy.componentData;
  return {
    workspace: { ...dashboard, layout: place.layout },
    item: {
      ...(LayoutModel(copy, place.layout, dashboard.id) || copy),
      uuid: raw.uuid,
    },
    where: place.where,
  };
}

/** The dashboard with one page's (or the sidebar's) layout replaced. */
export function withPlaceLayout(dashboard, where, pageWorkspace) {
  if (!dashboard || !where || !pageWorkspace) return dashboard;
  const layout = pageWorkspace.layout || [];
  const next = {
    ...dashboard,
    selectedProviders:
      pageWorkspace.selectedProviders ?? dashboard.selectedProviders,
  };
  if (where.sidebar) return { ...next, sidebarLayout: layout };
  if (where.root) return { ...next, layout };
  next.pages = (dashboard.pages || []).map((p) =>
    p.id === where.pageId ? { ...p, layout } : p,
  );
  if (String(dashboard.activePageId) === String(where.pageId)) {
    next.layout = layout;
  }
  return next;
}

/**
 * The window's one line under the widget's name: what kind of widget it is
 * and its package ("Bot results · @dash/bots", the DASH-332 board). The
 * kind is its name with no title set on this copy; either part is left out
 * when there's nothing to show.
 */
export function widgetSheetStatus(item, config) {
  if (!item) return null;
  const kind = pickWidgetDisplayName(
    { component: item.component },
    config ? { ...config, userConfig: undefined } : config,
  );
  const parts = [kind, widgetPackageLabel(item.component)].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

// The board's window: 720 × 600, less on a small screen, 48px from the
// top (the board's overlay), not centred.
const WINDOW_WIDTH = "w-[min(720px,calc(100vw-32px))] self-start mt-12";
const WINDOW_HEIGHT = "h-[min(600px,calc(100vh-96px))]";

/**
 * WidgetSheet — a widget's settings, the widget's ⋯ › Settings or Events
 * (DASH-314; a window over the dashboard since DASH-332, the screen map's
 * Widget Settings board). Its name, what kind of widget it is and its
 * package, and ✕; then two tabs — Settings (what you set on it: its
 * settings, connections, schedule…) and Events (what it sends and to whom,
 * what it listens for, its broken links, and All listeners on this
 * dashboard) — and a footer with its unsaved changes, Discard and Save.
 * Changes wait for Save; Save writes the dashboard (`onSave(nextDashboard)`).
 * ✕, Escape or a click outside closes it.
 */
export const WidgetSheet = ({
  dashboard,
  uuid,
  tab: initialTab = "settings",
  tabRequest = 0,
  onClose,
  onSave,
  onOpenAllListeners = null,
}) => {
  const [tab, setTab] = useState(initialTab);
  // A new ⋯ › Settings / Events on the same widget switches the tab.
  const [seenRequest, setSeenRequest] = useState(tabRequest);
  if (tabRequest !== seenRequest) {
    setSeenRequest(tabRequest);
    setTab(initialTab);
  }
  const target = useMemo(
    () => widgetTarget(dashboard, uuid),
    [dashboard, uuid],
  );
  const draftRef = useRef(null);
  const [savedAt, setSavedAt] = useState(0);
  const pending = useMemo(() => createPendingSettings(), []);
  if (!target) return null;
  const config = ComponentManager.config(target.item.component, target.item);
  const name = pickWidgetDisplayName(target.item, config);

  const save = () => {
    const draft = draftRef.current;
    if (draft) onSave(withPlaceLayout(dashboard, target.where, draft));
    // Its notifications and schedule (kept outside the dashboard's file).
    for (const apply of pending.take()) {
      Promise.resolve()
        .then(apply)
        .catch(() => {});
    }
    draftRef.current = null;
    setSavedAt((n) => n + 1);
  };

  return (
    <SettingsModal
      isOpen
      setIsOpen={(open) => {
        if (!open) onClose();
      }}
      width={WINDOW_WIDTH}
      height={WINDOW_HEIGHT}
    >
      <SettingsModal.Title
        padding="px-5 py-4"
        title={name}
        status={widgetSheetStatus(target.item, config)}
        onClose={onClose}
      />
      <section
        aria-label={`${name} settings`}
        data-testid="widget-sheet"
        className="flex flex-col flex-1 min-h-0"
      >
        <div className="flex-shrink-0 px-5 pt-5">
          <Tabs3 value={tab} onValueChange={setTab}>
            <Tabs3.List>
              <Tabs3.Trigger value="settings">Settings</Tabs3.Trigger>
              <Tabs3.Trigger value="events">Events</Tabs3.Trigger>
            </Tabs3.List>
          </Tabs3>
        </div>
        <PendingSettingsContext.Provider value={pending}>
          <WidgetPanel
            key={uuid}
            item={target.item}
            workspace={target.workspace}
            name={name}
            only={tab === "events" ? "events" : "settings"}
            cancelTitle="Discard"
            onCommit={(ws) => {
              draftRef.current = ws;
            }}
            onSave={save}
            savedAt={savedAt}
            onOpenAllListeners={onOpenAllListeners}
          />
        </PendingSettingsContext.Provider>
      </section>
    </SettingsModal>
  );
};

export default WidgetSheet;
