import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button3,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SelectInput,
} from "@trops/dash-react";
import { ComponentManager } from "../../../ComponentManager";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ListGroupLabel, ManageLayout } from "../../AppPages/ManageLayout";
import {
  PageDrafts,
  SettingsSection,
  SwitchRow,
  useDraft,
  useDraftPart,
} from "../AppSettingsPage";
import { readSettings, waysChanged } from "../../Messages/messageWays";
import {
  AllNotifications,
  flatMessages,
  isMessageKey,
  messagePatch,
  replyChanges,
} from "./AllNotifications";

/**
 * Settings › Notifications (DASH-305): a list page — every placed widget
 * that sends notifications, searchable and filtered by dashboard and
 * package, with "All notifications" (where Dash reaches you, what it tells
 * you and when: AllNotifications.js) pinned first. The picked one's switches are on the right, flat.
 * Every switch waits for the page's one Save.
 *
 * `mainApi.notifications.getPreferences/setPreferences/setGlobal` own the
 * persistence; this is the UI.
 */

const GLOBAL_KEY = "__global__";
const sortByName = (a, b) =>
  String(a).localeCompare(String(b), undefined, { sensitivity: "base" });
// A widget's switch in the draft: "uuid\u0000type".
const typeKey = (uuid, key) => `${uuid}\u0000${key}`;

export const NotificationsSection = ({ workspaces = [] }) => (
  <PageDrafts>
    <NotificationsBody workspaces={workspaces} />
  </PageDrafts>
);

