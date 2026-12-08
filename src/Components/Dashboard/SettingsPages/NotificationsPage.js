import React, { useEffect, useMemo, useState } from "react";
import {
  Button3,
  Caption,
  Card,
  ListRow,
  PanelHeader,
  SearchInput,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import { ComponentManager } from "../../../ComponentManager";
import { pickWidgetDisplayName } from "../../../utils/widgetIdentity";
import { numberDuplicateLabels } from "../../../utils/numberDuplicateLabels";
import { NotificationsList } from "../ConfigLists";
import { SEARCH } from "../../Bots/SettingsPages/parts";

/**
 * Dashboard settings › Notifications (DASH-289; the old Notifications tab):
 * every widget on this dashboard that declares notifications, each in its
 * own box with a switch per kind, and Enable all / Disable all for the ones
 * the search shows. Switches are written right away through
 * `mainApi.notifications.setPreferences`, the same path as Settings ›
 * Notifications, so the two stay in step; nothing here waits for Save.
 *
 * While the dashboard is being edited, each widget opens in the edit panel
 * instead (NotificationsList, consolidation Phase 3P).
 */
export function NotificationsPage({ workspace, onEditInPanel = null }) {
  const t = useDashTokens();
  const [searchQuery, setSearchQuery] = useState("");
  // widgetUuid → { typeKey: bool }, from the main process, then updated
  // as switches flip.
  const [prefs, setPrefs] = useState({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!window.mainApi?.notifications?.getPreferences) {
      setLoaded(true);
      return () => {
        cancelled = true;
      };
    }
    window.mainApi.notifications.getPreferences().then((p) => {
      if (cancelled) return;
      setPrefs(p?.instances || {});
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Every widget in THIS dashboard that declares notifications, by title.
  const widgetInstances = useMemo(() => {
    const out = [];
    // A legacy dashboard's pages[0].layout is its layout (the same array),
    // so each widget is collected once: same stable id as forEachWidget.
    const seen = new Set();
    const visit = (item) => {
      if (!item) return;
      if (Array.isArray(item)) {
        item.forEach(visit);
        return;
      }
      if (item.component) {
        const idPart = item.uuidString || item.uuid || item.id;
        const stableId = idPart != null ? `${item.component}|${idPart}` : null;
        if (!(stableId && seen.has(stableId))) {
          if (stableId) seen.add(stableId);
          const config = ComponentManager.resolve(item.component, item);
          if (config?.notifications?.length > 0) {
            out.push({
              uuid: item.uuid || item.uuidString,
              title: pickWidgetDisplayName(item, config),
              package: config.package || "Other",
              // The scoped id and the layout id tell two of a kind apart
              // (and the search finds either).
              component: item.component,
              itemId: item.id,
              notifications: config.notifications,
            });
          }
        }
      }
      if (Array.isArray(item.children)) item.children.forEach(visit);
      if (Array.isArray(item.layout)) item.layout.forEach(visit);
      if (Array.isArray(item.items)) item.items.forEach(visit);
    };
    visit(workspace?.layout);
    if (Array.isArray(workspace?.pages)) {
      workspace.pages.forEach((p) => visit(p?.layout));
    }
    visit(workspace?.sidebarLayout);
    return numberDuplicateLabels(
      out.sort((a, b) =>
        String(a.title).localeCompare(String(b.title), undefined, {
          sensitivity: "base",
        }),
      ),
      "title",
    );
  }, [workspace]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return widgetInstances;
    return widgetInstances.filter((wi) => {
      const hay = [
        wi.title,
        wi.package,
        wi.component,
        wi.itemId != null ? `#${wi.itemId}` : "",
        ...wi.notifications.map((n) => `${n.key} ${n.displayName || ""}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [widgetInstances, searchQuery]);

  const isEnabled = (uuid, typeKey, defaultEnabled) => {
    const w = prefs[uuid];
    if (w && typeof w[typeKey] === "boolean") return w[typeKey];
    return !!defaultEnabled;
  };

  const setOne = (uuid, typeKey, value) => {
    setPrefs((prev) => ({
      ...prev,
      [uuid]: { ...(prev[uuid] || {}), [typeKey]: value },
    }));
    window.mainApi?.notifications?.setPreferences(uuid, {
      [typeKey]: value,
    });
  };

  const setAllVisible = (value) => {
    setPrefs((prev) => {
      const next = { ...prev };
      filtered.forEach((wi) => {
        const w = { ...(next[wi.uuid] || {}) };
        wi.notifications.forEach((n) => {
          w[n.key] = value;
        });
        next[wi.uuid] = w;
      });
      return next;
    });
    filtered.forEach((wi) => {
      const update = {};
      wi.notifications.forEach((n) => {
        update[n.key] = value;
      });
      window.mainApi?.notifications?.setPreferences(wi.uuid, update);
    });
  };

  if (onEditInPanel) {
    return (
      <NotificationsList
        widgets={widgetInstances}
        onEditInPanel={onEditInPanel}
      />
    );
  }
  if (!loaded) {
    return <span className={`text-sm ${t.muted}`}>Loading…</span>;
  }
  if (widgetInstances.length === 0) {
    return (
      <span className={`text-sm ${t.muted}`} data-testid="notifications-empty">
        No widget on this dashboard sends notifications.
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-testid="notifications-page">
      <div className="flex flex-row items-center gap-2">
        <div className="flex-1 min-w-0">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search widgets"
            ariaLabel="Search widgets"
            inputClassName={SEARCH}
          />
        </div>
        <span data-testid="bulk-notifications-enable-all">
          <Button3
            title="Enable all"
            size="sm"
            onClick={() => setAllVisible(true)}
          />
        </span>
        <span data-testid="bulk-notifications-disable-all">
          <Button3
            title="Disable all"
            size="sm"
            onClick={() => setAllVisible(false)}
          />
        </span>
      </div>
      {filtered.length === 0 ? (
        <span className={`text-sm ${t.muted}`}>No widget matches.</span>
      ) : null}
      {filtered.map((wi) => (
        <Card
          key={wi.uuid}
          variant="outline"
          padding="p-0"
          className="overflow-hidden"
          testId={`notifications-${wi.uuid}`}
        >
          <PanelHeader title={wi.title} className="py-3" />
          {wi.notifications.map((notif, i) => (
            <ListRow
              key={notif.key}
              className={`rounded-none px-3.5 ${i ? `border-t ${t.hairline}` : ""}`}
              title={notif.displayName || notif.key}
              meta={
                notif.description ? (
                  <Caption>{notif.description}</Caption>
                ) : null
              }
              control={
                <Switch
                  ariaLabel={`${wi.title}: ${notif.displayName || notif.key}`}
                  checked={isEnabled(wi.uuid, notif.key, notif.defaultEnabled)}
                  onChange={(value) => setOne(wi.uuid, notif.key, value)}
                />
              }
            />
          ))}
        </Card>
      ))}
    </div>
  );
}
