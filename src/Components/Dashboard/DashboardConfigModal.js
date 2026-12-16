import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Button2,
  ConfirmationModal,
  Modal,
  PageHead,
  SettingsModal,
  Sidebar,
  ThemeContext,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import {
  getAllProviderBindings,
  groupByProviderType,
} from "../../utils/providerResolution";
import {
  getEmitters,
  getReceivers,
  getCurrentWiring,
  getOrphanedListeners,
  formatEventString,
} from "../../utils/listenerResolution";
import { WidgetsTab } from "./WidgetsTab";
import { useBotEmitters } from "../Settings/details/useBotEmitters";
import { PermissionsTab } from "./PermissionsTab";
import { TeamPage } from "./SettingsPages/TeamPage";
import { numberDuplicateLabels } from "../../utils/numberDuplicateLabels";
import { changesText } from "../Bots/SettingsPages/pages";
import {
  IMMEDIATE_PAGES,
  dashboardPageText,
  dashboardPages,
  initialDashboardPage,
  realProviderChanges,
  stagedChangeCount,
} from "./SettingsPages/pages";
import { sameWiringEntry } from "./SettingsPages/eventWiring";
import { ListenersPage } from "./SettingsPages/ListenersPage";
import { ProvidersPage } from "./SettingsPages/ProvidersPage";
import { NotificationsPage } from "./SettingsPages/NotificationsPage";
import {
  GeneralPage,
  generalChanges,
  generalValues,
} from "./SettingsPages/GeneralPage";
import {
  DependenciesPage,
  dashboardDependencies,
} from "./SettingsPages/DependenciesPage";
import {
  NO_TRIGGERS,
  eventTypeOf,
  saveTriggers,
  stageTrigger,
  triggerChanges,
  triggerFor,
  triggerOn,
  useWorkflowEntry,
} from "./SettingsPages/workflowListeners";

// The screen map's Dashboard settings window (DASH-333): 1160 × 844 at
// most, 20px from the top (the stories' overlay), not centred.
const WINDOW_WIDTH = "w-[min(1160px,calc(100vw-32px))] self-start mt-5";
const WINDOW_HEIGHT = "h-[min(844px,calc(100vh-56px))]";
const NO_LISTENERS = { adds: [], removes: [] };
const LISTENERS_VIEW = {
  picked: null,
  query: "",
  allEvents: false,
  allListeners: false,
};

