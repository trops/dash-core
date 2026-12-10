import React, { useContext, useMemo, useRef, useState } from "react";
import {
  ButtonIcon3,
  Tabs3,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { LayoutModel } from "../../Models";
import { ComponentManager } from "../../ComponentManager";
import { pickWidgetDisplayName } from "../../utils/widgetIdentity";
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
 * WidgetSheet — a widget's settings on the dashboard, beside it (DASH-314,
 * the WidgetMenu board): the widget's ⋯ › Settings or Events opens it. Its
 * name and ✕, then two tabs — Settings (what you set on it: its settings,
 * connections, schedule…) and Events (what it sends and to whom, what it
 * listens for, its broken links, and All listeners on this dashboard) —
 * and a footer with its unsaved changes, Discard and Save. Changes wait for
 * Save; Save writes the dashboard (`onSave(nextDashboard)`). The dashboard
 * stays in view and usable beside it.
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
  const { currentTheme = {} } = useContext(ThemeContext) || {};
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
  const name = pickWidgetDisplayName(
    target.item,
    ComponentManager.config(target.item.component, target.item),
  );
  const hairline = `${currentTheme["border-neutral-dark"] || ""} dr-role-hairline`;
  // An opaque panel (the theme's Panel), so nothing shows through it in
  // either light or dark.
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  const surface = `${panel.backgroundColor || ""} ${panel.textColor || ""}`;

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
    <aside
      aria-label={`${name} settings`}
      data-testid="widget-sheet"
      // Over the dashboard's right side, as the board draws it: the
      // dashboard keeps its size and stays usable to the left.
      className={`fixed top-0 right-0 bottom-0 z-40 flex flex-col min-h-0 border-l shadow-2xl ${hairline} ${surface}`}
      style={{ width: "min(520px, 100%)" }}
    >
      <div className={`flex flex-col gap-2.5 px-5 py-4 border-b ${hairline}`}>
        <div className="flex flex-row items-center justify-between gap-2">
          <span className="dr-heading text-lg font-semibold truncate">
            {name}
          </span>
          <ButtonIcon3
            icon="xmark"
            ariaLabel="Close"
            className="h-8 w-9"
            onClick={onClose}
          />
        </div>
        <Tabs3
          value={tab}
          onValueChange={setTab}
          backgroundColor="bg-transparent"
          className="border-0"
        >
          <Tabs3.List className="w-full grid grid-cols-2">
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
    </aside>
  );
};

export default WidgetSheet;