const NotificationsBody = ({ workspaces }) => {
  const { muted, strong } = useConfigTokens();
  const [saved, setSaved] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState(GLOBAL_KEY);
  const [filterDashboard, setFilterDashboard] = useState("all");
  const [filterPackage, setFilterPackage] = useState("all");
  const api =
    typeof window !== "undefined" ? window.mainApi?.notifications : null;

  // Load preferences on mount, and again once a way is added.
  const load = useCallback(
    () =>
      Promise.resolve(api?.getPreferences?.())
        .catch(() => null)
        .then((prefs) => {
          const next = {
            globalEnabled: prefs?.globalEnabled !== false,
            doNotDisturb: !!prefs?.doNotDisturb,
            instances: prefs?.instances || {},
            messages: readSettings(prefs),
          };
          setSaved(next);
          return next;
        }),
    [api],
  );
  useEffect(() => {
    load();
  }, [load]);
  // Until the user's "ok" is read, the page looks for it.
  const almost = !!saved?.messages.ways.some(
    (w) => w.replies && !w.replies.user,
  );
  useEffect(() => {
    if (!almost) return undefined;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [almost, load]);

  // Every widget instance with notifications, alphabetized by title.
  // ComponentManager.resolve finds the scoped form of a legacy bare name.
  const widgetInstances = useMemo(() => {
    const out = [];
    workspaces.forEach((ws) => {
      flattenLayout(ws.layout).forEach((item) => {
        const config = ComponentManager.resolve(item.component, item);
        if (config?.notifications?.length > 0) {
          out.push({
            uuid: item.uuid || item.uuidString,
            componentName: item.component,
            title:
              item.userPrefs?.title || config.displayName || item.component,
            workspaceName: ws.name || ws.id,
            notifications: config.notifications,
            package: config.package || "Other",
          });
        }
      });
    });
    return out.sort((a, b) => sortByName(a.title, b.title));
  }, [workspaces]);

  // The filters' options, alphabetical so they don't shuffle.
  const dashboardOptions = useMemo(
    () =>
      [
        ...new Set(widgetInstances.map((w) => w.workspaceName).filter(Boolean)),
      ].sort(sortByName),
    [widgetInstances],
  );
  const packageOptions = useMemo(
    () =>
      [...new Set(widgetInstances.map((w) => w.package).filter(Boolean))].sort(
        sortByName,
      ),
    [widgetInstances],
  );
  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    filterDashboard !== "all" ||
    filterPackage !== "all";
  const clearFilters = () => {
    setSearchQuery("");
    setFilterDashboard("all");
    setFilterPackage("all");
  };

  // Search + dashboard + package, together.
  const filteredInstances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return widgetInstances.filter((wi) => {
      if (filterDashboard !== "all" && wi.workspaceName !== filterDashboard)
        return false;
      if (filterPackage !== "all" && wi.package !== filterPackage) return false;
      if (!q) return true;
      return [wi.title, wi.package, wi.workspaceName, wi.componentName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [widgetInstances, searchQuery, filterDashboard, filterPackage]);

  // What's saved, flat: the two global switches and each widget's types.
  const savedFlat = useMemo(() => {
    if (!saved) return {};
    const flat = {
      globalEnabled: saved.globalEnabled,
      doNotDisturb: saved.doNotDisturb,
      ...flatMessages(saved.messages),
    };
    widgetInstances.forEach((wi) => {
      wi.notifications.forEach((n) => {
        const pref = saved.instances[wi.uuid];
        flat[typeKey(wi.uuid, n.key)] =
          pref && typeof pref[n.key] === "boolean"
            ? pref[n.key]
            : !!n.defaultEnabled;
      });
    });
    return flat;
  }, [saved, widgetInstances]);
  const draft = useDraft(savedFlat);
  const v = draft.value;

  useDraftPart("notifications", {
    dirty: draft.dirty,
    discard: draft.reset,
    save: async () => {
      const changes = draft.changes;
      const global = {};
      const perWidget = {};
      Object.keys(changes).forEach((k) => {
        if (k === "globalEnabled" || k === "doNotDisturb") {
          global[k] = changes[k];
          return;
        }
        if (isMessageKey(k)) return;
        const [uuid, key] = k.split("\u0000");
        perWidget[uuid] = { ...(perWidget[uuid] || {}), [key]: changes[k] };
      });
      if (Object.keys(changes).some(isMessageKey)) {
        // The ways as they are now: one may have been added elsewhere.
        const { messages } = await load();
        Object.assign(global, messagePatch(changes, v, messages.ways));
      }
      if (Object.keys(global).length) await api?.setGlobal?.(global);
      for (const uuid of Object.keys(perWidget)) {
        await api?.setPreferences?.(uuid, perWidget[uuid]);
      }
      setSaved((prev) => {
        const instances = { ...prev.instances };
        Object.keys(perWidget).forEach((uuid) => {
          instances[uuid] = { ...(instances[uuid] || {}), ...perWidget[uuid] };
        });
        return {
          ...prev,
          ...global,
          instances,
          messages: { ...prev.messages, ...global },
        };
      });
      // Turning replies on sends a message there first; one that can't be
      // answered stays unsaved, with why.
      const replies = replyChanges(changes);
      for (const { id, on } of replies) {
        const r = await window.mainApi?.bots?.setMessageReplies?.(id, on);
        if (r?.error) {
          await load();
          throw new Error(r.error);
        }
      }
      if (replies.length) await load();
      waysChanged();
      draft.reset();
    },
  });

  if (!saved) {
    return (
      <div className={`flex-1 px-7 pt-5 text-sm ${muted}`}>
        Loading notification preferences…
      </div>
    );
  }

  const meta = (wi) =>
    `${wi.package}${wi.workspaceName ? ` · ${wi.workspaceName}` : ""}`;

  // ── List ──────────────────────────────────────────────────────────
  const list = (
    <>
      <ListRow
        size="sm"
        icon={
          <FontAwesomeIcon
            icon={v.globalEnabled ? "bell" : "bell-slash"}
            className="h-3.5 w-3.5"
          />
        }
        title="All notifications"
        meta="Where, what and when"
        selected={selectedKey === GLOBAL_KEY}
        onClick={() => setSelectedKey(GLOBAL_KEY)}
        testId="notifications-row-global"
      />
      <div className="flex-shrink-0 pt-2">
        <ListGroupLabel
          text={
            hasActiveFilters
              ? `Widgets · ${filteredInstances.length} of ${widgetInstances.length}`
              : `Widgets · ${widgetInstances.length}`
          }
        />
      </div>
      {widgetInstances.length === 0 ? (
        <span className={`text-sm px-2 ${muted}`}>
          No widgets with notifications yet. Widgets that send them show here.
        </span>
      ) : filteredInstances.length === 0 ? (
        <span className={`text-sm px-2 ${muted}`}>No widgets match.</span>
      ) : null}
      {filteredInstances.map((wi) => (
        <ListRow
          key={wi.uuid}
          size="sm"
          icon={<FontAwesomeIcon icon="bell" className="h-3.5 w-3.5" />}
          title={wi.title}
          meta={meta(wi)}
          selected={selectedKey === wi.uuid}
          onClick={() => setSelectedKey(wi.uuid)}
          testId={`notifications-row-${wi.uuid}`}
        />
      ))}
    </>
  );

  const toolbar = (
    <div className="flex flex-col gap-2">
      <SearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search widgets"
      />
      <div className="flex flex-col gap-2">
        <SelectInput
          ariaLabel="Dashboard"
          value={filterDashboard}
          onChange={setFilterDashboard}
          options={[
            { value: "all", label: "All Dashboards" },
            ...dashboardOptions.map((d) => ({ value: d, label: d })),
          ]}
        />
        <SelectInput
          ariaLabel="Package"
          value={filterPackage}
          onChange={setFilterPackage}
          options={[
            { value: "all", label: "All Packages" },
            ...packageOptions.map((p) => ({ value: p, label: p })),
          ]}
        />
      </div>
      {hasActiveFilters ? (
        <div className="flex flex-row">
          <Button3 title="Clear" size="sm" onClick={clearFilters} />
        </div>
      ) : null}
    </div>
  );

  // ── Detail ────────────────────────────────────────────────────────
  const wi =
    selectedKey === GLOBAL_KEY
      ? null
      : widgetInstances.find((w) => w.uuid === selectedKey);
  const detail =
    selectedKey === GLOBAL_KEY || !wi ? (
      <AllNotifications
        settings={saved.messages}
        draft={draft}
        onAdded={load}
      />
    ) : (
      <>
        <div className="flex flex-col gap-0.5 pb-4">
          <h1 className={`text-xl font-semibold ${strong}`}>{wi.title}</h1>
          <span className={`text-sm ${muted}`}>{meta(wi)}</span>
        </div>
        <SettingsSection title="Notifications">
          <div className="flex flex-col">
            {wi.notifications.map((n) => (
              <SwitchRow
                key={n.key}
                label={n.displayName}
                description={n.description || null}
                checked={v[typeKey(wi.uuid, n.key)]}
                onChange={(on) => draft.set(typeKey(wi.uuid, n.key), on)}
              />
            ))}
          </div>
        </SettingsSection>
      </>
    );

  return (
    <ManageLayout
      layout="columns"
      testId="notifications-page"
      heading="Notifications"
      toolbar={toolbar}
      listLabel="Notifications"
      list={list}
      detailLabel="Notification settings"
      detailTestId="notifications-detail"
      detail={detail}
    />
  );
};

/** Every leaf item of a layout tree. */
function flattenLayout(layout) {
  if (!layout) return [];
  const items = [];
  if (Array.isArray(layout)) {
    layout.forEach((item) => items.push(...flattenLayout(item)));
  } else if (typeof layout === "object") {
    if (layout.children) {
      layout.children.forEach((child) => items.push(...flattenLayout(child)));
    }
    if (layout.component) items.push(layout);
  }
  return items;
}

export default NotificationsSection;