/**
 * DashboardConfigModal — Dashboard settings (DASH-289, the Dashboard
 * settings mockup; the screen map's Dashboard settings, DASH-333): a
 * SettingsModal window with a menu of pages — General, Widgets,
 * Connections (key "providers"), Wiring (key "listeners"), Notifications,
 * Permissions, Dependencies, Team — one page at a time, each with its
 * heading, and a footer with its unsaved changes, Discard and Save.
 *
 * General, Connections, Wiring and Widgets changes are staged here, so
 * they wait across pages and are saved together in one call,
 * `onSaveAll({ bindings, listeners, prefs, general })`: the host applies
 * them to one workspace in turn
 * (applyDashboardSettings), so no kind overwrites another. Without it,
 * the older per-kind callbacks are called. Save closes the window.
 * Notifications (outside editing) and Permissions write as they change.
 * Team (DASH-334, TeamPage) stages its shared values and budget for the
 * same Save; its team skills apply right away. Closing (✕, Escape, outside click) with
 * unsaved changes asks first.
 *
 * Opens on install when a required provider is still missing (the
 * dashboard's banner), from the edit panel and from the Dashboards page.
 * While the dashboard is being edited (`onEditInPanel`), one widget's
 * notifications and settings are edited in the edit panel, and what's
 * saved here joins the dashboard's unsaved edits.
 *
 * @param {boolean} isOpen
 * @param {(open: boolean) => void} setIsOpen
 * @param {object} workspace  the dashboard (layout/pages/sidebarLayout/…)
 * @param {object|Array} appProviders  a map by provider name, or an array;
 *   each has { type, isDefaultForType }
 * @param {boolean} [providersLoaded]  an empty provider list then means
 *   none, so a binding to a deleted provider counts as missing
 * @param {(componentName) => Array} getWidgetRequirements  a widget's
 *   `providers: [...]`
 * @param {(componentName) => object|null} [getWidgetConfig]  a widget's
 *   ComponentManager entry (events, eventHandlers, userConfig…)
 * @param {(changes: { bindings: Array<{widgetId, providerType,
 *   providerName}>, listeners: {adds: Array, removes: Array},
 *   prefs: Array<{widgetId, key, value}> }) => void} [onSaveAll]
 *   every staged change in one call (preferred)
 * @param {(changes: Array<{widgetId, providerType, providerName}>) => void} onSaveBindings
 * @param {(changes: {adds: Array, removes: Array}) => void} onSaveListeners
 *   each entry `{ receiverItemId, receiverComponent, handlerName,
 *   sourceComponent, sourceItemId, eventName }`
 * @param {(changes: Array<{widgetId, key, value}>) => void} [onSaveUserPrefs]
 * @param {() => void} [onSkip]  "Skip for now" while a required provider is
 *   missing: closes and hides the dashboard's banner for this session
 * @param {string} [initialTab]  the page to open on ("general",
 *   "providers" …)
 * @param {Array} [menuItems]  the folders (General's Folder)
 * @param {object} [themes]  the app's themes by key (General's Theme)
 * @param {boolean} [scrollableEnabled]  the shown page's Scrollable
 * @param {string} [activePageId]  the page General's Scrollable sets
 * @param {string} [initialProviderType]  the service its Providers page
 *   shows first (Settings › Providers' Used by, DASH-342)
 * @param {() => void} [onOpenBotsView]  the Team page's "Open workflow"
 * @param {object[]} [workspaces]  every dashboard (the Team page's bot
 *   window lists where a bot is used)
 * @param {(target) => void} [onEditInPanel]  while editing: hand one widget
 *   to the edit panel ({ uuid?, component?, itemId?, section? })
 */
/**
 * Where an outside link opens Dashboard settings (Settings › Providers'
 * Used by › Open, DASH-342): its page and the service its Providers page
 * shows first. DashboardStage sets it before it opens the window; the
 * window takes it once, when it opens.
 */
export const configLink = { tab: null, providerType: null };

export const DashboardConfigModal = ({
  isOpen,
  setIsOpen,
  workspace,
  appProviders,
  providersLoaded,
  getWidgetRequirements,
  getWidgetConfig = null,
  onSaveBindings,
  onSaveListeners,
  onSaveUserPrefs = null,
  onSaveAll = null,
  onSkip = null,
  initialTab = "providers",
  initialProviderType = null,
  onOpenBotsView = null,
  workspaces = undefined,
  onEditInPanel = null,
  menuItems = [],
  themes = {},
  scrollableEnabled = false,
  activePageId = null,
}) => {
  if (!isOpen) return null;
  return (
    <DashboardSettingsWindow
      setIsOpen={setIsOpen}
      workspace={workspace}
      appProviders={appProviders}
      providersLoaded={providersLoaded}
      getWidgetRequirements={getWidgetRequirements}
      getWidgetConfig={getWidgetConfig}
      onSaveBindings={onSaveBindings}
      onSaveListeners={onSaveListeners}
      onSaveUserPrefs={onSaveUserPrefs}
      onSaveAll={onSaveAll}
      onSkip={onSkip}
      initialTab={initialTab}
      initialProviderType={initialProviderType}
      onOpenBotsView={onOpenBotsView}
      workspaces={workspaces}
      onEditInPanel={onEditInPanel}
      menuItems={menuItems}
      themes={themes}
      scrollableEnabled={scrollableEnabled}
      activePageId={activePageId}
    />
  );
};

// Mounted while open, so each opening starts on its page with nothing
// staged.
function DashboardSettingsWindow({
  setIsOpen,
  workspace,
  appProviders,
  providersLoaded,
  getWidgetRequirements,
  getWidgetConfig,
  onSaveBindings,
  onSaveListeners,
  onSaveUserPrefs,
  onSaveAll,
  onSkip,
  initialTab,
  initialProviderType,
  onOpenBotsView,
  workspaces,
  onEditInPanel,
  menuItems,
  themes,
  scrollableEnabled,
  activePageId,
}) {
  const t = useDashTokens();
  const statusTokens = useStatusTokens();
  const { themeVariant } = useContext(ThemeContext) || {};
  const [page, setPage] = useState(() => initialDashboardPage(initialTab));
  // A link's service (configLink), taken once as the window opens.
  const [linkType] = useState(() => {
    const type = initialProviderType || configLink.providerType;
    configLink.tab = null;
    configLink.providerType = null;
    return type || null;
  });
  // "close" | "skip" waiting on "Discard unsaved changes?".
  const [leaveTo, setLeaveTo] = useState(null);
  // The Listeners page's picked event, search and "Show more", kept here so
  // switching pages doesn't lose them.
  const [listenersView, setListenersView] = useState(LISTENERS_VIEW);

  // Staged provider choices: widgetId → { [providerType]: providerName }.
  const [staged, setStaged] = useState({});
  // Staged listener changes: { adds, removes }, each entry
  // { receiverItemId, receiverComponent, handlerName, sourceComponent,
  //   sourceItemId, eventName, raw? }.
  const [stagedListeners, setStagedListeners] = useState(NO_LISTENERS);
  // Staged widget settings: widgetId → { [fieldKey]: value }.
  const [stagedPrefs, setStagedPrefs] = useState({});
  // General (DASH-333): staged name, folder, theme and layout switches.
  const [stagedGeneral, setStagedGeneral] = useState({});
  const savedGeneral = useMemo(
    () =>
      generalValues(workspace, {
        scrollable: scrollableEnabled,
        menuItems,
      }),
    [workspace, scrollableEnabled, menuItems],
  );
  const realGeneral = useMemo(
    () => generalChanges(savedGeneral, stagedGeneral),
    [savedGeneral, stagedGeneral],
  );
  // The workflow as a listener (DASH-316): its first bot's staged triggers.
  const flow = useWorkflowEntry(workspace);
  const [stagedTriggers, setStagedTriggers] = useState(NO_TRIGGERS);
  const workflowListener = flow.entry
    ? {
        name: flow.name,
        offers: (e) => !!triggerFor(e, workspace),
        isOn: (e) => triggerOn(flow.entry, stagedTriggers, eventTypeOf(e)),
        flip: (e) => {
          const sub = triggerFor(e, workspace);
          if (!sub) return;
          setStagedTriggers((prev) =>
            stageTrigger(
              prev,
              flow.entry,
              sub,
              !triggerOn(flow.entry, prev, sub.eventType),
            ),
          );
        },
      }
    : null;

  const bindings = useMemo(
    () =>
      getAllProviderBindings({
        workspace,
        appProviders,
        providersLoaded,
        getWidgetRequirements,
      }),
    [workspace, appProviders, providersLoaded, getWidgetRequirements],
  );
  // The staged choices shown as if saved.
  const effectiveBindings = useMemo(
    () =>
      bindings.map((b) => {
        const override = staged[b.widgetId]?.[b.providerType];
        if (override !== undefined) {
          return {
            ...b,
            resolvedProviderName: override || null,
            staged: true,
          };
        }
        return b;
      }),
    [bindings, staged],
  );
  const grouped = useMemo(
    () => groupByProviderType(effectiveBindings),
    [effectiveBindings],
  );
  // Provider options per type, from the app's providers.
  const providersByType = useMemo(() => {
    const byType = new Map();
    const push = (name, data) => {
      if (!data?.type) return;
      if (!byType.has(data.type)) byType.set(data.type, []);
      byType.get(data.type).push({
        name,
        isDefaultForType: !!data.isDefaultForType,
      });
    };
    if (!appProviders) return byType;
    if (Array.isArray(appProviders)) {
      for (const p of appProviders) push(p?.name, p);
    } else {
      for (const [name, data] of Object.entries(appProviders)) push(name, data);
    }
    return byType;
  }, [appProviders]);
  const missing = (list) =>
    list.filter((b) => b.required && !b.resolvedProviderName).length;
  const unresolvedCount = missing(effectiveBindings);
  // As saved: "Skip for now" is for a dashboard that opened needing one.
  const savedUnresolved = missing(bindings);

  const dependencies = useMemo(
    () => dashboardDependencies(workspace),
    [workspace],
  );

  // Listeners: who sends what (widgets and this dashboard's bots), who
  // listens, the saved wiring and what's stale.
  const wConfig = useMemo(
    () =>
      typeof getWidgetConfig === "function" ? getWidgetConfig : () => null,
    [getWidgetConfig],
  );
  // Null until loaded, so bot wiring isn't judged before the bots are known.
  const botEmitters = useBotEmitters(workspace ? workspace.id : null, true);
  const emitters = useMemo(
    () =>
      numberDuplicateLabels(
        [...getEmitters(workspace, wConfig), ...(botEmitters || [])],
        "label",
      ),
    [workspace, wConfig, botEmitters],
  );
  const receivers = useMemo(
    () => numberDuplicateLabels(getReceivers(workspace, wConfig), "label"),
    [workspace, wConfig],
  );
  const persistedWiring = useMemo(
    () => getCurrentWiring(workspace),
    [workspace],
  );
  const orphans = useMemo(
    () => getOrphanedListeners(workspace, wConfig, botEmitters),
    [workspace, wConfig, botEmitters],
  );
  // The saved wiring with the staged removes and adds applied, each stale
  // entry marked.
  const effectiveWiring = useMemo(() => {
    let next = persistedWiring.filter(
      (w) => !stagedListeners.removes.some((r) => sameWiringEntry(r, w)),
    );
    for (const a of stagedListeners.adds) {
      if (!next.some((w) => sameWiringEntry(w, a))) {
        next = [
          ...next,
          {
            ...a,
            raw: formatEventString(
              a.sourceComponent,
              a.sourceItemId,
              a.eventName,
            ),
          },
        ];
      }
    }
    if (orphans.length === 0) return next;
    return next.map((w) => {
      const o = orphans.find((x) => sameWiringEntry(x, w));
      return o ? { ...w, isOrphan: true, orphanReason: o.reason } : w;
    });
  }, [persistedWiring, stagedListeners, orphans]);
  // Stale wiring not yet staged for removal: the Listeners menu item's dot.
  const staleLeft = orphans.filter(
    (o) => !stagedListeners.removes.some((r) => sameWiringEntry(r, o)),
  ).length;

  // A staged choice that matches what a widget already uses isn't a
  // change ("Every widget" stages every row; only the differing ones count
  // and are saved).
  const realStaged = useMemo(
    () => realProviderChanges(staged, bindings),
    [staged, bindings],
  );
  // The Team page (DASH-334): kept mounted once opened, so what it stages
  // waits across pages; its count joins the footer's.
  const [teamOpened, setTeamOpened] = useState(false);
  useEffect(() => {
    if (page === "team") setTeamOpened(true);
  }, [page]);
  const teamSeen = teamOpened || page === "team";
  const teamSave = useRef(null);
  const [teamChanges, setTeamChanges] = useState(0);
  const changes =
    stagedChangeCount(realStaged, stagedListeners, stagedPrefs) +
    triggerChanges(stagedTriggers) +
    Object.keys(realGeneral).length +
    teamChanges;
  const dirty = changes > 0;

  function stagePrefField(widgetId, key, value) {
    setStagedPrefs((prev) => ({
      ...prev,
      [widgetId]: { ...(prev[widgetId] || {}), [key]: value },
    }));
  }

  function stagePrefFieldForAll(targetWidgets, key, value) {
    setStagedPrefs((prev) => {
      const next = { ...prev };
      for (const w of targetWidgets) {
        next[w.id] = { ...(next[w.id] || {}), [key]: value };
      }
      return next;
    });
  }

  function stageBinding(widgetId, providerType, providerName) {
    setStaged((prev) => {
      const next = { ...prev };
      const wid = next[widgetId] ? { ...next[widgetId] } : {};
      wid[providerType] = providerName || "";
      next[widgetId] = wid;
      return next;
    });
  }

  // "Every widget": every widget of this provider type gets the provider,
  // whatever it had; a widget's own choice is made after, in its row.
  function stageBulk(providerType, providerName) {
    const affected = effectiveBindings.filter(
      (b) => b.providerType === providerType,
    );
    setStaged((prev) => {
      const next = { ...prev };
      for (const b of affected) {
        if (!b.widgetId) continue;
        next[b.widgetId] = {
          ...(next[b.widgetId] || {}),
          [providerType]: providerName || "",
        };
      }
      return next;
    });
  }

  // Listener edits queue up until Save. Ticking what's staged the other
  // way cancels it instead of queueing both, so the diff stays minimal.
  const stageListenerAdd = (entry) => {
    setStagedListeners((prev) => {
      const removeIdx = prev.removes.findIndex((r) =>
        sameWiringEntry(r, entry),
      );
      if (removeIdx >= 0) {
        return {
          adds: prev.adds,
          removes: prev.removes.filter((_, i) => i !== removeIdx),
        };
      }
      if (prev.adds.some((a) => sameWiringEntry(a, entry))) return prev;
      return { adds: [...prev.adds, entry], removes: prev.removes };
    });
  };
  const stageListenerRemove = (entry) => {
    setStagedListeners((prev) => {
      const addIdx = prev.adds.findIndex((a) => sameWiringEntry(a, entry));
      if (addIdx >= 0) {
        return {
          adds: prev.adds.filter((_, i) => i !== addIdx),
          removes: prev.removes,
        };
      }
      if (prev.removes.some((r) => sameWiringEntry(r, entry))) return prev;
      return { adds: prev.adds, removes: [...prev.removes, entry] };
    });
  };

  function discard() {
    setStaged({});
    setStagedListeners(NO_LISTENERS);
    setStagedPrefs({});
    setStagedGeneral({});
    setStagedTriggers(NO_TRIGGERS);
    if (teamSave.current) teamSave.current.discard();
  }

  // The Team page's shared values and budget first: one that doesn't save
  // keeps the window open on Team with its error.
  async function handleSave() {
    if (teamChanges > 0 && teamSave.current) {
      const ok = await teamSave.current.save();
      if (!ok) {
        setPage("team");
        return;
      }
    }
    saveStaged();
  }

  function saveStaged() {
    if (flow.entry && triggerChanges(stagedTriggers))
      Promise.resolve(saveTriggers(flow.entry, stagedTriggers)).catch(() => {});
    const bindingChanges = [];
    for (const [widgetId, byType] of Object.entries(realStaged)) {
      for (const [providerType, providerName] of Object.entries(byType)) {
        bindingChanges.push({
          widgetId,
          providerType,
          providerName: providerName || null,
        });
      }
    }
    const prefChanges = [];
    for (const [widgetId, fields] of Object.entries(stagedPrefs)) {
      for (const [key, value] of Object.entries(fields)) {
        prefChanges.push({ widgetId, key, value });
      }
    }
    const hasListeners =
      stagedListeners.adds.length > 0 || stagedListeners.removes.length > 0;
    const hasGeneral = Object.keys(realGeneral).length > 0;
    if (typeof onSaveAll === "function") {
      // One call: the host applies every kind to the same workspace.
      if (
        bindingChanges.length ||
        hasListeners ||
        prefChanges.length ||
        hasGeneral
      ) {
        onSaveAll({
          bindings: bindingChanges,
          listeners: stagedListeners,
          prefs: prefChanges,
          ...(hasGeneral
            ? { general: { ...realGeneral, pageId: activePageId } }
            : {}),
        });
      }
    } else {
      if (bindingChanges.length > 0 && typeof onSaveBindings === "function") {
        onSaveBindings(bindingChanges);
      }
      if (hasListeners && typeof onSaveListeners === "function") {
        onSaveListeners(stagedListeners);
      }
      if (prefChanges.length > 0 && typeof onSaveUserPrefs === "function") {
        onSaveUserPrefs(prefChanges);
      }
    }
    discard();
    setIsOpen(false);
  }

  // Edit in panel keeps what was changed here (as unsaved dashboard
  // changes), closes this and selects the widget.
  function handleEditInPanel(target) {
    handleSave();
    if (onEditInPanel) onEditInPanel(target);
  }

  function leave(to) {
    if (to === "skip" && typeof onSkip === "function") onSkip();
    discard();
    setIsOpen(false);
  }
  // ✕, Escape, a click outside, or Skip for now: asks first when there's
  // something unsaved.
  function requestLeave(to) {
    if (dirty) setLeaveTo(to);
    else leave(to);
  }

  const name = (workspace && workspace.name) || "Dashboard";
  // The board's page head is its title alone (DASH-316).
  const [title] = dashboardPageText(page);
  const items = dashboardPages("");
  const attention = {
    providers: unresolvedCount > 0,
    listeners: staleLeft > 0,
    dependencies: dependencies.some((d) => d.packageLabel === "(unknown)"),
  };
  // While editing, notifications are handed to the edit panel (and wait
  // for the dashboard's Save) instead of switched here.
  const immediate =
    IMMEDIATE_PAGES.includes(page) &&
    !(page === "notifications" && onEditInPanel);
  const footNote = immediate
    ? "Changes on this page apply right away."
    : onEditInPanel
      ? "Saved with your dashboard edits; Cancel there undoes them."
      : null;
  const scrollbar = `overflow-y-auto scrollbar scrollbar-thin scrollbar-track-transparent ${themeVariant === "light" ? "scrollbar-thumb-gray-300" : "scrollbar-thumb-gray-700"}`;

  const body = {
    general: (
      <GeneralPage
        values={{ ...savedGeneral, ...stagedGeneral }}
        menuItems={menuItems}
        themes={themes}
        onChange={(patch) =>
          setStagedGeneral((prev) => ({ ...prev, ...patch }))
        }
      />
    ),
    providers: (
      <ProvidersPage
        initialType={linkType}
        grouped={grouped}
        providersByType={providersByType}
        onBulk={stageBulk}
        onPerWidget={stageBinding}
      />
    ),
    listeners: (
      <ListenersPage
        emitters={emitters}
        receivers={receivers}
        wiring={effectiveWiring}
        persisted={persistedWiring}
        orphans={orphans}
        onAdd={stageListenerAdd}
        onRemove={stageListenerRemove}
        view={listenersView}
        onViewChange={(patch) =>
          setListenersView((prev) => ({ ...prev, ...patch }))
        }
        workflow={workflowListener}
      />
    ),
    notifications: (
      <NotificationsPage
        workspace={workspace}
        onEditInPanel={onEditInPanel ? handleEditInPanel : null}
      />
    ),
    widgets: (
      <WidgetsTab
        workspace={workspace}
        getWidgetConfig={getWidgetConfig}
        stagedPrefs={stagedPrefs}
        stagePrefField={stagePrefField}
        stagePrefFieldForAll={stagePrefFieldForAll}
        onEditInPanel={onEditInPanel ? handleEditInPanel : null}
      />
    ),
    permissions: <PermissionsTab workspace={workspace} />,
    dependencies: <DependenciesPage dependencies={dependencies} />,
    // Team is drawn below, kept mounted once opened.
    team: null,
  }[page];

  return (
    <Modal
      isOpen
      setIsOpen={(open) => {
        if (!open) requestLeave("close");
      }}
      width={WINDOW_WIDTH}
      height={WINDOW_HEIGHT}
    >
      <div
        className="flex flex-col h-full w-full"
        data-testid="dashboard-settings"
      >
        <SettingsModal inline>
          <SettingsModal.Title
            closeIconSize="h-[13px] w-[13px]"
            title={`${name} settings`}
            status={
              unresolvedCount > 0 ? (
                <span
                  data-testid="config-unresolved"
                  className={statusTokens.warning.text}
                >
                  {`${unresolvedCount} widget${unresolvedCount === 1 ? " needs" : "s need"} a provider`}
                </span>
              ) : null
            }
            onClose={() => requestLeave("close")}
            closable
          />
          <Sidebar width="w-60">
            <Sidebar.Content className="p-3 space-y-0.5">
              {items.map((p) => (
                <Sidebar.Item
                  key={p.key}
                  active={p.key === page}
                  attention={!!attention[p.key]}
                  onClick={() => setPage(p.key)}
                >
                  {p.label}
                </Sidebar.Item>
              ))}
            </Sidebar.Content>
          </Sidebar>
          {/* The page scrolls here, full width as the screen map draws it
              (no gutter kept for a scrollbar); lists inside never scroll on
              their own. */}
          <SettingsModal.Body padding="p-0" scrollable={false}>
            <div
              className={`h-full min-h-0 px-6 py-5 ${scrollbar}`}
              data-testid="dashboard-settings-body"
            >
              <div
                className="flex flex-col gap-4"
                data-testid={`dashboard-settings-${page}`}
              >
                <PageHead
                  key={page}
                  title={title}
                  testId="dashboard-settings-head"
                />
                <div className={t.text}>
                  {body}
                  {teamSeen ? (
                    <div hidden={page !== "team"}>
                      <TeamPage
                        workspace={workspace}
                        workspaces={workspaces}
                        onOpenBotsView={onOpenBotsView}
                        saveRef={teamSave}
                        onChangeCount={setTeamChanges}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </SettingsModal.Body>
          <SettingsModal.Footer note={footNote}>
            {typeof onSkip === "function" && savedUnresolved > 0 ? (
              <Button2
                title="Skip for now"
                onClick={() => requestLeave("skip")}
              />
            ) : null}
            <span
              className={`text-sm ${dirty ? t.text : t.muted}`}
              data-testid="dashboard-settings-changes"
            >
              {changesText(changes)}
            </span>
            <Button2 title="Discard" disabled={!dirty} onClick={discard} />
            <Button title="Save" disabled={!dirty} onClick={handleSave} />
          </SettingsModal.Footer>
        </SettingsModal>
        {/* Mounted only while asking: a dialog's layer is placed when it
            mounts, and one mounted with the window would sit beneath it. */}
        {leaveTo ? (
          <ConfirmationModal
            isOpen
            setIsOpen={() => setLeaveTo(null)}
            title="Discard unsaved changes?"
            message={`Your changes to ${name} haven't been saved.`}
            confirmLabel="Discard"
            variant="danger"
            onConfirm={() => {
              const to = leaveTo;
              setLeaveTo(null);
              leave(to);
            }}
            onCancel={() => setLeaveTo(null)}
          />
        ) : null}
      </div>
    </Modal>
  );
}

export default DashboardConfigModal;
