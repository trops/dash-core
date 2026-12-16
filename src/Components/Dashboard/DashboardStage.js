import { WidgetPauseBanner } from "../../Widget/WidgetGuardViews";
import React, {
  useState,
  useEffect,
  useContext,
  useRef,
  useMemo,
  useCallback,
  Profiler,
} from "react";
import { LayoutContainer } from "../../Components/Layout";
import { LayoutBuilder } from "../../Components/Layout";
import {
  DashboardContext,
  DashboardWrapper,
  DashboardThemeProvider,
} from "../../Context";
import {
  deepCopy,
  FontAwesomeIcon,
  ThemeContext,
  EmptyState,
  ButtonIcon,
  Toast,
  ConfirmationModal,
  AlertBanner,
  Button2,
  Button3,
  ButtonIcon3,
} from "@trops/dash-react";
import { LayoutModel, DashboardModel } from "../../Models";
import { ThemeManagerModal } from "../../Components/Theme";
import { EditThemeModal } from "../../Components/Theme/EditTheme/EditThemeModal";
import { PublishThemeModal } from "../Settings/details/PublishThemeModal";
import { AppSettingsModal } from "../../Components/Settings";

import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { DashboardHeader } from "../../Components/Dashboard";
import { WorkspaceModel, MenuItemModel } from "../../Models";

import { DashboardLoaderModal } from "./Modal/DashboardLoaderModal";
import { LayoutManagerModal } from "../Layout/LayoutManager";
import {
  layoutTemplates,
  createLayoutFromTemplate,
} from "../Layout/LayoutManager/layoutTemplates";
import { OnboardingModal } from "./OnboardingModal";
import { untitledDashboardName } from "../../utils/untitledDashboardName";
import { cleanBrief } from "../../utils/dashboardBrief";
import {
  cleanWorkflow,
  rememberDashboards,
} from "../../utils/dashboardWorkflow";

import { DashCommandPalette } from "../Navigation/DashCommandPalette";
import { PageTabBar } from "../Navigation/PageTabBar";
import { PinnedSidebar } from "./PinnedSidebar";
import { DashSidebar } from "../Navigation/DashSidebar";
import { EditPanel } from "./EditPanel";
import { WidgetPanel } from "./WidgetPanel";
import { WidgetSheet } from "./WidgetSheet";
import { useWidgetMenu } from "./useWidgetMenu";
import { useAddFlows } from "./AddFlows/useAddFlows";
import { AddInPlaceContext } from "./AddFlows/addFlowStore";
import { WidgetCodeModal } from "./WidgetCodeModal";
import { moveWidgetToPage } from "../../utils/moveWidgetToPage";
import {
  PendingSettingsContext,
  createPendingSettings,
} from "./pendingSettings";
import { ownerLabel, changeBlockedText } from "./widgetPanelText";
import {
  useWidgetSources,
  versionLine,
  widgetPackageOf,
} from "./useWidgetSources";
import {
  EditSelectionContext,
  findWidgetCell,
  relatedTo,
  widgetsOf,
} from "./editSelection";
import { findWidgetForHandOff } from "./configHandOff";

import { AppContext } from "../../Context/App/AppContext";
import { WorkspaceContext } from "../../Context/WorkspaceContext";
import { useMissingWidgets } from "../../hooks/useMissingWidgets";
import { MissingWidgetsModal } from "../../Widget/MissingWidgetsModal";
import { DashboardConfigModal } from "./DashboardConfigModal";
import { useTeamBots } from "../Bots/useTeamBots";
import { WorkflowView } from "../Bots/Workflow/WorkflowView";
import { TeamStrip } from "../Bots/TeamStrip";
import { teamPlacement } from "./stageTeamView";
import { GoalsView } from "../Goals/GoalsView";
import { useGoals } from "../../hooks/useGoals";
import { goalCounts, shownGoals } from "../Goals/goalText";
import { BotPageModal } from "../Bots/BotPageModal";
import { NewBotModal } from "../Bots/NewBotModal";
import { dashboardCopy } from "../../utils/dashboardCopy";
import { PlannerRail } from "../PlannerRail/PlannerRail";
import { useCreateDoor } from "../Create/useCreateDoor";
import { isCreateRequest, openCreate } from "../../utils/openCreate";
import { usePendingApprovalCount } from "../Bots/usePendingApprovalCount";
import { useProvidersNeedingSetup } from "../AppPages/useProviderStatus";
import { useIssueCounts } from "../../hooks/useIssues";
import { useJobCounts, useJobs } from "../../hooks/useJobs";
import { jobCounts } from "../Jobs/jobText";
import { useNeedsYou } from "../Bots/BotNotifications/useNeedsYou";
import { jobNeedsHere } from "../Bots/BotNotifications/needsYou";

import { ProviderSetupHost } from "../Provider/ProviderSetupHost";
import { AppPage } from "../AppPages/AppPage";
import { pageForSettingsSection } from "../Navigation/appPages";
import {
  needsByDashboard,
  restoreShown,
  syncShown,
} from "../Navigation/shownDashboard";
import {
  forEachWidget,
  getUnresolvedProviders,
} from "../../utils/providerResolution";
import { applyWiringChanges } from "../../utils/listenerResolution";
import { reconcileWorkspaceAfterLayoutChange } from "../../utils/workspaceReconciliation";
import { applyBulkUserPrefs } from "../../utils/applyBulkUserPrefs";
import { applyBulkProviderBindings } from "../../utils/applyBulkProviderBindings";
import {
  applyDashboardSettings,
  noDashboardSettings,
} from "../../utils/applyDashboardSettings";
import { moveWidgetAcrossContainers } from "../../utils/layout";
import { ComponentManager } from "../../ComponentManager";
import {
  saveNewWorkspace,
  isSavedWorkspace,
  savedWorkspaceName,
} from "./saveNewWorkspace";
import { copyGeneral, generalSaved, syncLayoutRefs } from "./editStaging";
import { describeEditChanges, withPendingSettings } from "./editChanges";
import { DiscardList } from "./DiscardList";
import { pickWidgetDisplayName } from "../../utils/widgetIdentity";
import { useSelectionFollowsSwap } from "./useSelectionFollowsSwap";
import { saveErrorText } from "../../utils/saveErrorText";
import {
  refreshWorkspaceDefaults,
  withLiveLayouts,
} from "../../utils/refreshCopyDefaults";

/**
 * DashboardStage - Main application wrapper component
 *
 * This component manages the overall dashboard application stage, including:
 * - Workspace (dashboard) selection and management
 * - Tab-based multi-dashboard navigation
 * - CommandPalette for quick access to all features
 * - Preview/edit mode toggling
 * - Menu items and navigation
 * - Modal management (settings, theme, loaders)
 *
 * Note: This is the application-level wrapper, not an individual user dashboard.
 * User dashboards are called "workspaces" in the backend API.
 */
const EMPTY_BOTS = [];

export const DashboardStage = ({
  dashApi,
  credentials,
  workspace = null,
  preview = true,
  backgroundColor = null,
  popout = false,
  popoutWorkspaceId = null,
  // Popout opened from the Bot monitor: start in the Bots view on this bot.
  popoutView = null,
  popoutBotId = null,
  popoutBotTab = null,
  renderAiAssistant = null,
}) => {
  return (
    <Profiler id="myapp" onRender={() => {}}>
      <DashboardWrapper
        dashApi={dashApi}
        credentials={credentials}
        backgroundColor={backgroundColor}
      >
        <DashboardStageInner
          dashApi={dashApi}
          credentials={credentials}
          workspace={workspace}
          preview={preview}
          backgroundColor={backgroundColor}
          popout={popout}
          popoutWorkspaceId={popoutWorkspaceId}
          popoutView={popoutView}
          popoutBotId={popoutBotId}
          popoutBotTab={popoutBotTab}
          renderAiAssistant={renderAiAssistant}
        />
      </DashboardWrapper>
    </Profiler>
  );
};

/**
 * PageLayoutBuilder — memoized wrapper for LayoutBuilder within a page.
 * Prevents the parent re-render from creating a new workspace object on every
 * render, which would trigger LayoutBuilder's useEffect normalization cycle.
 */
const PageLayoutBuilder = React.memo(function PageLayoutBuilder({
  page,
  workspaceItem,
  previewMode,
  editMode,
  onPageWorkspaceChange,
  onProviderSelect,
  onTogglePreview,
  workspaceRef,
  onWidgetPopout,
}) {
  const pageWorkspace = useMemo(
    () => ({
      ...workspaceItem,
      layout: page.layout || [],
    }),
    // Only recompute when the page layout actually changes (by reference)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaceItem.id, page.layout],
  );

  const handleChange = useCallback(
    (ws) => onPageWorkspaceChange(ws, page.id),
    [onPageWorkspaceChange, page.id],
  );

  return (
    <LayoutBuilder
      dashboardId={workspaceItem["id"]}
      preview={previewMode}
      workspace={pageWorkspace}
      onWorkspaceChange={handleChange}
      onProviderSelect={onProviderSelect}
      onTogglePreview={onTogglePreview}
      key={`LayoutBuilder-${workspaceItem["id"]}-${page.id}`}
      editMode={editMode}
      workspaceRef={workspaceRef}
      onWidgetPopout={onWidgetPopout}
      pageId={page.id}
    />
  );
});

const DashboardStageInner = ({
  dashApi,
  credentials,
  workspace = null,
  preview = true,
  backgroundColor = null,
  popout = false,
  popoutWorkspaceId = null,
  popoutView = null,
  popoutBotId = null,
  popoutBotTab = null,
  renderAiAssistant = null,
}) => {
  const { pub } = useContext(DashboardContext);
  const appContext = useContext(AppContext);

  // Stable callback refs for props passed to memoized children.
  // The ref wrapper keeps a stable function identity while the
  // implementation stays current (avoids useCallback dependency lists).
  const stableProviderSelectRef = useRef(null);
  const stableTogglePreviewRef = useRef(null);
  const stableWidgetPopoutRef = useRef(null);
  const stableProviderSelect = useCallback(
    (...args) => stableProviderSelectRef.current?.(...args),
    [],
  );
  const stableTogglePreview = useCallback(
    (...args) => stableTogglePreviewRef.current?.(...args),
    [],
  );
  const stableWidgetPopout = useCallback(
    (...args) => stableWidgetPopoutRef.current?.(...args),
    [],
  );

  /**
   * ThemeContext — consumed here, inside DashboardWrapper/ThemeWrapper
   */
  const {
    changeCurrentTheme,
    themeVariant,
    changeThemeVariant,
    themes,
    themeKey,
  } = useContext(ThemeContext);

  // ─── The dashboard shown ──────────────────────────────────────────
  // One at a time (DASH-292: no tab bar): { id, name, workspace } or null.
  // The left nav lists every dashboard; Manage pages open in Settings.
  const [shownDashboard, setShownDashboard] = useState(null);
  const shownId = shownDashboard ? shownDashboard.id : null;
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // ─── In-app toasts (driven by DashboardActionsApi.notify) ────────
  const [toasts, setToasts] = useState([]);

  // ─── Session ────────────────────────────────────────────────────
  const sessionRestored = useRef(false);

  // ─── Registry Auth (for sidebar) ────────────────────────────────
  const [authStatus, setAuthStatus] = useState("loading");
  const [authProfile, setAuthProfile] = useState(null);

  const workspaceSelected = shownDashboard?.workspace ?? null;
  // Settings deep links carried into a page: Dashboards' Folders view, and a
  // provider to select / create (a new nonce re-applies it).
  // The Dashboards page's folder link { folder, newFolder, nonce } (NAV-017).
  const [folderLink, setFolderLink] = useState(null);
  const [providerLink, setProviderLink] = useState(null);
  // Widgets page install deep link { action, nonce }.
  const [widgetLink, setWidgetLink] = useState(null);
  // Issues page deep link { issueId, nonce } (a widget's problems chip).
  const [issueLink, setIssueLink] = useState(null);
  const [jobLink, setJobLink] = useState(null);
  // Bots page deep link { workspaceId, setup, nonce }: a team's setup
  // (DASH-118).
  const [botsLink, setBotsLink] = useState(null);
  // The widget panel's "apply what's typed" — Save calls it first.
  const panelFlushRef = useRef(null);
  // The widget panel's settings check: Save waits while one fails.
  const panelCheckRef = useRef(null);
  // Bumped on every save, so the widget panel takes what's saved as its
  // new starting point (its Save bar and Cancel).
  const [panelSavedAt, setPanelSavedAt] = useState(0);
  // Bot approvals waiting anywhere — the sidebar's Bots dot (NAV-001 AC3).
  const pendingApprovals = usePendingApprovalCount();
  // Providers that still need a credential — the Providers item's dot.
  const providersNeedingSetup = useProvidersNeedingSetup();
  // Open issues anywhere — the Issues item's count (issues PRD).
  const issueCounts = useIssueCounts();
  // Jobs running or waiting on you, on every dashboard — the Jobs item's
  // count (DASH-31).
  const jobCountsNow = useJobCounts();

  /**
   * @param {Boolean} previewMode this is a toggle telling the dash we are editing
   */
  const [previewMode, setPreviewMode] = useState(preview);
  // For callbacks whose closures can be stale (memoized page handlers, the
  // cross-container move listener): are we editing right now?
  const previewModeRef = useRef(previewMode);
  previewModeRef.current = previewMode;

  /**
   * @param {String["layout", "workspace", "widget"]} editMode this is the actual mode we are in
   */
  const [editMode] = useState("all"); // for the time being use "all" as our "old" way

  // Workspace Management (loading)
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(false);
  const [isLoadingMenuItems, setIsLoadingMenuItems] = useState(false);
  const [menuItems, setMenuItems] = useState([]);
  const [workspaceConfig, setWorkspaceConfig] = useState([]);
  // A workspaces load has come back (the first-run check waits for it).
  const [workspacesLoaded, setWorkspacesLoaded] = useState(false);

  // This dashboard's team, live — the Bots switch's attention badge and the
  // Bots view (bot-teams TEAM-011). Popouts too (B3).
  const team = useTeamBots(workspaceSelected?.id ?? null);
  const teamRefreshRef = useRef(team.refresh);
  teamRefreshRef.current = team.refresh;
  // Its goals ledger: how many wait for the user, on the Goals switch.
  const { goals: dashboardGoals } = useGoals(workspaceSelected?.id ?? null);
  // And its jobs through its lead (DASH-31) still going. A checks job that
  // is a stage of one is counted with its job, not twice.
  const { jobs: dashboardJobs } = useJobs(workspaceSelected?.id ?? null, {
    open: true,
    skip: workspaceSelected?.id == null,
  });
  const goalsInJobs = new Set(
    dashboardJobs.flatMap((j) =>
      (j.steps || []).map((st) => st.goalId).filter(Boolean),
    ),
  );
  const goalCount = goalCounts(
    shownGoals(dashboardGoals).filter((g) => !goalsInJobs.has(g.id)),
  );
  const dashboardJobCount = jobCounts(dashboardJobs);
  // What needs you in this dashboard's jobs (DASH-166): the dashboard's
  // Needs you's own items — checks waiting for your look included — so the
  // Jobs tab, the Jobs panel's toggle and its NEEDS YOU all say the same.
  const { needs: everyNeed } = useNeedsYou({
    current: workspaceSelected?.id ?? null,
  });
  const jobNeeds = useMemo(
    () => jobNeedsHere(everyNeed, workspaceSelected?.id ?? null),
    [everyNeed, workspaceSelected?.id],
  );
  // The left nav's counts (DASH-292): what needs you on each dashboard —
  // the Planner's Inbox, by dashboard.
  const attentionByDashboard = useMemo(
    () => needsByDashboard(everyNeed),
    [everyNeed],
  );
  const goalsAttention = goalCount["needs-you"] + jobNeeds.length;
  // Jobs being worked on: a plain count on "Jobs" when none needs you.
  const goalsWorking = goalCount.working + dashboardJobCount.running;
  // The team bar (DASH-290, DASH-329): on every dashboard while viewing it
  // (not while its layout is edited), with its Workflow and Jobs.
  const placement = teamPlacement({
    popout,
    previewMode,
    workspace: workspaceSelected,
  });
  // The Jobs button's counts (the team bar's and the Workflow's).
  const jobButtonCounts = { running: goalsWorking, needYou: goalsAttention };
  const hasTeamStrip = placement.strip;

  // Dashboard | Bots, per dashboard. The Bots view is a viewing mode: it
  // shows in preview and in popouts, never in edit mode. A popout opened from
  // the Bot monitor starts in it.
  const [stageModeByWorkspace, setStageModeByWorkspace] = useState(() =>
    popout && popoutView === "bots" && popoutWorkspaceId !== null
      ? { [popoutWorkspaceId]: "bots" }
      : {},
  );
  const stageMode =
    (popout || previewMode) && workspaceSelected
      ? stageModeByWorkspace[workspaceSelected.id] || "dashboard"
      : "dashboard";
  // Full-screen edit (create-entry phase 1b): while a dashboard is being
  // edited the app's left rail, open-tabs bar and assistant rail hide and
  // the EditPanel sits on the right. The dashboard column keeps its place in
  // the tree, so widgets don't remount on entering or leaving edit mode.
  const isEditingDashboard =
    !popout &&
    !previewMode &&
    stageMode === "dashboard" &&
    workspaceSelected !== null;

  // ─── Select-to-edit (create-entry phase 1c) ──────────────────────
  // What's selected in the editor: a widget, a cell, or null (the
  // dashboard). Bots are edited in their own window (DASH-288).
  const [editSelection, setEditSelection] = useState(null);
  useEffect(() => {
    if (!isEditingDashboard) {
      setEditSelection(null);
      return undefined;
    }
    // Esc goes back from a selection to the dashboard.
    const onKey = (e) => {
      if (e.key === "Escape") setEditSelection(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [isEditingDashboard]);
  // The team and every widget on the dashboard — for what's connected to
  // the selection.
  const editTeamBots = team.members || EMPTY_BOTS;
  const editWidgets = useMemo(
    () =>
      isEditingDashboard && workspaceSelected
        ? widgetsOf([
            ...(workspaceSelected.pages || []).flatMap((p) => p.layout || []),
            ...(workspaceSelected.sidebarLayout || []),
          ])
        : [],
    [isEditingDashboard, workspaceSelected],
  );
  const editRelated = useMemo(
    () =>
      relatedTo(editSelection, { widgets: editWidgets, bots: editTeamBots }),
    [editSelection, editWidgets, editTeamBots],
  );
  // Tell the builder holding the selected widget (or the visible page) to
  // act: open Configure at a section, Change with AI, Remove, + Row/Column.
  function dispatchEditAction(action, section = null, extra = null) {
    window.dispatchEvent(
      new CustomEvent("dash:edit-widget-action", {
        detail: {
          workspaceId: workspaceSelected?.id,
          pageId: currentActivePageId,
          uuid:
            editSelection?.kind === "widget" ? editSelection.uuid : undefined,
          scope:
            (editSelection?.kind === "widget" && editSelection.scope) || "main",
          action,
          section,
          ...(extra || {}),
        },
      }),
    );
    if (action === "remove") setEditSelection(null);
  }
  // The selected widget's settings, inline in the panel (CRE-006 AC5):
  // its page's layout (a page, or the pinned sidebar) and the item, prepared
  // the way the Configure dialog prepares it.
  const editConfigTarget = useMemo(() => {
    if (editSelection?.kind !== "widget" || !workspaceSelected) return null;
    const layouts = [
      ...(workspaceSelected.pages || []).map((p) => p.layout || []),
      workspaceSelected.sidebarLayout || [],
    ];
    if (!(workspaceSelected.pages || []).length) {
      layouts.unshift(workspaceSelected.layout || []);
    }
    const layout = layouts.find((l) =>
      l.some((i) => i && i.uuid === editSelection.uuid),
    );
    if (!layout) return null;
    const raw = layout.find((i) => i && i.uuid === editSelection.uuid);
    const copy = { ...raw };
    delete copy.api;
    delete copy.componentData;
    return {
      workspace: { ...workspaceSelected, layout },
      // LayoutModel recomputes uuid (dashboard-component-id); a placed
      // widget's uuid can differ. Keep the original so the change written
      // back still matches the selection.
      item: {
        ...(LayoutModel(copy, layout, workspaceSelected.id) || copy),
        uuid: raw.uuid,
      },
    };
  }, [editSelection, workspaceSelected]);
  // A remix swapped the selected copy: the panel names it (DASH-258).
  useSelectionFollowsSwap(editConfigTarget, editSelection, setEditSelection);
  // The selected widget's header: whose it is, whether a change can go in
  // place, and — while edits wait for Save — why Change waits
  // (consolidation Phase 3P).
  const selectedWidgetOwner = useMemo(() => {
    if (editSelection?.kind !== "widget") return "";
    const item = editConfigTarget?.item || null;
    return ownerLabel({
      component: editSelection.component,
      sourcePackage:
        (item && (item.packageId || item._sourcePackage)) ||
        ComponentManager.config(editSelection.component, item)
          ?._sourcePackage ||
        null,
      username: authProfile?.username || "",
    });
  }, [editSelection, editConfigTarget, authProfile]);
  // The selected widget's code, version and when it was built (View code,
  // and its header line).
  const selectedWidgetSources = useWidgetSources(
    editSelection?.kind === "widget"
      ? widgetPackageOf(editSelection.component, editConfigTarget?.item || null)
      : null,
    editSelection?.kind === "widget" ? editSelection.component : null,
  );
  // A widget's ⋮ View code (WidgetCardHeader): its code, version and when
  // it was built.
  const [codeView, setCodeView] = useState(null);
  useEffect(() => {
    const open = (e) => {
      const d = (e && e.detail) || {};
      if (!d.component) return;
      setCodeView({
        component: d.component,
        name: d.name || d.component,
        pkg: widgetPackageOf(
          d.component,
          d.packageId ? { packageId: d.packageId } : null,
        ),
      });
    };
    window.addEventListener("dash:view-widget-code", open);
    return () => window.removeEventListener("dash:view-widget-code", open);
  }, []);
  const codeViewSources = useWidgetSources(
    codeView ? codeView.pkg : null,
    codeView ? codeView.component : null,
  );
  // Which section the panel shows; a selection can ask for one (the card's
  // menu → Edit in panel, a footer badge → Listens for, …).
  const [editConfigSection, setEditConfigSection] = useState("edit");
  useEffect(() => {
    setEditConfigSection(
      (editSelection?.kind === "widget" && editSelection.section) || "edit",
    );
  }, [
    editSelection?.uuid,
    editSelection?.section,
    editSelection?.sectionRequest,
    editSelection?.kind,
  ]);
  // Which bot the Bots view should open on ({ workspaceId, botId, tab, seq }).
  const [botsFocus, setBotsFocus] = useState(() =>
    popout && popoutView === "bots" && popoutBotId
      ? {
          workspaceId: String(popoutWorkspaceId),
          botId: popoutBotId,
          tab: popoutBotTab || "activity",
          seq: 1,
        }
      : null,
  );
  // `extra`: a new bot's form from Create — a copy's { initial, note }.
  const focusBot = useCallback((workspaceId, botId, tab) => {
    setStageModeByWorkspace((prev) => ({ ...prev, [workspaceId]: "bots" }));
    setBotsFocus((prev) => ({
      workspaceId: String(workspaceId),
      botId,
      tab: tab || "activity",
      seq: ((prev && prev.seq) || 0) + 1,
    }));
  }, []);
  const setStageMode = useCallback(
    (mode) => {
      if (!workspaceSelected) return;
      setStageModeByWorkspace((prev) => ({
        ...prev,
        [workspaceSelected.id]: mode,
      }));
    },
    [workspaceSelected],
  );

  const leaveBotsGuardedRef = useRef(null);
  // Escape on the Team or Jobs view goes back to the dashboard (DASH-290),
  // unless something on top (a window, a menu) takes it.
  useEffect(() => {
    if (stageMode === "dashboard" || !workspaceSelected) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (
        typeof document !== "undefined" &&
        document.querySelector('[role="dialog"], [aria-modal="true"]')
      )
        return;
      leaveBotsGuardedRef.current(() => setStageMode("dashboard"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stageMode, workspaceSelected, setStageMode]);

  // Unsaved bot edits in the Bots view's Settings tab. Leaving the Bots view
  // (the header's Dashboard switch, or the edit button) asks first.
  const botsDirtyRef = useRef(false);
  const [pendingLeaveBots, setPendingLeaveBots] = useState(null);
  const leaveBotsGuarded = (action) => {
    if (stageMode === "bots" && botsDirtyRef.current) {
      setPendingLeaveBots(() => action);
      return;
    }
    action();
  };
  leaveBotsGuardedRef.current = leaveBotsGuarded;

  // The Bot monitor's "Open in Bots view": switch in place when it's the
  // dashboard you're viewing; otherwise open that dashboard as a popout in
  // the Bots view, so the dashboard you're on (and any edits) is untouched.
  const openBotsView = useCallback(
    (workspaceId, botId, tab = "conversation") => {
      if (workspaceId === null || workspaceId === undefined) return;
      if (
        workspaceSelected &&
        String(workspaceId) === String(workspaceSelected.id) &&
        previewMode
      ) {
        focusBot(workspaceSelected.id, botId, tab);
        return;
      }
      if (window.mainApi?.popout?.open) {
        window.mainApi.popout.open(workspaceId, {
          view: "bots",
          botId,
          tab,
        });
      }
    },
    [workspaceSelected, previewMode, focusBot],
  );
  // A bot widget's "Open in Bots view" (TEAM-012).
  useEffect(() => {
    const handler = (e) => {
      const d = (e && e.detail) || {};
      if (d.workspaceId === undefined || d.workspaceId === null) return;
      openBotsView(d.workspaceId, d.botId || null, d.tab || "conversation");
    };
    window.addEventListener("dash:open-bots-view", handler);
    return () => window.removeEventListener("dash:open-bots-view", handler);
  }, [openBotsView]);
  // The page being edited (the main grid's): an empty cell's and a
  // widget's doors say which page they're on.
  const activePageRef = useRef(null);
  // Change with AI (consolidation Phase 3): every door — a widget's ⋮ menu,
  // the Edit panel, Ask AI, the error box, the Widgets page — opens a
  // conversation about that widget (lead-workspace release 6c, frame 40):
  // with its dashboard's lead, or the Dash Lead from the Widgets page.
  // detail: { widgetComponentName, sourcePackage,
  // widgetId (its layout item; the Widgets page sends "<pkg>/<component>"),
  // gridItemId, workspaceId, userPrefs, selectedProviders, error }
  useEffect(() => {
    const handler = (e) => {
      const d = (e && e.detail) || {};
      if (!d.widgetComponentName) return;
      // A widget on a dashboard (not the Widgets page): a new widget made
      // from it can take its place.
      const itemId =
        d.gridItemId != null &&
        d.widgetId != null &&
        !String(d.widgetId).includes("/")
          ? d.widgetId
          : null;
      setBotPageRequest(null);
      setWorkspaceRequest({
        key: null,
        seq: Date.now(),
        widget: {
          component: String(d.widgetComponentName),
          sourcePackage: d.sourcePackage || null,
          itemId,
          workspaceId: d.workspaceId ?? null,
          // Its cell — the Widget Builder swaps a new widget into it.
          gridItemId: itemId != null ? (d.gridItemId ?? null) : null,
          cellNumber: itemId != null ? (d.cellNumber ?? null) : null,
          // Where it is: its scope, and the main grid's page.
          scope: d.scope || "main",
          pageId:
            itemId != null && (d.scope || "main") === "main"
              ? (d.pageId ?? activePageRef.current)
              : null,
          settings:
            d.userPrefs && typeof d.userPrefs === "object" ? d.userPrefs : null,
          providers:
            d.selectedProviders && typeof d.selectedProviders === "object"
              ? d.selectedProviders
              : null,
          error: typeof d.error === "string" ? d.error : "",
          // From the Bots diagram (TD-009): it should show what a bot
          // sends — connected once the change is saved.
          wire: d.wire && typeof d.wire === "object" ? d.wire : null,
        },
      });
    };
    window.addEventListener("dash:edit-widget-with-ai", handler);
    return () =>
      window.removeEventListener("dash:edit-widget-with-ai", handler);
  }, []);

  // One bot's page in a large modal, from anywhere — the Bots panel, a
  // notification (app-navigation NAV-016 AC5). detail: { botId, tab }
  const [botPageRequest, setBotPageRequest] = useState(null);
  useEffect(() => {
    const handler = (e) => {
      const d = (e && e.detail) || {};
      if (!d.botId) return;
      setBotPageRequest({
        botId: d.botId,
        tab: d.tab || "activity",
        // A section of its settings to show (DASH-115: a Blocked card's fix).
        ...(typeof d.focus === "string" ? { focus: d.focus } : {}),
      });
    };
    // The Dash team's page — its settings (Phase 4a; talking to it opens
    // the Dash Lead's conversations, release 6b).
    const onDashTeam = (e) => {
      const d = (e && e.detail) || {};
      setBotPageRequest({ dashTeam: true, tab: d.tab || "settings" });
    };
    window.addEventListener("dash:open-bot", handler);
    window.addEventListener("dash:open-dash-team", onDashTeam);
    return () => {
      window.removeEventListener("dash:open-bot", handler);
      window.removeEventListener("dash:open-dash-team", onDashTeam);
    };
  }, []);
  // Add bot (DASH-288) from Create (making a bot: a blank bot or a copy),
  // the Bots view or a form kept in Recent: one window, on any page. A bot
  // for a dashboard joins its team; a dashboard that's gone means none.
  // detail: { workspaceId | null, initial?, note?, draftId? }
  // Which workflows only run on their schedule (DASH-321): Run now, Test
  // and Start a job anywhere in this window show disabled for them.
  // The shown dashboard as just saved (its tab) wins over the list.
  useEffect(() => {
    const shown = workspaceSelected;
    rememberDashboards([
      ...(workspaceConfig || []).filter(
        (w) => !shown || !w || String(w.id) !== String(shown.id),
      ),
      ...(shown ? [shown] : []),
    ]);
  }, [workspaceConfig, workspaceSelected]);
  const [newBotRequest, setNewBotRequest] = useState(null);
  // Who asked to hear the bot Add bot makes (detail.onMade): the Workflow
  // screen's "make a new one" places it as that step (DASH-321).
  const newBotMadeRef = useRef(null);
  const newBotRef = useRef(null);
  newBotRef.current = (d) => {
    newBotMadeRef.current = typeof d.onMade === "function" ? d.onMade : null;
    const ws =
      d.workspaceId === undefined ||
      d.workspaceId === null ||
      d.workspaceId === ""
        ? null
        : (workspaceConfig || []).find(
            (w) => w && String(w.id) === String(d.workspaceId),
          ) || null;
    setNewBotRequest({
      initial: d.initial || null,
      note: d.note || null,
      // A form kept in Recent, picked up again (bot-test-run TST-003).
      draftId: d.draftId || null,
      workspaceId: ws ? ws.id : null,
      seq: Date.now(),
    });
  };
  useEffect(() => {
    const handler = (e) => newBotRef.current((e && e.detail) || {});
    window.addEventListener("dash:new-bot", handler);
    return () => window.removeEventListener("dash:new-bot", handler);
  }, []);
  // The lead workspace (lead-workspace release 2): talk to a team through
  // its lead, or to a bot on no dashboard. detail.key: "role:dashlead" |
  // "lead:<botId>" | "bot:<botId>"; detail.seed: a plan from another chat
  // (Open as a plan, release 3c) to carry on with the Dash Lead.
  const [workspaceRequest, setWorkspaceRequest] = useState(null);
  // Making something, or an empty cell: the Create window (release 8).
  const createDoor = useCreateDoor({ activePageRef });
  useEffect(() => {
    const onOpen = (e) => {
      const d = (e && e.detail) || {};
      if (isCreateRequest(d)) return openCreate(d);
      setBotPageRequest(null);
      // The Planner shows beside the dashboard, not under Settings.
      setIsAppSettingsOpen(false);
      // A Dash team role's conversation (an older question to the Planner)
      // goes on with the Dash Lead (release 6b).
      const key =
        typeof d.key === "string" && d.key.startsWith("role:")
          ? "role:dashlead"
          : d.key || (d.cell ? null : "role:dashlead");
      setWorkspaceRequest({
        key,
        seq: Date.now(),
        seed: d.seed || null,
        // A conversation to open on (the notifications panel, release 4).
        recentId: d.recentId || null,
        // Recents shows every lead's conversations (the left nav's
        // Conversations).
        all: !!d.all,
        // A page's New (release 6c): { kind, from } — what's being made.
        making: d.making && typeof d.making === "object" ? d.making : null,
        // Words for its reply box (release 6c: a lead's hand-off, the
        // Widget Builder's Ask the Dash team).
        draft: typeof d.draft === "string" ? d.draft.slice(0, 4000) : "",
        // An empty cell being edited (release 6c): talked over with its
        // dashboard's lead; the main grid's page is the one being edited.
        cell:
          d.cell && d.cell.gridItemId != null && d.cell.cellNumber
            ? {
                ...d.cell,
                scope: d.cell.scope || "main",
                pageId:
                  d.cell.pageId ??
                  ((d.cell.scope || "main") === "main"
                    ? activePageRef.current
                    : null),
              }
            : null,
      });
    };
    window.addEventListener("dash:open-workspace", onOpen);
    return () => window.removeEventListener("dash:open-workspace", onOpen);
  }, []);
  // A job opened from a lead's check card (bot-checks CHK-003): its
  // dashboard's Jobs tab, on that job. detail: { workspaceId, goalId }.
  // Cleared once the Jobs tab has opened it, so it isn't opened again.
  const [jobFocus, setJobFocus] = useState(null);
  // Subscribed once; the latest handler runs (it reads current state).
  const openJobRef = useRef(null);
  openJobRef.current = async (d) => {
    if (
      d.workspaceId === undefined ||
      d.workspaceId === null ||
      !(d.goalId || d.jobId)
    )
      return;
    setWorkspaceRequest(null);
    // A job on its dashboard: Settings (the Jobs page) steps aside.
    setIsAppSettingsOpen(false);
    const focus = () => {
      setStageModeByWorkspace((prev) => ({
        ...prev,
        [d.workspaceId]: "goals",
      }));
      setJobFocus((prev) => ({
        workspaceId: String(d.workspaceId),
        goalId: d.goalId ? String(d.goalId) : null,
        // A job by its number (DASH-170): the job itself.
        jobId: d.jobId ? String(d.jobId) : null,
        // At the step that needs you (DASH-339: the lead's panel).
        stepId: d.stepId ? String(d.stepId) : null,
        seq: ((prev && prev.seq) || 0) + 1,
      }));
    };
    const same =
      workspaceSelected &&
      String(workspaceSelected.id) === String(d.workspaceId);
    if (same && (previewMode || popout)) {
      // Unsaved bot settings in the Bots view ask first.
      leaveBotsGuarded(focus);
      return;
    }
    if (same) {
      // Being edited: Jobs shows outside edit mode, so it leaves the
      // editor — asking first when there are unsaved edits.
      focus();
      if (isDirty) {
        setPendingNavigation({
          kind: "open-workspace",
          workspace: workspaceSelected,
        });
      } else {
        handleOpenTab(workspaceSelected);
      }
      return;
    }
    let ws = null;
    try {
      const res = await window.mainApi.workspace.listWorkspacesForApplication(
        credentials?.appId,
      );
      const list = Array.isArray(res) ? res : (res && res.workspaces) || [];
      ws = list.find((w) => String(w.id) === String(d.workspaceId)) || null;
    } catch (_e) {
      ws = null;
    }
    if (!ws) return;
    focus();
    // Another dashboard: its unsaved edits (or bot settings) ask first.
    handleOpenTabGuarded(ws);
  };
  useEffect(() => {
    const onOpenJob = (e) => openJobRef.current((e && e.detail) || {});
    window.addEventListener("dash:open-job", onOpenJob);
    return () => window.removeEventListener("dash:open-job", onOpenJob);
  }, []);
  // An app page from outside the stage (the bot notifications panel,
  // release 4): { page: "providers", providerName? } | { page: "bots" }.
  // Subscribed once; the latest handler runs (it reads current state).
  const openPageRef = useRef(null);
  openPageRef.current = (d) => {
    if (d.page === "providers")
      openAppSettings("providers", d.providerName || null);
    else if (d.page === "issues")
      handleOpenPage("issues", {
        issueLink: d.issueId ? { issueId: d.issueId, nonce: Date.now() } : null,
      });
    else if (d.page === "jobs") {
      // From a lead's conversation: it closes, so the page shows.
      setWorkspaceRequest(null);
      handleOpenPage("jobs", {
        jobLink: d.jobId
          ? {
              jobId: d.jobId,
              // The step it opens at (DASH-166): the one that needs you.
              ...(d.stepId ? { stepId: d.stepId } : {}),
              nonce: Date.now(),
            }
          : null,
      });
    } else if (d.page === "bots" && d.teamId != null) {
      // A team's setup (DASH-118): from a lead's conversation too.
      setWorkspaceRequest(null);
      handleOpenPage("bots", {
        botsLink: {
          workspaceId: d.teamId,
          setup: !!d.setup,
          nonce: Date.now(),
        },
      });
    } else if (d.page) handleOpenPage(d.page);
  };
  useEffect(() => {
    const onPage = (e) => openPageRef.current((e && e.detail) || {});
    window.addEventListener("dash:open-page", onPage);
    return () => window.removeEventListener("dash:open-page", onPage);
  }, []);
  const openBotSettings = useCallback((botId) => {
    if (botId) setBotPageRequest({ botId, tab: "settings" });
  }, []);

  // The assistant dock (AI Assistant + Bot Activity) renders outside any
  // Workspace, so hand it the current dashboard, the full list, and the
  // Bot monitor's hand-off actions (bot-teams TEAM-001 / TEAM-011 B3).
  const dockWorkspaceContext = useMemo(
    () => ({
      workspaceData: workspaceSelected,
      workspaces: workspaceConfig,
      openBotsView,
      openBotSettings,
    }),
    [workspaceSelected, workspaceConfig, openBotsView, openBotSettings],
  );

  // An already-open popout asked to show a bot (the Bot monitor again).
  useEffect(() => {
    if (!popout || !window.mainApi?.popout?.onShowBots) return undefined;
    const off = window.mainApi.popout.onShowBots(({ botId, tab } = {}) => {
      if (popoutWorkspaceId === null || !botId) return;
      focusBot(popoutWorkspaceId, botId, tab);
    });
    return typeof off === "function" ? off : undefined;
  }, [popout, popoutWorkspaceId, focusBot]);

  // Every dashboard gets an idle team lead the first time it's opened
  // (bot-teams TEAM-002). Idempotent; respects a lead turned off for this
  // dashboard and the global "Create team leads automatically" switch.
  // Only for saved dashboards — an unsaved one would leave an orphan lead.
  const workspaceSelectedIsSaved = isSavedWorkspace(
    workspaceConfig,
    workspaceSelected?.id,
  );
  // The saved name, not the one being typed: a lead renames with its
  // dashboard on Save, never on a rename that's discarded.
  const workspaceSelectedSavedName = savedWorkspaceName(
    workspaceConfig,
    workspaceSelected?.id,
  );
  useEffect(() => {
    if (popout || !workspaceSelected || !workspaceSelectedIsSaved) return;
    const bots = typeof window !== "undefined" && window.mainApi?.bots;
    if (!bots || typeof bots.ensureLead !== "function") return;
    Promise.resolve(
      bots.ensureLead(
        workspaceSelected.id,
        workspaceSelectedSavedName || workspaceSelected.name,
      ),
    )
      .then(() => teamRefreshRef.current && teamRefreshRef.current())
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    popout,
    workspaceSelected?.id,
    workspaceSelectedIsSaved,
    workspaceSelectedSavedName,
  ]);

  // Modal state
  const [isThemeManagerOpen, setIsThemeManagerOpen] = useState(false);
  // The theme the editor opens on (Themes page › Edit theme); null = the
  // app theme.
  const [themeEditorKey, setThemeEditorKey] = useState(null);
  // The theme open in the Edit theme window (Themes page › Edit theme).
  const [editThemeKey, setEditThemeKey] = useState(null);
  const [isDashboardLoaderOpen, setIsDashboardLoaderOpen] = useState(false);
  const [isLayoutPickerOpen, setIsLayoutPickerOpen] = useState(false);
  // The New Dashboard modal opened on a step ("import") — Start from's
  // dashboard file (lead-workspace release 6c).
  const [layoutInitialMethod, setLayoutInitialMethod] = useState("import");
  // A theme made from a description, opened unsaved (phase 5c). Nothing
  // sets it since the Create window was retired (6c): the Dash team makes
  // themes now (theme round) and saved ones open by key.
  const [themeInitial, setThemeInitial] = useState(null);
  // Publish a theme the Dash team changed (theme change round): { key,
  // name, visibility } — an update keeps its visibility.
  const [publishThemeRequest, setPublishThemeRequest] = useState(null);

  // First-run onboarding (Phase 3A). Tri-state:
  //   null   — status not yet loaded from main; do not render anything
  //   true   — show the OnboardingModal
  //   false  — onboarding already completed (or app is not first-run)
  // The status read happens once per mount; subsequent dismiss/complete
  // flips this to false without re-fetching.
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(null);

  // Missing widgets detection
  const { missingComponents, hasMissing } =
    useMissingWidgets(workspaceSelected);
  const [isMissingWidgetsModalOpen, setIsMissingWidgetsModalOpen] =
    useState(false);
  const [dismissedMissingForWorkspace, setDismissedMissingForWorkspace] =
    useState(new Set());

  // Dashboard Config modal — bulk provider wiring for the current
  // workspace. Auto-opens on first load of a workspace with unresolved
  // providers (tracked per session via `configModalAutoOpenedFor` so
  // switching tabs doesn't re-fire the modal).
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  // The page Dashboard settings opens on (DASH-333: General first).
  const [configModalTab, setConfigModalTab] = useState("general");
  useEffect(() => {
    if (!isConfigModalOpen) setConfigModalTab("general");
  }, [isConfigModalOpen]);
  function openConfig(tab) {
    setConfigModalTab(tab || "general");
    setIsConfigModalOpen(true);
  }
  const configModalAutoOpenedFor = useRef(new Set());

  // A widget's ⋯ menu while viewing (DASH-314): its sheet, Move or
  // resize…, Remove from dashboard.
  const { widgetSheet, setWidgetSheet, widgetToRemove, setWidgetToRemove } =
    useWidgetMenu({
      workspaceSelected,
      isEditingDashboard,
      startEditing: () => previewMode && handleToggleEditMode(),
      setEditSelection,
      canSave: !!(dashApi && credentials?.appId),
      save: (next) =>
        saveRightAway(reconcileWorkspaceAfterLayoutChange(next), "dashboard"),
    });
  const [dismissedUnresolvedForWorkspace, setDismissedUnresolvedForWorkspace] =
    useState(new Set());

  // Unified App Settings Modal
  const [isAppSettingsOpen, setIsAppSettingsOpen] = useState(false);
  const [appSettingsInitialSection, setAppSettingsInitialSection] =
    useState("general");
  // Each request to show a section: a new one moves an open Settings there
  // even when it's the section asked for last time.
  const [appSettingsSeq, setAppSettingsSeq] = useState(0);

  // Opens Settings at a section — for the Manage pages (Dashboards,
  // Folders, Providers, Bots, Widgets, Themes), with their deep links
  // (DASH-292: the pages are in Settings). Provider deep links ride along:
  // providerType is the type id (e.g. "filesystem", "slack"); providerClass
  // routes the create flow ("mcp" opens the catalog detail with that type
  // pre-selected; otherwise the credential create form with formType filled).
  function openAppSettings(
    section = "general",
    providerName = null,
    createProvider = false,
    providerType = null,
    providerClass = null,
  ) {
    const page = pageForSettingsSection(section);
    if (page) {
      handleOpenPage(page.key, {
        // Settings › Folders lands on the Dashboards page's folder column.
        folderLink:
          section === "folders" ? { folder: "all", nonce: Date.now() } : null,
        providerLink:
          section === "providers" &&
          (providerName || createProvider || providerType)
            ? {
                name: providerName,
                create: !!createProvider,
                type: providerType,
                providerClass,
                nonce: Date.now(),
              }
            : null,
      });
      return;
    }
    setAppSettingsInitialSection(section);
    setAppSettingsSeq((n) => n + 1);
    setIsAppSettingsOpen(true);
  }

  async function handleProfileUpdated() {
    try {
      const profile = await window.mainApi?.registryAuth?.getProfile();
      if (profile) setAuthProfile(profile);
    } catch {
      // ignore
    }
  }

  // Ref to access LayoutBuilder's current workspace without re-render cascades
  const currentWorkspaceRef = useRef(null);

  // Snapshot of the workspace before editing — used to restore on Cancel
  const originalWorkspaceRef = useRef(null);

  // ─── Unsaved-changes guard (Phase 2B) ────────────────────────────
  // Single source of truth for "is the user mid-edit with un-saved
  // work?". A state variable — NOT a derived ref check — because the
  // useEffect that mirrors this to `globalThis.__dashboardIsDirty`
  // must re-run when the value changes, and `useRef` mutations don't
  // trigger re-renders.
  //
  // Mutations that flip it true:
  //   - LayoutBuilder.onWorkspaceChange (widget drag/drop/swap/delete)
  //     via `handleWorkspaceChange`
  //   - Header title rename via `handleWorkspaceNameChange`
  //   - Folder / theme changes via `handleWorkspaceFolderChange`,
  //     `handleWorkspaceThemeChange`
  //
  // Mutations that reset to false:
  //   - Successful save (`handleSaveWorkspaceComplete`)
  //   - Cancel/discard (`performCancelEdit` + the discard modal path)
  //   - Re-entering edit mode (`handleToggleEditMode` enter branch)
  //
  // Mirrored to `globalThis.__dashboardIsDirty` so the Electron main
  // process can poll synchronously during window close + app-quit
  // handlers without an IPC round-trip.
  //
  // A `pendingNavigation` object captures a navigation request that
  // arrived while dirty so the user can choose to discard or keep
  // editing. Shapes:
  //   { kind: "open-workspace", workspace }       — sidebar switch
  //   { kind: "cancel-edit" }                     — Cancel button
  const [isDirty, setIsDirty] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  useEffect(() => {
    if (typeof globalThis !== "undefined") {
      globalThis.__dashboardIsDirty = isDirty;
    }
    return () => {
      if (typeof globalThis !== "undefined") {
        globalThis.__dashboardIsDirty = false;
      }
    };
  }, [isDirty]);
  // Which dashboard has the unsaved edits, so Create doesn't change it
  // mid-edit (create-entry 5e-2b: two saves would overwrite each other).
  const dirtyWorkspaceId = isDirty ? (workspaceSelected?.id ?? null) : null;
  // A widget's notifications and schedule wait for Save too (they're kept in
  // the main process, not the dashboard's file) — consolidation Phase 3P.
  const pendingSettings = useMemo(
    () =>
      createPendingSettings((count) => {
        if (count > 0) setIsDirty(true);
      }),
    [],
  );
  // Why the selected widget's Change waits: edits not saved yet (a change
  // from Create would land on top of them) — consolidation Phase 3P.
  const changeBlocked = useMemo(() => {
    if (!isEditingDashboard) return "";
    if (!isDirty) return "";
    const { discarded } = describeEditChanges({
      original: originalWorkspaceRef.current,
      current: workspaceSelected,
    });
    return changeBlockedText(Math.max(discarded.length, 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditingDashboard, isDirty, workspaceSelected]);
  // The editor's selection, for the grid, the cards and the widgets inside
  // them. `editing`: only while the dashboard is being edited (a crashed
  // widget's Remove); `changeBlocked`: why Change waits (the card's menu,
  // as the panel) — consolidation Phase 3P.
  // Move a widget to another page (the card's ⋮ → Move to page, the panel's
  // Page picker): the dashboard's pages and the move, for the cards.
  const moveToPageRef = useRef(null);
  const moveToPage = useCallback(
    (...args) => moveToPageRef.current && moveToPageRef.current(...args),
    [],
  );
  const pageChoices = useMemo(
    () =>
      [...(workspaceSelected?.pages || [])]
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((p) => ({ id: p.id, name: p.name || "Page" })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      (workspaceSelected?.pages || [])
        .map((p) => `${p.id}:${p.order}:${p.name}`)
        .join(","),
    ],
  );
  const editSelectionValue = useMemo(
    () => ({
      available: true,
      editing: isEditingDashboard,
      changeBlocked,
      selection: editSelection,
      related: editRelated,
      select: setEditSelection,
      pages: isEditingDashboard ? pageChoices : null,
      moveToPage: isEditingDashboard ? moveToPage : null,
    }),
    [
      editSelection,
      editRelated,
      isEditingDashboard,
      changeBlocked,
      pageChoices,
      moveToPage,
    ],
  );
  useEffect(() => {
    if (typeof globalThis !== "undefined") {
      globalThis.__dashboardDirtyId = dirtyWorkspaceId;
    }
    return () => {
      if (typeof globalThis !== "undefined") {
        globalThis.__dashboardDirtyId = null;
      }
    };
  }, [dirtyWorkspaceId]);

  // ─── First-run onboarding gate (Phase 3A) ────────────────────────
  // Decision fires exactly once per mount after the first workspaces
  // load completes. We need to wait for `isLoadingWorkspaces` to flip
  // true→false at least once; otherwise the gate reads workspaceConfig
  // at its initial empty value and would flash the modal on every
  // launch.
  //
  // Popout windows never show the modal — they're a slave to the
  // main window's onboarding decision and don't need their own gate.
  const onboardingCheckedRef = useRef(false);
  useEffect(() => {
    if (popout) {
      setIsOnboardingOpen(false);
      return;
    }
    if (onboardingCheckedRef.current) return;
    // Loading starts not-loading, so wait for a load to come back: before
    // it, the list is empty even with dashboards saved.
    if (isLoadingWorkspaces || !workspacesLoaded) return;
    onboardingCheckedRef.current = true;

    let cancelled = false;
    let decided = false;
    (async () => {
      try {
        const status = await window.mainApi?.onboarding?.getStatus?.();
        if (cancelled) return;
        decided = true;
        // Defense-in-depth: even if `workspaceConfig.length === 0`
        // briefly reads true during a race between `isLoadingWorkspaces`
        // and the workspace array populating, don't show the modal
        // if the user already has a Kitchen Sink dashboard installed
        // from the registry. Same dedupe rule the modal's install
        // path applies.
        const alreadyHasKitchenSink = workspaceConfig.some((ws) => {
          const pkg = ws?._dashboardConfig?.registryPackage;
          if (typeof pkg !== "string") return false;
          const trailing = pkg.includes("/") ? pkg.split("/").pop() : pkg;
          return trailing === "kitchen-sink";
        });
        if (
          status &&
          status.completed === false &&
          workspaceConfig.length === 0 &&
          !alreadyHasKitchenSink
        ) {
          setIsOnboardingOpen(true);
        } else {
          setIsOnboardingOpen(false);
        }
      } catch (err) {
        // If the IPC is missing (older host) or fails, never show the
        // modal — silent absence is the right default for any host
        // that hasn't wired the onboarding controller yet.
        console.warn("[DashboardStage] onboarding gate skipped:", err);
        if (!cancelled) {
          decided = true;
          setIsOnboardingOpen(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      // Superseded before deciding (the list changed): the next run
      // decides, with the newer list.
      if (!decided) onboardingCheckedRef.current = false;
    };
  }, [popout, isLoadingWorkspaces, workspacesLoaded, workspaceConfig.length]);

  useEffect(() => {
    console.log(
      "DASHBOARD ",
      menuItems,
      dashApi,
      pub,
      // settings,
      workspaceConfig,
      workspaceSelected,
      workspace,
    );
    console.log("dashboard use effect", workspaceSelected, workspace);
    isLoadingWorkspaces === false && loadWorkspaces();
    isLoadingMenuItems === false && loadMenuItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace]);

  // ─── Popout: auto-load workspace by ID ──────────────────────────
  useEffect(() => {
    if (!popout || popoutWorkspaceId === null) return;
    if (workspaceConfig.length === 0) return;

    const target = workspaceConfig.find((ws) => ws.id === popoutWorkspaceId);
    if (target) {
      handleOpenTab(target);
      if (window.mainApi?.popout?.setTitle) {
        window.mainApi.popout.setTitle(
          popoutWorkspaceId,
          target.name || "Untitled",
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popout, popoutWorkspaceId, workspaceConfig]);

  // ─── Listen for workspace:saved broadcasts (MCP tools, popouts) ──
  useEffect(() => {
    if (!window.mainApi?.on) return;

    const handler = () => {
      loadWorkspaces();
    };
    window.mainApi.on("workspace:saved", handler);
    return () => {
      if (window.mainApi?.removeListener) {
        window.mainApi.removeListener("workspace:saved", handler);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Listen for external "apply theme" requests ─────────────────
  // MCP-driven apply_theme updates settings in the main process; this
  // listener pulls the new theme into ThemeContext without a remount.
  useEffect(() => {
    const handler = (e) => {
      const themeKey = e?.detail?.themeKey;
      if (themeKey && typeof changeCurrentTheme === "function") {
        changeCurrentTheme(themeKey);
      }
    };
    window.addEventListener("dash:apply-theme", handler);
    return () => window.removeEventListener("dash:apply-theme", handler);
  }, [changeCurrentTheme]);

  // ─── Listen for "open Settings to create a provider of type X" ──
  // Dispatched by dash-electron's Widget Builder PreviewProviderPicker
  // when the user clicks "Add new <type>" because no instances of the
  // chosen type exist yet. Detail: { type, providerClass }. The
  // Widget Builder's own listener (in dash-electron/Dash.js) handles
  // closing the builder modal — this listener only opens Settings.
  // Through a ref: this listener is registered once, but openAppSettings now
  // reads the current tab and unsaved-edit state (it opens the Providers page).
  const openAppSettingsRef = useRef(openAppSettings);
  openAppSettingsRef.current = openAppSettings;
  useEffect(() => {
    const handler = (e) => {
      const { type, providerClass } = e?.detail || {};
      if (!type) return;
      openAppSettingsRef.current(
        "providers",
        null,
        true,
        type,
        providerClass || null,
      );
    };
    window.addEventListener("dash:open-settings-create-provider", handler);
    return () =>
      window.removeEventListener("dash:open-settings-create-provider", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Listen for "open Settings › Profiles to save or load one" ───
  // Dispatched by the updates dialog's profile actions (profileIntent.js);
  // the Profiles screen takes what to do from the intent.
  useEffect(() => {
    const handler = () => openAppSettingsRef.current("profiles");
    window.addEventListener("dash:open-profile-sync", handler);
    return () => window.removeEventListener("dash:open-profile-sync", handler);
  }, []);

  // ─── A widget updated while dashboards are open (DASH-254) ──────
  // Their copies follow its new defaults now, not after a reload. The one
  // being edited keeps its unsaved edits: read from the live refs and
  // written back to them, and the editor re-seeds from the tab.
  useEffect(() => {
    const handler = () => {
      // A setting still being typed in the widget panel goes into the
      // live refs first, so the re-seed below doesn't wipe it.
      if (typeof panelFlushRef.current === "function") panelFlushRef.current();
      const configOf = (item) => ComponentManager.config(item.component, item);
      // The copy taken on entering edit mode too: a followed default isn't
      // a change the user made, and Cancel puts back today's defaults.
      if (originalWorkspaceRef.current && !previewModeRef.current) {
        originalWorkspaceRef.current = refreshWorkspaceDefaults(
          originalWorkspaceRef.current,
          configOf,
        );
      }
      setShownDashboard((tab) => {
        if (!tab || !tab.workspace) return tab;
        const editing = !previewModeRef.current;
        const base = editing
          ? withLiveLayouts(tab.workspace, pageRefsMap, sidebarWorkspaceRef)
          : tab.workspace;
        const next = refreshWorkspaceDefaults(base, configOf);
        if (next === base) return tab;
        if (editing) syncLayoutRefs(next, { pageRefsMap, sidebarWorkspaceRef });
        return { ...tab, workspace: next };
      });
    };
    window.addEventListener("dash:widgets-updated", handler);
    return () => window.removeEventListener("dash:widgets-updated", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Listen for "dashboards changed on disk" ─────────────────────
  // Publishing a widget from the Widget Builder switches this computer's
  // dashboards to the published package (main process): re-read them, or
  // the next save would write the old package back.
  const loadWorkspacesRef = useRef(null);
  loadWorkspacesRef.current = loadWorkspaces;
  useEffect(() => {
    const handler = () => {
      if (loadWorkspacesRef.current) loadWorkspacesRef.current();
    };
    window.addEventListener("dash:workspaces-changed", handler);
    return () => window.removeEventListener("dash:workspaces-changed", handler);
  }, []);

  // ─── Listen for external "open workspace" requests ──────────────
  // Fired by: Dash.js notification click, MCP state-changed for
  // create_dashboard, etc. Any code that wants to switch the active
  // dashboard from outside this component dispatches
  //   window.dispatchEvent(new CustomEvent("dash:navigate-workspace",
  //     { detail: { workspaceId: <number> } }))
  // We record the requested ID and open it once it appears in
  // workspaceConfig — handles the case where the workspace was just
  // created and the config reload is still in flight.
  const [pendingOpenWorkspaceId, setPendingOpenWorkspaceId] = useState(null);
  useEffect(() => {
    const handler = (e) => {
      const id = e?.detail?.workspaceId;
      if (id != null) setPendingOpenWorkspaceId(Number(id));
    };
    window.addEventListener("dash:navigate-workspace", handler);
    return () => window.removeEventListener("dash:navigate-workspace", handler);
  }, []);
  useEffect(() => {
    if (pendingOpenWorkspaceId == null) return;
    const ws = workspaceConfig.find(
      (w) => Number(w.id) === Number(pendingOpenWorkspaceId),
    );
    if (ws) {
      // From outside (an agent, MCP): unsaved edits on the dashboard shown
      // ask first — there's no tab to keep them in (DASH-292).
      handleOpenTabGuarded(ws);
      setPendingOpenWorkspaceId(null);
    }
    // If not found yet, keep the pending ID and wait for the next
    // workspaceConfig update (workspace:saved triggers a reload).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpenWorkspaceId, workspaceConfig]);

  // ─── Session save (continuous) ──────────────────────────────────
  // The dashboard shown comes back next launch. Only once the saved
  // session has been read: saving the first render's empty state used to
  // overwrite it before restore ran (after dashboards load), so nothing
  // ever came back. `sessionReady` re-runs this then.
  const [sessionReady, setSessionReady] = useState(false);
  useEffect(() => {
    if (popout || !sessionRestored.current) return;
    window.mainApi?.session?.saveState(
      shownId == null ? [] : [shownId],
      shownId,
    );
  }, [shownId, popout, sessionReady]);

  // ─── Session restore on launch ─────────────────────────────────
  useEffect(() => {
    if (popout || workspaceConfig.length === 0 || sessionRestored.current)
      return;
    sessionRestored.current = true;

    const done = () => setSessionReady(true);
    const session = window.mainApi?.session;
    if (!session?.getState) {
      done();
      return;
    }
    session.getState().then((state) => {
      if (!state?.openTabIds?.length) {
        done();
        return;
      }
      // The dashboard that was shown — or, from a session saved with
      // tabs, the last one still there. Page ids ("page:bots") match no
      // dashboard and are dropped.
      const ws = restoreShown(state, workspaceConfig);
      if (ws) {
        setShownDashboard({
          id: ws.id,
          name: ws.name || "Untitled",
          workspace: ws,
        });
        setPreviewMode(true);
      }
      window.mainApi?.session?.clearState();
      done();
    }, done);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceConfig, popout]);

  // ─── Auth status check (for sidebar) ────────────────────────────
  useEffect(() => {
    if (popout) return;
    let cancelled = false;

    async function checkAuth() {
      try {
        const status = await window.mainApi?.registryAuth?.getStatus();
        if (cancelled) return;
        if (status?.authenticated) {
          const profile = await window.mainApi?.registryAuth?.getProfile();
          if (cancelled) return;
          if (profile) {
            setAuthProfile(profile);
            setAuthStatus("authenticated");
          } else {
            setAuthStatus("unauthenticated");
          }
        } else {
          setAuthStatus("unauthenticated");
        }
      } catch {
        if (!cancelled) setAuthStatus("unauthenticated");
      }
    }

    checkAuth();
    return () => {
      cancelled = true;
    };
  }, [popout]);

  // ─── Cross-container widget drag/drop ─────────────────────────────
  // Each LayoutBuilder (main dashboard + pinned sidebar) only owns one
  // bucket of the workspace. A drop across them (sidebar ↔ main grid)
  // fires a "dash:cross-container-widget-move" window CustomEvent from
  // LayoutGridContainer's drop handler. We listen here, at the level
  // that owns the full workspace, rewire both grid cells + move the
  // widget layout item between buckets via moveWidgetAcrossContainers,
  // and save once.
  useEffect(() => {
    if (popout) return;
    const handler = (e) => {
      const detail = e?.detail || {};
      if (!workspaceSelected) return;

      // CRITICAL: LayoutBuilder edits (deletes, same-container moves,
      // new widget drops) live in each LayoutBuilder's internal state
      // and propagate upward only via refs — they never write back
      // into `workspaceSelected`. So we must overlay the LIVE refs
      // before applying the cross-container move, otherwise we'd base
      // the move on stale state and clobber the user's unsaved edits
      // (they'd see deleted widgets reappear after a cross-container
      // drop). This mirrors `handleClickSaveWorkspace`'s own logic.
      let liveWorkspace = JSON.parse(JSON.stringify(workspaceSelected));
      liveWorkspace.pages = (liveWorkspace.pages || []).map((page) => {
        const pageRef = pageRefsMap.current[page.id];
        const liveLayout = pageRef?.current?.layout;
        return liveLayout ? { ...page, layout: liveLayout } : page;
      });
      if (
        sidebarWorkspaceRef.current?.layout &&
        Array.isArray(sidebarWorkspaceRef.current.layout)
      ) {
        liveWorkspace.sidebarLayout = sidebarWorkspaceRef.current.layout;
      }

      const updated = moveWidgetAcrossContainers(
        liveWorkspace,
        detail.sourceGridContainerId,
        detail.sourceCellNumber,
        detail.targetGridContainerId,
        detail.targetCellNumber,
      );
      if (!updated) {
        console.warn(
          "[DashboardStage] cross-container move failed — grid containers not found",
          detail,
        );
        return;
      }

      // Sync the refs so when LayoutBuilder's useEffect re-seeds
      // currentWorkspace from the new workspace prop below, and the
      // refs are also updated for the next save/cross-move.
      (updated.pages || []).forEach((page) => {
        if (!pageRefsMap.current[page.id]) {
          pageRefsMap.current[page.id] = { current: null };
        }
        pageRefsMap.current[page.id].current = { layout: page.layout };
      });
      if (sidebarWorkspaceRef.current) {
        sidebarWorkspaceRef.current = {
          ...(sidebarWorkspaceRef.current || {}),
          layout: updated.sidebarLayout || [],
        };
      }

      // Reconcile cross-widget state before persisting. Cross-container
      // moves can orphan listener bindings and provider entries when a
      // widget ends up outside the layout during the move.
      const reconciled = reconcileWorkspaceAfterLayoutChange(updated);
      // Moves only happen while editing: stage like any other edit. (This
      // used to save the whole dashboard on the spot, committing every
      // other unsaved edit even if the user then pressed Cancel.)
      stageWorkspaceEdit(reconciled);
    };
    window.addEventListener("dash:cross-container-widget-move", handler);
    return () =>
      window.removeEventListener("dash:cross-container-widget-move", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popout, workspaceSelected, dashApi, credentials?.appId]);

  // ─── Showing a dashboard ──────────────────────────────────────────

  // Shows a dashboard (fresh data, also when it's the one shown). The left
  // nav marks it; there are no tabs to keep (DASH-292).
  function handleOpenTab(workspaceItem) {
    if (!workspaceItem) return;
    setShownDashboard({
      id: workspaceItem.id,
      name: workspaceItem.name || "Untitled",
      workspace: workspaceItem,
    });
    setPreviewMode(true);
  }

  // Guarded variant of handleOpenTab for user-driven entry points
  // (sidebar dashboard list, recents). If the user is mid-edit with
  // unsaved changes AND the request would navigate to a DIFFERENT
  // workspace than the currently active tab, surface the discard
  // confirmation modal instead of switching immediately.
  //
  // Programmatic callers (post-create auto-open, popout init, the
  // wizard's create-then-open flow) keep calling `handleOpenTab`
  // directly — they only fire after an explicit save and have no
  // dirty state to lose.
  function handleOpenTabGuarded(workspaceItem) {
    if (!workspaceItem) return;
    const switchingAway = shownId != null && shownId !== workspaceItem.id;
    if (isDirty && switchingAway) {
      setPendingNavigation({
        kind: "open-workspace",
        workspace: workspaceItem,
      });
      return;
    }
    // Unsaved bot edits in the Bots view ask too (never both: the Bots view
    // only shows outside edit mode).
    if (switchingAway) {
      leaveBotsGuarded(() => handleOpenTab(workspaceItem));
      return;
    }
    handleOpenTab(workspaceItem);
  }

  // The dashboard shown goes away (DashboardActionsApi's close).
  function handleCloseDashboard() {
    if (!previewModeRef.current) leaveEditor();
    setShownDashboard(null);
  }

  // ─── Manage pages (DASH-292: in Settings) ────────────────────────
  // A page opens in the Settings window, over the dashboard — nothing is
  // left, so nothing unsaved is asked about. `opts` carries deep links.
  // A Manage page's way to a dashboard: Settings closes, then it opens.
  const fromSettings =
    (fn) =>
    (...args) => {
      setIsAppSettingsOpen(false);
      return fn(...args);
    };

  function handleOpenPage(key, opts = {}) {
    // Used once: a plain Dashboards click opens on All dashboards.
    setFolderLink(opts.folderLink || null);
    if (opts.providerLink) setProviderLink(opts.providerLink);
    if (opts.widgetLink) setWidgetLink(opts.widgetLink);
    if (opts.issueLink) setIssueLink(opts.issueLink);
    if (opts.jobLink) setJobLink(opts.jobLink);
    if (opts.botsLink) setBotsLink(opts.botsLink);
    setAppSettingsInitialSection(key);
    setAppSettingsSeq((n) => n + 1);
    setIsAppSettingsOpen(true);
  }

  // ─── Dashboards page actions (app-navigation NAV-005 AC3) ───────
  // "Bots view": open the dashboard's tab already in its Bots view.
  function handleOpenDashboardBotsView(ws) {
    if (!ws) return;
    setStageModeByWorkspace((prev) => ({ ...prev, [ws.id]: "bots" }));
    handleOpenTabGuarded(ws);
  }

  // Bots page (NAV-006): open the bot's team in its Bots view, on that bot.
  function handleOpenBotInBotsView(ws, botId) {
    if (!ws) return;
    focusBot(ws.id, botId);
    handleOpenTabGuarded(ws);
  }

  // "Dashboard Config": open the dashboard; once it's showing (the effect
  // below), enter edit mode the usual way and open Config.
  const [pendingConfigFor, setPendingConfigFor] = useState(null);
  function handleOpenDashboardConfig(ws) {
    if (!ws) return;
    setPendingConfigFor(ws.id);
    handleOpenTabGuarded(ws);
  }

  // Update the shown dashboard when its workspace changes
  function updateTabWorkspace(ws) {
    if (!ws) return;
    setShownDashboard((tab) =>
      tab && tab.id === ws.id
        ? { ...tab, name: ws.name || "Untitled", workspace: ws }
        : tab,
    );
  }

  // While editing, a change made outside LayoutBuilder (provider pick,
  // Dashboard Config bulk edit, grid ↔ sidebar move) waits for Save like
  // every other edit: update the tab, mirror its layouts into the refs Save
  // reads, and mark the dashboard dirty so Cancel can undo it.
  function stageWorkspaceEdit(ws) {
    if (!ws) return;
    updateTabWorkspace(ws);
    syncLayoutRefs(ws, { pageRefsMap, sidebarWorkspaceRef });
    setIsDirty(true);
  }

  // ─── Making something (create-entry CRE-001 / CRE-008; lead workspace) ──

  // Making something opens the Create window (lead-workspace release 8):
  // the palette's Create… on the kinds, New Dashboard on its ways; the
  // pages' New buttons and an empty cell too (`dash:open-workspace`).
  const openCreateWindow = () => openCreate();
  const openNewDashboard = () =>
    openCreate({ making: { kind: "dashboard", from: "nav" } });
  // ⌘N (Mac) / Ctrl+N starts a Dash Lead conversation — not while
  // editing a dashboard, nor over another dialog; never in a popout. On a
  // Mac, Ctrl+N stays the text fields' "next line".
  const editingRef = useRef(isEditingDashboard);
  editingRef.current = isEditingDashboard;
  useEffect(() => {
    if (popout) return undefined;
    const isMac =
      typeof navigator !== "undefined" &&
      /Mac/i.test(navigator.platform || navigator.userAgent || "");
    const onKey = (e) => {
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (
        !mod ||
        e.shiftKey ||
        e.altKey ||
        e.repeat ||
        (e.key !== "n" && e.key !== "N")
      ) {
        return;
      }
      if (editingRef.current) return;
      if (document.querySelector('[role="dialog"]')) return;
      // Words being typed to the Planner stay (DASH-291).
      const typing = document.querySelectorAll(
        '[data-testid="planner-rail"] textarea',
      );
      if ([...typing].some((t) => t.value && t.value.trim())) return;
      e.preventDefault();
      setWorkspaceRequest({ key: "role:dashlead", seq: Date.now() });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [popout]);

  // A blank dashboard opens in Edit on Add; rename it in the Dashboard tab.
  async function handleCreateBlankDashboard() {
    const menuId = menuItems && menuItems.length > 0 ? menuItems[0].id : 1;
    try {
      await handleCreateFromTemplate(
        createLayoutFromTemplate(layoutTemplates[0], menuId),
        themeKey || null,
        // Told apart from the blank ones already there ("… 2").
        untitledDashboardName(workspaceConfig),
      );
    } catch (e) {
      console.error("Failed to create dashboard:", e);
      window.dispatchEvent(
        new CustomEvent("dash:notify", {
          detail: {
            type: "error",
            message: "Couldn't create the dashboard. Try again.",
          },
        }),
      );
    }
  }

  // Start from's no-AI starts (lead-workspace release 6c — the Create
  // window's, until it was retired): a blank dashboard opens in Edit; a
  // dashboard file opens the New Dashboard modal on its import step. Widget
  // installs and themes are on their own pages.
  function handleStartWithoutAi(key) {
    if (key === "blank-dashboard") {
      handleCreateBlankDashboard();
    } else if (key === "import-dashboard") {
      setLayoutInitialMethod("import");
      setIsLayoutPickerOpen(true);
    }
  }

  // Create's Copy one of your dashboards: saved as a new dashboard (as the
  // Dashboards page's Duplicate), then opened. Rejects on a failed save.
  async function handleDuplicateDashboard(ws, prepared = null) {
    // Create's copy brings its team: the copy it prepared (release 8).
    const copy = prepared || dashboardCopy(ws);
    await saveNewWorkspace({
      dashApi,
      appId: credentials?.appId,
      workspace: copy,
    });
    loadWorkspaces();
    handleOpenTabGuarded(copy);
    return copy;
  }

  // A dashboard a plan build made (phase 4d): open it, live (not the editor).
  async function handleOpenBuiltDashboard(workspaceId) {
    try {
      const res = await window.mainApi.workspace.listWorkspacesForApplication(
        credentials?.appId,
      );
      const list = Array.isArray(res) ? res : (res && res.workspaces) || [];
      const ws = list.find((w) => String(w.id) === String(workspaceId));
      loadWorkspaces();
      // Unsaved edits elsewhere ask first (DASH-292).
      if (ws) handleOpenTabGuarded(ws);
    } catch (_e) {
      loadWorkspaces();
    }
  }

  // Saves the new dashboard before opening it, so it survives a reload.
  // Rejects on a failed save — the wizard shows the error.
  async function handleCreateFromTemplate(
    layoutObjOrArray,
    themeKey = null,
    name = null,
  ) {
    const layout = Array.isArray(layoutObjOrArray)
      ? layoutObjOrArray
      : [layoutObjOrArray];
    const newWorkspace = WorkspaceModel({
      layout,
      themeKey,
      menuId: layout[0].menuId,
      name: name || undefined,
    });
    await saveNewWorkspace({
      dashApi,
      appId: credentials?.appId,
      workspace: newWorkspace,
    });
    loadWorkspaces();
    handleOpenTab(newWorkspace);
    // Opens in Edit: snapshot it as Edit does, or Cancel has nothing to go
    // back to and keeps every change (found live, Phase 2b).
    originalWorkspaceRef.current = deepCopy(newWorkspace);
    setIsDirty(false);
    setPreviewMode(false);
    return { success: true, workspace: newWorkspace };
  }

  // ─── Workspace Loading ────────────────────────────────────────────

  function loadWorkspaces() {
    try {
      console.log("1. Loading Workspaces =========================");
      setIsLoadingWorkspaces(() => true);

      if (dashApi && credentials) {
        dashApi.listWorkspaces(
          credentials.appId,
          handleLoadWorkspacesComplete,
          handleLoadWorkspacesError,
        );
      }
    } catch (e) {
      console.log("failed loadWorkspaces ", e.message);
    }
  }

  function handleLoadWorkspacesComplete(e, message) {
    try {
      console.log("handleLoadWorkspacesComplete called", e, message);
      console.log("workspaces array length:", message["workspaces"]?.length);
      const workspaces = deepCopy(message["workspaces"]);
      // LayoutModel returns null when normalization throws (e.g. a
      // widget config that references a component the registry can't
      // resolve yet — common right after a fresh dashboard install
      // where some widgets are still downloading). Filter nulls so
      // every renderer that walks the layout sees only well-formed
      // items and never crashes on `Cannot read properties of null
      // (reading 'type')` or similar.
      const workspacesTemp = workspaces.map((ws) => {
        ws["layout"] = (ws["layout"] || [])
          .map((layoutOG) => LayoutModel(layoutOG, workspaces, ws["id"]))
          .filter((item) => item != null);
        if (ws.pages && Array.isArray(ws.pages)) {
          ws.pages = ws.pages.map((page) => {
            if (page.layout && Array.isArray(page.layout)) {
              page.layout = page.layout
                .map((layoutOG) => LayoutModel(layoutOG, workspaces, ws["id"]))
                .filter((item) => item != null);
            }
            return page;
          });
        }
        if (ws.sidebarLayout && Array.isArray(ws.sidebarLayout)) {
          ws.sidebarLayout = ws.sidebarLayout
            .map((layoutOG) => LayoutModel(layoutOG, workspaces, ws["id"]))
            .filter((item) => item != null);
        }
        return WorkspaceModel(ws);
      });

      console.log(
        "Setting workspaceConfig with",
        workspacesTemp.length,
        "workspaces:",
        workspacesTemp,
      );
      setWorkspaceConfig(() => workspacesTemp);
      // Also sync fresh data into the dashboard shown. Without this,
      // MCP-driven mutations (update_layout, add_widget, etc.) update the
      // config but the shown one keeps its stale snapshot.
      // A deleted dashboard stops showing here (syncShown). One that was
      // never saved (loaded from a file, still being edited) isn't in the
      // list and stays.
      setShownDashboard((prev) => {
        const unsaved = prev && !savedTabIdsRef.current.has(Number(prev.id));
        const next = syncShown(prev, workspacesTemp, unsaved);
        for (const w of workspacesTemp)
          savedTabIdsRef.current.add(Number(w.id));
        // The dashboard being edited was deleted: leave the editor.
        if (prev && !next && !previewModeRef.current) leaveEditor();
        return next;
      });
      setIsLoadingWorkspaces(false);
      setWorkspacesLoaded(true);
    } catch (e) {
      console.log("handle load workspaces complete ERROR", e.message);
    }
  }

  function handleLoadWorkspacesError(e, message) {
    console.log("handleLoadWorkspacesError called", e, message);
    setWorkspaceConfig([]);
  }

  function handleWorkspaceChange(ws) {
    console.log(" dashboard workspace change", ws);
    if (ws) {
      const wsModel = WorkspaceModel(ws);
      setPreviewMode(() => false);
      // LayoutBuilder fired a mutation (widget drag/drop/swap/delete).
      // Mark the workspace dirty so the navigation + close guards fire.
      setIsDirty(true);

      // Update the shown dashboard's workspace reference
      setShownDashboard((tab) =>
        tab
          ? { ...tab, name: wsModel.name || "Untitled", workspace: wsModel }
          : tab,
      );

      // Mirror the change into the layout refs so the save path always
      // sees the same truth regardless of whether it reads from refs or
      // state. Previously a mutation that propagated via
      // onWorkspaceChange (drag-drop, swap, place, delete) would update
      // the shown dashboard but leave sidebarWorkspaceRef/pageRefsMap stale, and
      // `handleClickSaveWorkspace` reads from those refs FIRST — so it
      // clobbered the new sidebarLayout with the stale ref contents on
      // save. Keeping everything in sync here closes that window.
      syncLayoutRefs(wsModel, { pageRefsMap, sidebarWorkspaceRef });
    }
  }

  function handleProviderSelect(event) {
    /**
     * Callback from ProviderErrorBoundary when user selects a provider
     * event: { widgetId, selectedProviders: { "algolia": "Provider Name", ... } }
     *
     * Updates workspace.selectedProviders[widgetId] with the provider selections
     * and persists to dashboard config.
     *
     * Note: Credentials are stored separately in providers.json (encrypted)
     * This only stores the selected provider NAMES, not credentials.
     */
    console.log("Provider selected:", event);
    const { widgetId, selectedProviders: updatedProviders } = event;

    if (workspaceSelected && widgetId) {
      // Build widget-specific provider selections
      const currentSelections = workspaceSelected.selectedProviders || {};
      const updatedWorkspace = {
        ...workspaceSelected,
        selectedProviders: {
          ...currentSelections,
          [widgetId]: updatedProviders, // Store provider selections keyed by widgetId
        },
      };

      const reconciled = reconcileWorkspaceAfterLayoutChange(updatedWorkspace);
      // Editing: wait for Save (Cancel must be able to undo it).
      if (!previewModeRef.current) {
        stageWorkspaceEdit(reconciled);
        return;
      }
      // Not editing: a one-off pick, saved straight away.
      saveRightAway(reconciled, "provider");
    }
  }

  // Phase 1e: a change made outside Edit shows at once and is saved straight
  // away. If the save fails, the screen goes back to what's saved and the
  // user is told — it never shows a change that didn't happen.
  function saveRightAway(reconciled, what, onSaved = () => {}) {
    const before = workspaceSelected;
    updateTabWorkspace(reconciled);
    const failed = (_e, error) => {
      if (before) updateTabWorkspace(before);
      notifySaveError(`Couldn't save the ${what} change`, error);
    };
    try {
      dashApi.saveWorkspace(credentials.appId, reconciled, onSaved, failed);
    } catch (e) {
      failed(null, e);
    }
  }

  function notifySaveError(title, error, next = "Try again.") {
    const reason = saveErrorText(error).replace(/\.+$/, "");
    window.dispatchEvent(
      new CustomEvent("dash:notify", {
        detail: {
          type: "error",
          title,
          message: reason ? `${reason}. ${next}` : next,
          duration: 8000,
        },
      }),
    );
  }

  // ─── Bulk provider binding save (Dashboard Config modal) ──────────
  // Takes [{ widgetId, providerType, providerName }] and writes the
  // updated workspace ONCE via saveWorkspace — avoids N round-trips
  // that the per-widget handleProviderSelect would produce for a
  // bulk-assign.
  function handleBulkProviderBindings(changes) {
    if (!Array.isArray(changes) || changes.length === 0) return;
    if (!workspaceSelected || !dashApi || !credentials?.appId) return;

    // Write through to BOTH layers — workspace.selectedProviders[id]
    // (layer 2) AND every matching layout item's selectedProviders
    // (layer 1). Without the layer-1 write, a stale per-widget
    // value silently shadows the bulk pick because resolveProviderName
    // checks layer 1 first. See `applyBulkProviderBindings` for the
    // full rationale.
    const updatedWorkspace = applyBulkProviderBindings(
      workspaceSelected,
      changes,
    );
    if (updatedWorkspace === workspaceSelected) return; // no-op
    const reconciled = reconcileWorkspaceAfterLayoutChange(updatedWorkspace);
    // Editing: wait for Save (Cancel must be able to undo it).
    if (!previewModeRef.current) {
      stageWorkspaceEdit(reconciled);
      return;
    }
    saveRightAway(reconciled, "provider");
  }

  // ─── Bulk widget userPrefs save ───────────────────────────────────
  // Takes an array of `{ widgetId, key, value }` from the Dashboard
  // Config modal's Widgets tab and writes every change to the correct
  // widget instance's `userPrefs` in one workspace mutation. Mirrors
  // the pattern in handleBulkProviderBindings — the Widgets tab stages
  // edits in-memory so a bulk-apply across many widgets persists as a
  // single saveWorkspace round-trip instead of N.
  function handleBulkUserPrefs(changes) {
    if (!Array.isArray(changes) || changes.length === 0) return;
    if (!workspaceSelected || !dashApi || !credentials?.appId) return;

    // Pure utility — given the staged change set, returns a new
    // workspace with userPrefs patched on each matching widget.
    // Identity matches `WidgetsTab.widgets[].id` (uuidString → uuid
    // → id) AND tolerates string/number id mismatches that can sneak
    // in through React state serialization.
    const updatedWorkspace = applyBulkUserPrefs(workspaceSelected, changes);
    const reconciled = reconcileWorkspaceAfterLayoutChange(updatedWorkspace);
    // Editing: wait for Save (Cancel must be able to undo it).
    if (!previewModeRef.current) {
      stageWorkspaceEdit(reconciled);
      return;
    }
    saveRightAway(reconciled, "widget settings");
  }

  // ─── Bulk listener binding save ──────────────────────────────────
  // Takes { adds, removes } from the Dashboard Config modal's
  // Listeners tab and writes the updated workspace once. Applies the
  // delta via applyWiringChanges (uses item.listeners directly so the
  // existing PanelEditItemHandlers / runtime stays consistent).
  function handleBulkListenerBindings(changes) {
    if (!workspaceSelected || !dashApi || !credentials?.appId) return;
    if (
      !changes ||
      ((!changes.adds || changes.adds.length === 0) &&
        (!changes.removes || changes.removes.length === 0))
    ) {
      return;
    }

    const updatedWorkspace = applyWiringChanges(workspaceSelected, changes);
    const reconciled = reconcileWorkspaceAfterLayoutChange(updatedWorkspace);
    // Editing: wait for Save (Cancel must be able to undo it).
    if (!previewModeRef.current) {
      stageWorkspaceEdit(reconciled);
      return;
    }
    saveRightAway(reconciled, "listener");
  }

  // ─── Dashboard settings' Save (DASH-289) ──────────────────────────
  // One Save may carry provider choices, listener changes and widget
  // settings from several pages: applied to one workspace in turn,
  // reconciled once, then staged (while editing) or saved once — the
  // three handlers above each start from the same workspace, so calling
  // them one after another kept only the last.
  function handleSaveDashboardSettings(changes) {
    if (!workspaceSelected || !dashApi || !credentials?.appId) return;
    if (noDashboardSettings(changes)) return;
    const updatedWorkspace = applyDashboardSettings(workspaceSelected, changes);
    if (updatedWorkspace === workspaceSelected) return;
    const reconciled = reconcileWorkspaceAfterLayoutChange(updatedWorkspace);
    // Editing: wait for Save (Cancel must be able to undo it).
    if (!previewModeRef.current) {
      copyGeneral(currentWorkspaceRef.current, reconciled, changes);
      stageWorkspaceEdit(reconciled);
      return;
    }
    const r = { pageRefsMap, sidebarWorkspaceRef };
    const after = generalSaved(changes, reconciled, r, loadWorkspaces);
    saveRightAway(reconciled, "dashboard settings", after);
  }

  // A widget the Dash team just changed to show what a bot sends: its
  // listener goes in now. While the dashboard is being edited (a copy was
  // put in the widget's place) it waits for the edit's Save; otherwise it's
  // saved right away. detail: { workspaceId, itemId, botId, ref, event,
  // handlerName, botName }
  const wireRef = useRef(null);
  wireRef.current = (d) => {
    if (!d || d.itemId == null || !d.handlerName || !d.botId || !d.event) {
      return;
    }
    const ws = (workspaceConfig || []).find(
      (w) => w && String(w.id) === String(d.workspaceId),
    );
    if (!ws || !dashApi || !credentials?.appId) return;
    const change = {
      adds: [
        {
          receiverItemId: String(d.itemId),
          handlerName: d.handlerName,
          sourceComponent: `bot:${d.ref}`,
          sourceItemId: d.botId,
          eventName: d.event,
        },
      ],
    };
    const here =
      workspaceSelected && String(workspaceSelected.id) === String(ws.id);
    if (here) {
      const next = reconcileWorkspaceAfterLayoutChange(
        applyWiringChanges(workspaceSelected, change),
      );
      if (!previewModeRef.current) {
        stageWorkspaceEdit(next);
        return;
      }
      saveRightAway(next, "listener");
      return;
    }
    try {
      // Not the dashboard on screen: its saved copy changes, and the
      // reload refreshes any tab that has it open.
      dashApi.saveWorkspace(
        credentials.appId,
        reconcileWorkspaceAfterLayoutChange(applyWiringChanges(ws, change)),
        () => loadWorkspaces(),
        (_e, error) =>
          notifySaveError(
            `Couldn't connect ${d.botName || "the bot"} to the widget`,
            error,
            "Drag the line again on the Bots diagram.",
          ),
      );
    } catch (e) {
      notifySaveError("Couldn't connect the bot to the widget", e);
    }
  };
  useEffect(() => {
    const handler = (e) => wireRef.current(e && e.detail);
    window.addEventListener("dash:wire-bot-to-widget", handler);
    return () => window.removeEventListener("dash:wire-bot-to-widget", handler);
  }, []);

  // ─── Unresolved providers + listener orphans (modal + auto-open) ─
  const unresolvedProviders = useMemo(
    () =>
      getUnresolvedProviders({
        workspace: workspaceSelected,
        appProviders: appContext?.providers || {},
        providersLoaded: appContext?.providersLoaded,
        // Use ComponentManager.config so a legacy layout referencing
        // a bare component name (`"PipelineKanban"`) still resolves
        // to its scoped registration. Direct `componentMap[name]`
        // returns undefined after the v0.1.432 scoped-IDs migration.
        getWidgetRequirements: (name) =>
          (name && ComponentManager.config(name)?.providers) || [],
      }),
    [workspaceSelected, appContext?.providers, appContext?.providersLoaded],
  );
  const unresolvedProvidersCount = unresolvedProviders.length;
  // Listener orphans are pruned in WorkspaceModel / DashboardModel at
  // load time, so the badge only counts unresolved provider bindings.
  const unresolvedCount = unresolvedProvidersCount;

  // (No auto-open.) Earlier versions popped the modal on first load
  // when anything was unresolved — turned out to be jarring,
  // especially on dashboards that had a long-standing orphan list.
  // Awareness is delivered passively now: the gear icon's amber dot
  // and the banner. The user opens the modal when they're ready.

  // ─── Sidebar State ────────────────────────────────────────────────
  const sidebarEnabled = workspaceSelected?.sidebarEnabled || false;
  const sidebarLayout = workspaceSelected?.sidebarLayout || [];
  const sidebarWidth = workspaceSelected?.sidebarWidth || 280;
  const sidebarWorkspaceRef = useRef(null);

  function handleSidebarToggle(enabled) {
    if (!workspaceSelected) return;
    handleWorkspaceChange({
      ...workspaceSelected,
      sidebarEnabled: enabled,
    });
  }

  // ─── Page State ──────────────────────────────────────────────────
  const [activePageId, setActivePageId] = useState(null);

  // Page history stack for goBack() — pushes the previous page id
  // whenever a navigation happens through navigateToPage().
  const pageHistoryRef = useRef([]);

  // Reset local activePageId when the active tab changes so the next
  // render falls back to the new workspace's saved activePageId
  // (or its first page). Without this, a stale activePageId from a
  // previously-active dashboard would prevent the new dashboard's
  // pages from rendering (no page matches → all hidden).
  useEffect(() => {
    setActivePageId(null);
    pageHistoryRef.current = [];
  }, [shownId]);

  // Wrapper that records history before switching pages.
  // Pass recordHistory=false to switch without recording (e.g. for goBack).
  const navigateToPage = useCallback(
    (pageId, recordHistory = true) => {
      if (!pageId) return;
      if (recordHistory) {
        const prevId =
          activePageId ||
          workspaceSelected?.activePageId ||
          (workspaceSelected?.pages?.[0]?.id ?? null);
        if (prevId && prevId !== pageId) {
          pageHistoryRef.current.push(prevId);
        }
      }
      setActivePageId(pageId);
    },
    [activePageId, workspaceSelected?.activePageId, workspaceSelected?.pages],
  );

  // Listen for programmatic page switches via DashboardActionsApi
  useEffect(() => {
    function onSwitchPage(e) {
      const { pageId, pageName } = e.detail || {};
      if (pageId) {
        navigateToPage(pageId);
      } else if (pageName) {
        const pages = workspaceSelected?.pages || [];
        const match = pages.find(
          (p) => p.name.toLowerCase() === pageName.toLowerCase(),
        );
        if (match) navigateToPage(match.id);
      }
    }
    window.addEventListener("dash:switch-page", onSwitchPage);
    return () => window.removeEventListener("dash:switch-page", onSwitchPage);
  }, [workspaceSelected?.pages, navigateToPage]);

  // Listen for runtime UX actions: goBack, sidebar control, notify
  useEffect(() => {
    function onGoBack() {
      const prev = pageHistoryRef.current.pop();
      if (prev) setActivePageId(prev); // bypass history recording
    }
    function onSetNavSidebar(e) {
      setSidebarCollapsed(!!e.detail?.collapsed);
    }
    function onToggleNavSidebar() {
      setSidebarCollapsed((c) => !c);
    }
    function onNotify(e) {
      const id = `${Date.now()}-${Math.random()}`;
      const toast = { id, ...(e.detail || {}) };
      setToasts((prev) => [...prev, toast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, toast.duration || 4000);
    }
    window.addEventListener("dash:go-back", onGoBack);
    window.addEventListener("dash:set-nav-sidebar", onSetNavSidebar);
    window.addEventListener("dash:toggle-nav-sidebar", onToggleNavSidebar);
    window.addEventListener("dash:notify", onNotify);
    return () => {
      window.removeEventListener("dash:go-back", onGoBack);
      window.removeEventListener("dash:set-nav-sidebar", onSetNavSidebar);
      window.removeEventListener("dash:toggle-nav-sidebar", onToggleNavSidebar);
      window.removeEventListener("dash:notify", onNotify);
    };
  }, []);

  const workspacePages = workspaceSelected?.pages || [];

  // Memoize sorted pages so page object references stay stable across re-renders.
  // Depend on `workspaceSelected` so the memo invalidates whenever the workspace
  // is refreshed (e.g. after an MCP-driven layout/widget change). Without this,
  // PageLayoutBuilder's React.memo would see the same page reference and skip
  // re-rendering even though the page's layout array changed underneath.
  const sortedPagesForRender = useMemo(
    () => [...workspacePages].sort((a, b) => (a.order || 0) - (b.order || 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      workspaceSelected,
      workspacePages.length,
      workspacePages.map((p) => `${p.id}:${p.order}:${p.name}`).join(","),
    ],
  );
  const currentActivePageId =
    activePageId ||
    workspaceSelected?.activePageId ||
    (workspacePages[0]?.id ?? null);
  // For an empty cell's and a widget's doors (registered once, above).
  activePageRef.current = currentActivePageId;

  // The add flows while viewing (DASH-315): an empty cell's "+ Add
  // something here", the gallery, Try with your data, the lead's preview.
  const { addInPlace, modals: addFlowModals } = useAddFlows({
    dashboard: workspaceSelected,
    pageId: currentActivePageId,
    enabled:
      !popout &&
      previewMode &&
      !isEditingDashboard &&
      stageMode === "dashboard" &&
      !!workspaceSelected,
    canSave: !!(dashApi && credentials?.appId),
    save: (next) =>
      saveRightAway(reconcileWorkspaceAfterLayoutChange(next), "widget"),
    openProviders: () => openAppSettings("providers"),
  });

  // Stable refs for tab/dashboard handlers so the open/close-dashboard
  // listener doesn't have to re-subscribe on every render.
  const handleCloseTabRef = useRef(null);
  const workspaceConfigRef = useRef([]);
  const shownDashboardRef = useRef(null);
  // Dashboard ids seen in a saved list: one missing from a later list was
  // deleted; one never seen was never saved (and it stays shown).
  const savedTabIdsRef = useRef(new Set());
  const handleOpenTabGuardedRef = useRef(null);
  handleOpenTabGuardedRef.current = handleOpenTabGuarded;
  const handleOpenBuiltRef = useRef(null);
  handleOpenBuiltRef.current = handleOpenBuiltDashboard;
  handleCloseTabRef.current = handleCloseDashboard;
  workspaceConfigRef.current = workspaceConfig;
  shownDashboardRef.current = shownDashboard;

  // Listen for open/close dashboard actions via DashboardActionsApi
  useEffect(() => {
    function onOpen(e) {
      const name = e.detail?.name;
      if (!name) return;
      const ws = (workspaceConfigRef.current || []).find(
        (w) => (w.name || "").toLowerCase() === name.toLowerCase(),
      );
      if (ws && handleOpenTabGuardedRef.current)
        handleOpenTabGuardedRef.current(ws);
    }
    function onClose(e) {
      // The dashboard shown — by name, only if it's that one.
      const shown = shownDashboardRef.current;
      if (!shown || !handleCloseTabRef.current) return;
      const name = e.detail?.name;
      if (name && (shown.name || "").toLowerCase() !== name.toLowerCase())
        return;
      handleCloseTabRef.current();
    }
    // A dashboard a plan build just made, by id — Go to dashboard in the
    // dock's Create panel (4e-2).
    function onOpenBuilt(e) {
      const id = e.detail?.id;
      if (id != null && handleOpenBuiltRef.current) {
        handleOpenBuiltRef.current(id);
      }
    }
    window.addEventListener("dash:open-dashboard", onOpen);
    window.addEventListener("dash:close-dashboard", onClose);
    window.addEventListener("dash:open-built-dashboard", onOpenBuilt);
    return () => {
      window.removeEventListener("dash:open-dashboard", onOpen);
      window.removeEventListener("dash:close-dashboard", onClose);
      window.removeEventListener("dash:open-built-dashboard", onOpenBuilt);
    };
  }, []);

  // Maintain window.__dashState so DashboardActionsApi read methods
  // (getCurrentPageName, listPages, etc.) return up-to-date values.
  useEffect(() => {
    const activePage = workspacePages.find((p) => p.id === currentActivePageId);
    window.__dashState = {
      currentPageId: currentActivePageId,
      currentPageName: activePage?.name || null,
      currentDashboardId: workspaceSelected?.id || null,
      currentDashboardName: workspaceSelected?.name || null,
      pages: workspacePages.map((p) => ({
        id: p.id,
        name: p.name,
        order: p.order,
      })),
    };
  }, [
    currentActivePageId,
    workspacePages,
    workspaceSelected?.id,
    workspaceSelected?.name,
  ]);

  function handleAddPage() {
    if (!workspaceSelected) return;
    // Sync existing pages with their live layouts from refs so any
    // unsaved user edits to the current page are preserved when
    // adding a new page (especially relevant when going from 1 → 2
    // pages where the lone page's tab is hidden but its grid is live).
    const existingPages = livePages();
    const newPage = DashboardModel.createPage(
      `Page ${existingPages.length + 1}`,
    );
    newPage.order = existingPages.length;
    const updatedWorkspace = {
      ...workspaceSelected,
      pages: [...existingPages, newPage],
      activePageId: newPage.id,
    };
    setActivePageId(newPage.id);
    handleWorkspaceChange(updatedWorkspace);
  }

  function handleSwitchPage(pageId) {
    navigateToPage(pageId);
  }

  // The pages as they are now: each page's live layout from its builder.
  function livePages() {
    return workspacePages.map((p) => {
      const liveLayout = pageRefsMap.current[p.id]?.current?.layout;
      return liveLayout ? { ...p, layout: liveLayout } : p;
    });
  }

  // Move a widget to another page — or a new one ("new"). It goes with its
  // settings, connection and listeners into the first free cell there;
  // saved with Save like any edit, with Undo in the toast.
  const [moveNotice, setMoveNotice] = useState(null);
  // The widget is named by the page it's on and its uuid (or its id there):
  // ids, and so uuids, repeat from page to page.
  function handleMoveWidgetToPage(
    uuid,
    toPageId,
    name = "",
    fromPageId = null,
    itemId = null,
  ) {
    if (!workspaceSelected || (!uuid && itemId == null)) return;
    const from = fromPageId ?? currentActivePageId;
    const pages = livePages();
    const before = { ...workspaceSelected, pages };
    let ws = before;
    let target = toPageId;
    if (toPageId === "new") {
      const page = DashboardModel.createPage(`Page ${pages.length + 1}`);
      page.order = pages.length;
      ws = { ...before, pages: [...pages, page] };
      target = page.id;
    }
    const r = moveWidgetToPage(ws, {
      uuid: itemId != null ? null : uuid,
      itemId,
      fromPageId: from,
      toPageId: target,
    });
    if (!r.ok) {
      setMoveNotice({ error: r.error, at: Date.now() });
      return;
    }
    if (editSelection?.kind === "widget" && editSelection.uuid === uuid) {
      setEditSelection(null);
    }
    handleWorkspaceChange(r.workspace);
    setMoveNotice({
      name: name || "The widget",
      toPage: r.toPage,
      fromPageId: r.fromPage.id,
      itemId: r.itemId,
      createdPageId: toPageId === "new" ? target : null,
      before: deepCopy(before),
      // What the pages were right after the move: Undo puts back the whole
      // snapshot only when nothing changed since.
      after: JSON.stringify(r.workspace.pages),
      at: Date.now(),
    });
  }
  moveToPageRef.current = handleMoveWidgetToPage;

  // A widget dragged onto a page tab: the one in that cell of this page.
  function handleDropWidgetOnPage(pageId, dragItem) {
    if (!dragItem || (dragItem.workspaceScope || "main") !== "main") return;
    const page = livePages().find((p) => p.id === currentActivePageId);
    const layout = (page && page.layout) || [];
    const grid = layout.find(
      (it) => String(it.id) === String(dragItem.gridContainerId),
    );
    const cell = grid && grid.grid && grid.grid[dragItem.cellNumber];
    const item =
      cell && layout.find((it) => String(it.id) === String(cell.component));
    if (!item) return;
    const cfg = ComponentManager.config(item.component, item) || {};
    handleMoveWidgetToPage(
      item.uuid || null,
      pageId,
      cfg.displayName || cfg.name || item.component,
      currentActivePageId,
      item.id,
    );
  }

  // Undo: the snapshot from before the move when nothing else changed since;
  // otherwise only the widget goes back (other edits stay), and a page made
  // for it goes again once it's empty.
  function undoMove() {
    const n = moveNotice;
    if (!n || !n.before || !workspaceSelected) return;
    setMoveNotice(null);
    const pages = livePages();
    const back = (ws) => {
      handleWorkspaceChange(ws);
      const ids = (ws.pages || []).map((p) => String(p.id));
      if (!ids.includes(String(currentActivePageId))) {
        setActivePageId(n.fromPageId);
      }
    };
    if (JSON.stringify(pages) === n.after) {
      back(n.before);
      return;
    }
    const r = moveWidgetToPage(
      { ...workspaceSelected, pages },
      { itemId: n.itemId, fromPageId: n.toPage.id, toPageId: n.fromPageId },
    );
    if (!r.ok) {
      setMoveNotice({ error: r.error, at: Date.now() });
      return;
    }
    let ws = r.workspace;
    if (n.createdPageId) {
      const made = ws.pages.find((p) => p.id === n.createdPageId);
      const empty =
        made && !(made.layout || []).some((it) => it && it.type === "widget");
      if (empty) {
        ws = { ...ws, pages: ws.pages.filter((p) => p !== made) };
      }
    }
    back(ws);
  }

  function handleRenamePage(pageId, newName) {
    if (!workspaceSelected) return;
    const updatedPages = workspacePages.map((p) =>
      p.id === pageId ? { ...p, name: newName } : p,
    );
    handleWorkspaceChange({ ...workspaceSelected, pages: updatedPages });
  }

  function handleDeletePage(pageId) {
    if (!workspaceSelected || workspacePages.length <= 1) return;
    const updatedPages = workspacePages.filter((p) => p.id !== pageId);
    const newActiveId =
      currentActivePageId === pageId
        ? updatedPages[0]?.id
        : currentActivePageId;
    setActivePageId(newActiveId);
    handleWorkspaceChange({
      ...workspaceSelected,
      pages: updatedPages,
      activePageId: newActiveId,
    });
  }

  function handleReorderPages(reorderedPages) {
    if (!workspaceSelected) return;
    handleWorkspaceChange({
      ...workspaceSelected,
      pages: reorderedPages,
    });
  }

  // Track each page's current layout via per-page refs.
  // LayoutBuilder writes to workspaceRef on every internal change,
  // but in multi-page mode each page needs its own ref.
  const pageRefsMap = useRef({});

  function getPageRef(pageId) {
    if (!pageRefsMap.current[pageId]) {
      pageRefsMap.current[pageId] = { current: null };
    }
    return pageRefsMap.current[pageId];
  }

  const handlePageWorkspaceChange = useCallback((updatedWorkspace, pageId) => {
    // Store in per-page ref (used by save function)
    pageRefsMap.current[pageId] = { current: updatedWorkspace };
    // A main-grid edit: mark dirty so Cancel and the close guard see it.
    if (!previewModeRef.current) setIsDirty(true);

    // Also update the React state so workspaceSelected (which the
    // dashboard config bulk-edit modal reads) stays in sync. Before
    // this, page-level edits only flowed into pageRefsMap and the
    // bulk modal kept rendering pre-edit data — even when the
    // PanelEditItemProviders fix correctly wrote both layers and
    // the LayoutBuilder fix correctly propagated up. The data
    // arrived; it just never reached the React state the bulk
    // modal subscribes to.
    //
    // Mirror the new page's `layout` into the active tab's matching
    // page, AND bring forward the workspace-level
    // `selectedProviders` map so layer-2 writes from per-widget
    // edits land in state the bulk modal can see.
    if (!updatedWorkspace) return;
    setShownDashboard((tab) => {
      if (!tab) return tab;
      const tabWs = tab.workspace;
      if (!tabWs) return tab;
      const nextPages = Array.isArray(tabWs.pages)
        ? tabWs.pages.map((p) =>
            p && p.id === pageId
              ? { ...p, layout: updatedWorkspace.layout }
              : p,
          )
        : tabWs.pages;
      return {
        ...tab,
        workspace: {
          ...tabWs,
          pages: nextPages,
          selectedProviders:
            updatedWorkspace.selectedProviders ?? tabWs.selectedProviders,
        },
      };
    });
  }, []);

  // Keep stable callback refs current
  stableProviderSelectRef.current = handleProviderSelect;
  stableTogglePreviewRef.current = handleToggleEditMode;
  stableWidgetPopoutRef.current = handleWidgetPopout;

  // Stable callbacks for sidebar (avoids PinnedSidebar re-renders)
  const stableWorkspaceChangeRef = useRef(null);
  stableWorkspaceChangeRef.current = handleWorkspaceChange;
  const stableWorkspaceChange = useCallback(
    (...args) => stableWorkspaceChangeRef.current?.(...args),
    [],
  );
  const stableSwitchPageRef = useRef(null);
  stableSwitchPageRef.current = handleSwitchPage;
  const stableSwitchPage = useCallback(
    (...args) => stableSwitchPageRef.current?.(...args),
    [],
  );

  function renderComponent(workspaceItem) {
    try {
      if (workspaceItem === undefined) return null;
      return (
        <AddInPlaceContext.Provider value={addInPlace}>
          {/* Marked open while it loads; its widgets paused if Dash froze
              on it last time (the widget guard). */}
          <WidgetPauseBanner dashboard={workspaceItem} />
          {sortedPagesForRender.map((page) => {
            const isActive = page.id === currentActivePageId;
            return (
              <div
                key={page.id}
                style={{ display: isActive ? "flex" : "none" }}
                className="flex-col w-full flex-1"
              >
                <PageLayoutBuilder
                  page={page}
                  workspaceItem={workspaceItem}
                  previewMode={previewMode}
                  editMode={editMode}
                  onPageWorkspaceChange={handlePageWorkspaceChange}
                  onProviderSelect={stableProviderSelect}
                  onTogglePreview={stableTogglePreview}
                  workspaceRef={getPageRef(page.id)}
                  onWidgetPopout={stableWidgetPopout}
                />
              </div>
            );
          })}
        </AddInPlaceContext.Provider>
      );
    } catch (e) {
      console.log(e);
      return null;
    }
  }

  function loadMenuItems() {
    try {
      console.log("loading menu items", credentials);
      setIsLoadingMenuItems(() => true);
      // we have to remove the widgetConfig which contains the component
      // sanitize the workspace layout remove widgetConfig items
      if (dashApi && credentials) {
        dashApi.listMenuItems(
          credentials.appId,
          handleListMenuItemComplete,
          handleListMenuItemError,
        );
      }
    } catch (e) {
      console.log("Error loading menu items", e.message);
    }
  }

  function handleListMenuItemComplete(e, message) {
    try {
      console.log("list menu items complete ", e, message);
      setMenuItems(() => message.menuItems);
      setIsLoadingMenuItems(() => false);
    } catch (error) {
      console.log("handle list menu items error ", error);
    }
  }

  function handleListMenuItemError(e, message) {
    setMenuItems(() => []);
    setIsLoadingMenuItems(() => false);
  }

  function handleSaveNewMenuItem(menuItem) {
    // we have to remove the widgetConfig which contains the component
    // sanitize the workspace layout remove widgetConfig items

    if (dashApi && credentials) {
      dashApi.saveMenuItem(
        credentials.appId,
        MenuItemModel(menuItem),
        handleSaveMenuItemComplete,
        handleSaveMenuItemError,
      );
    }
  }

  function handleSaveMenuItemComplete(e, message) {
    loadMenuItems();
  }

  function handleSaveMenuItemError(e, message) {
    console.log(e, message);
  }

  // What the Discard prompt will throw away (phase 1e). Computed only while
  // the prompt is open.
  const cancelChanges = useMemo(
    () =>
      pendingNavigation
        ? withPendingSettings(
            describeEditChanges({
              original: originalWorkspaceRef.current,
              current: workspaceSelected,
              nameOf: (w) =>
                pickWidgetDisplayName(
                  w,
                  ComponentManager.config(w.component, w),
                ),
            }),
            pendingSettings.size(),
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pendingNavigation],
  );

  // Internal: the unguarded cancel-edit operation. Called both from
  // the direct Cancel button (when nothing is dirty) and from the
  // confirmation modal's Discard action.
  // Out of edit mode without restoring anything (the dashboard is gone).
  function leaveEditor() {
    currentWorkspaceRef.current = null;
    originalWorkspaceRef.current = null;
    setIsDirty(false);
    pendingSettings.clear();
    setPreviewMode(true);
  }

  function performCancelEdit() {
    if (originalWorkspaceRef.current) {
      updateTabWorkspace(originalWorkspaceRef.current);
    }
    currentWorkspaceRef.current = null;
    originalWorkspaceRef.current = null;
    setIsDirty(false);
    pendingSettings.clear();
    setPreviewMode(true);
  }

  // The Dashboards page asked for this dashboard's Config: now that it's the
  // one showing, enter edit mode (snapshot + clean dirty flag, so Cancel
  // works) and open the modal.
  useEffect(() => {
    if (pendingConfigFor == null || !workspaceSelected) return;
    if (String(workspaceSelected.id) !== String(pendingConfigFor)) return;
    setPendingConfigFor(null);
    if (previewMode) handleToggleEditMode();
    setIsConfigModalOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingConfigFor, workspaceSelected]);

  function handleToggleEditMode() {
    if (previewMode) {
      // Entering edit mode — snapshot the current workspace and
      // reset the dirty flag so we start from a clean slate.
      originalWorkspaceRef.current = deepCopy(workspaceSelected);
      setIsDirty(false);
      pendingSettings.clear();
      setPreviewMode(false);
      setStageMode("dashboard");
      return;
    }
    // Cancel path: prompt only if there are unsaved edits. The
    // `isDirty` value flips true the moment LayoutBuilder writes
    // anything into `currentWorkspaceRef`.
    if (isDirty) {
      setPendingNavigation({ kind: "cancel-edit" });
      return;
    }
    performCancelEdit();
  }

  function handleWorkspaceNameChange(name) {
    console.log("workspace name change ", name);
    if (!workspaceSelected) return;
    const tempWorkspace = deepCopy(
      currentWorkspaceRef.current || workspaceSelected,
    );
    tempWorkspace["name"] = name;

    // Update the tab name and workspace reference
    updateTabWorkspace(tempWorkspace);
    // Header rename counts as a workspace mutation; mark dirty so
    // navigation + close guards fire.
    setIsDirty(true);
  }

  function handleWorkspaceFolderChange(menuId) {
    if (!workspaceSelected) return;
    const tempWorkspace = deepCopy(
      currentWorkspaceRef.current || workspaceSelected,
    );
    tempWorkspace["menuId"] = Number(menuId);
    if (currentWorkspaceRef.current) {
      currentWorkspaceRef.current.menuId = Number(menuId);
    }
    updateTabWorkspace(tempWorkspace);
    setIsDirty(true);
  }

  function handleWorkspaceThemeChange(themeKey) {
    if (!workspaceSelected) return;
    const tempWorkspace = deepCopy(
      currentWorkspaceRef.current || workspaceSelected,
    );
    tempWorkspace["themeKey"] = themeKey || null;
    // Sync themeKey to the LayoutBuilder ref so save picks it up
    if (currentWorkspaceRef.current) {
      currentWorkspaceRef.current.themeKey = themeKey || null;
    }
    updateTabWorkspace(tempWorkspace);
    setIsDirty(true);
  }

  function handleScrollableChange(enabled) {
    if (!workspaceSelected) return;
    const tempWorkspace = deepCopy(
      currentWorkspaceRef.current || workspaceSelected,
    );
    // Update the active page's root layout item
    tempWorkspace.pages = (tempWorkspace.pages || []).map((page) => {
      if (page.id !== currentActivePageId) return page;
      return {
        ...page,
        layout: (page.layout || []).map((item) =>
          item.parent === 0 ? { ...item, scrollable: enabled } : item,
        ),
      };
    });
    // Update page ref immediately so getRootScrollable() reads the new value
    const pageRef = pageRefsMap.current[currentActivePageId];
    if (pageRef?.current) {
      pageRef.current.layout = (pageRef.current.layout || []).map((item) =>
        item.parent === 0 ? { ...item, scrollable: enabled } : item,
      );
    }
    currentWorkspaceRef.current = tempWorkspace;
    updateTabWorkspace(tempWorkspace);
    setIsDirty(true);
  }

  // Derive scrollable state from the active page's root layout item
  function getRootScrollable() {
    const ws = currentWorkspaceRef.current || workspaceSelected;
    if (!ws) return false;
    const pageRef = pageRefsMap.current[currentActivePageId];
    const layout =
      pageRef?.current?.layout ||
      ws.pages?.find((p) => p.id === currentActivePageId)?.layout;
    if (!layout) return false;
    const rootItem = layout.find((item) => item.parent === 0);
    return rootItem?.scrollable || false;
  }

  // Save: staged bot edits first (phase 1c), then the dashboard. A failed
  // bot save stops here so nothing is half-saved silently.
  function handleClickSaveWorkspace() {
    // A setting still being typed in the widget panel applies on blur,
    // which can land after this click (or never, if the panel closes):
    // apply it now. It reaches the page refs synchronously, which is
    // what saveDashboardWorkspace reads.
    if (typeof panelFlushRef.current === "function") panelFlushRef.current();
    // A widget setting that fails its check (a URL that isn't one): the panel
    // shows why and goes to it; nothing is saved until it's fixed.
    if (
      typeof panelCheckRef.current === "function" &&
      panelCheckRef.current() > 0
    )
      return undefined;
    return saveDashboardWorkspace();
  }

  function saveDashboardWorkspace() {
    try {
      console.log("dashboard clicked save workspace ", workspaceSelected);
      // we have to remove the widgetConfig which contains the component
      // sanitize the workspace layout remove widgetConfig items
      // Gather latest layout from each page's LayoutBuilder ref
      let workspaceToSave = deepCopy(workspaceSelected);
      workspaceToSave.pages = (workspaceToSave.pages || []).map((page) => {
        const pageRef = pageRefsMap.current[page.id];
        const latestLayout = pageRef?.current?.layout || page.layout || [];
        return {
          ...page,
          layout: latestLayout.map((item) => {
            const copy = { ...item };
            delete copy.widgetConfig;
            return copy;
          }),
        };
      });
      workspaceToSave.activePageId = currentActivePageId;
      // Sync root layout from active page for backward compat
      const activePage = workspaceToSave.pages.find(
        (p) => p.id === currentActivePageId,
      );
      if (activePage) {
        workspaceToSave.layout = activePage.layout;
      }

      // Gather sidebar layout from its LayoutBuilder ref
      if (sidebarWorkspaceRef.current?.layout) {
        workspaceToSave.sidebarLayout = sidebarWorkspaceRef.current.layout.map(
          (item) => {
            const copy = { ...item };
            delete copy.widgetConfig;
            return copy;
          },
        );
      }

      // Clean orphaned layout items and stale listener references before save
      const dashboardForCleanup = new DashboardModel(workspaceToSave);
      dashboardForCleanup.cleanOrphanedItems();
      workspaceToSave = dashboardForCleanup.workspace();

      // Final reconciliation pass: prune every surviving widget's
      // `item.listeners` of references to widgets that aren't in the
      // layout anymore, and drop `selectedProviders` entries keyed by
      // deleted widgetIds. Running this at the main-save boundary
      // guarantees the persisted workspace never carries dangling
      // cross-widget state regardless of which mutation path got us
      // here. Idempotent — no-op on a clean workspace.
      workspaceToSave = reconcileWorkspaceAfterLayoutChange(workspaceToSave);

      // lets set a version so that we can compare...
      workspaceToSave["version"] = Date.now();

      if (dashApi && credentials) {
        dashApi.saveWorkspace(
          credentials.appId,
          workspaceToSave,
          handleSaveWorkspaceComplete,
          handleSaveWorkspaceError,
        );
      }
    } catch (e) {
      handleSaveWorkspaceError(null, e);
    }
  }

  function handleSaveWorkspaceComplete(e, message) {
    console.log("handle save complete ", e, message);
    setPanelSavedAt((n) => n + 1);

    // Reconstruct workspaces through LayoutModel (same as load path).
    // Filter nulls so a partially-failed normalize doesn't poison the
    // layout array — see handleLoadWorkspacesComplete for the rationale.
    const workspaces = deepCopy(message["workspaces"]);
    const workspacesTemp = workspaces.map((ws) => {
      ws["layout"] = (ws["layout"] || [])
        .map((layoutOG) => LayoutModel(layoutOG, workspaces, ws["id"]))
        .filter((item) => item != null);
      return WorkspaceModel(ws);
    });

    pub.pub("dashboard.workspaceChange", {
      workspaces: workspacesTemp,
    });
    setWorkspaceConfig(() => workspacesTemp);
    setIsLoadingWorkspaces(false);

    // Update the shown dashboard with the fresh saved workspace (not a
    // stale closure)
    if (workspaceSelected) {
      const savedWs = workspacesTemp.find(
        (ws) => ws.id === workspaceSelected.id,
      );
      if (savedWs) {
        setShownDashboard((tab) =>
          tab && tab.id === savedWs.id
            ? { ...tab, name: savedWs.name || "Untitled", workspace: savedWs }
            : tab,
        );
      }
    }

    // The widgets' notifications / schedule wait for the dashboard to be
    // saved — a failed save keeps them waiting, and Cancel then drops them
    // (consolidation Phase 3P).
    const settings = pendingSettings.take();
    if (settings.length > 0) {
      Promise.all(settings.map((apply) => Promise.resolve().then(apply))).catch(
        (err) => {
          const id = `${Date.now()}-settings-save`;
          setToasts((prev) => [
            ...prev,
            {
              id,
              type: "error",
              title: "Couldn't save a widget's notifications or schedule",
              message: (err && err.message) || String(err),
            },
          ]);
        },
      );
    }

    // Clear edit-mode refs — edits are now persisted
    currentWorkspaceRef.current = null;
    originalWorkspaceRef.current = null;
    setIsDirty(false);

    setPreviewMode(() => true);
  }

  // A failed Save keeps Edit open with every change still there (Phase 1e).
  function handleSaveWorkspaceError(_e, error) {
    notifySaveError(
      "Couldn't save the dashboard",
      error,
      "Your changes are still here — try Save again.",
    );
  }

  function handleOpenThemeManager(themeKey = null) {
    // Also used as a click handler, so ignore anything but a key. A theme
    // asked for by key opens in the Edit theme window.
    if (typeof themeKey === "string") {
      setEditThemeKey(themeKey);
      return;
    }
    setThemeEditorKey(null);
    setIsThemeManagerOpen(true);
  }

  function handleSelectLoadDashboard(dashboardSelected) {
    try {
      const newLayout = dashboardSelected.layout;
      const workspaceItem = WorkspaceModel({ layout: newLayout });

      console.log("clicked load workspace item", workspaceItem);
      setPreviewMode(() => false);
      handleOpenTab(workspaceItem);
      setIsDashboardLoaderOpen(false);
    } catch (e) {
      console.log(e);
    }
  }

  function handleCloseDashboardLoader() {
    setIsDashboardLoaderOpen(false);
  }

  function handleToggleThemeVariant() {
    changeThemeVariant(themeVariant === "dark" ? "light" : "dark");
  }

  async function handleSidebarSignIn() {
    try {
      const flow = await window.mainApi.registryAuth.initiateLogin();
      if (flow.verificationUrlComplete) {
        window.mainApi.shell.openExternal(flow.verificationUrlComplete);
      }
      const interval = (flow.interval || 5) * 1000;
      const poll = setInterval(async () => {
        try {
          const result = await window.mainApi.registryAuth.pollToken(
            flow.deviceCode,
          );
          if (result.status === "authorized") {
            clearInterval(poll);
            const profile = await window.mainApi.registryAuth.getProfile();
            setAuthProfile(profile);
            setAuthStatus("authenticated");
          } else if (result.status === "expired") {
            clearInterval(poll);
          }
        } catch {
          clearInterval(poll);
        }
      }, interval);
    } catch (err) {
      console.error("[DashboardStage] Sign-in error:", err);
    }
  }

  async function handleSidebarSignOut() {
    try {
      await window.mainApi.registryAuth.logout();
      setAuthStatus("unauthenticated");
      setAuthProfile(null);
    } catch (err) {
      console.error("[DashboardStage] Sign-out error:", err);
    }
  }

  function handlePopout() {
    if (workspaceSelected && window.mainApi?.popout?.open) {
      window.mainApi.popout.open(workspaceSelected.id);
    }
  }

  function handleWidgetPopout(widgetId) {
    if (workspaceSelected && window.mainApi?.widgetPopout?.open) {
      window.mainApi.widgetPopout.open(workspaceSelected.id, widgetId);
    }
  }

  return (
    <LayoutContainer
      padding={false}
      space={false}
      height="h-full"
      width="w-full"
      direction="col"
      scrollable={false}
      grow={true}
    >
      {/* ─── Toast container (driven by DashboardActionsApi.notify) ── */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none w-80">
          {toasts.map((t) => (
            <div key={t.id} className="pointer-events-auto">
              <Toast
                type={t.type}
                title={t.title}
                message={t.message}
                onClose={() =>
                  setToasts((prev) => prev.filter((x) => x.id !== t.id))
                }
              >
                {/* A toast's way to act on it (the command bar's "Open
                    <dashboard>" when a team can't start, DASH-311). */}
                {t.action && typeof t.action.run === "function" ? (
                  <div className="mt-2">
                    <Button3
                      size="sm"
                      title={t.action.label || "Open"}
                      onClick={() => {
                        setToasts((prev) => prev.filter((x) => x.id !== t.id));
                        t.action.run();
                      }}
                    />
                  </div>
                ) : null}
              </Toast>
            </div>
          ))}
        </div>
      )}

      {/* ─── Main Content Area ──────────────────────── */}
      <DndProvider backend={HTML5Backend}>
        <EditSelectionContext.Provider value={editSelectionValue}>
          <div className="flex flex-row flex-1 overflow-hidden">
            {!popout && !isEditingDashboard && (
              <DashSidebar
                collapsed={sidebarCollapsed}
                onCollapsedChange={setSidebarCollapsed}
                workspaces={workspaceConfig}
                menuItems={menuItems}
                activeWorkspaceId={shownId}
                attention={attentionByDashboard}
                authStatus={authStatus}
                authProfile={authProfile}
                onOpenWorkspace={handleOpenTabGuarded}
                // Create (marks 64, 65): the + beside Dash, and New
                // dashboard on Making a dashboard.
                onCreate={() => openCreate()}
                onNewDashboard={() =>
                  openCreate({ making: { kind: "dashboard", from: "nav" } })
                }
                onOpenSettings={(section) =>
                  openAppSettings(section || "general")
                }
                settingsAttention={
                  issueCounts.total + providersNeedingSetup > 0
                }
                onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
                onSignIn={handleSidebarSignIn}
                onSignOut={handleSidebarSignOut}
              />
            )}
            {/* Clip, not hidden (DASH-319): a hidden box can still be
                scrolled by a focus or scrollIntoView inside a widget, which
                slid the header and team strip off the top. */}
            <div className="flex flex-col flex-1 min-w-0 overflow-clip">
              {workspaceSelected !== null ? (
                <>
                  {/* The Workflow screen (the Team view) and the Jobs
                      screen (DASH-339) have their own headers. */}
                  {stageMode === "bots" || stageMode === "goals" ? null : (
                    <DashboardHeader
                      workspace={workspaceSelected}
                      preview={popout ? true : previewMode}
                      onClickEdit={
                        popout
                          ? null
                          : () => leaveBotsGuarded(handleToggleEditMode)
                      }
                      onPopout={popout ? null : handlePopout}
                      onSaveChanges={popout ? null : handleClickSaveWorkspace}
                      // The cog (DASH-290): Dashboard settings (DASH-289).
                      onOpenSettings={
                        popout ? null : () => setIsConfigModalOpen(true)
                      }
                      selectionLabel={editSelection?.label || null}
                      selectionKind={editSelection?.kind || null}
                      onClearSelection={() => setEditSelection(null)}
                      onAddRow={() => dispatchEditAction("add-row")}
                      onAddColumn={() => dispatchEditAction("add-column")}
                      stageMode={stageMode}
                      onStageModeChange={
                        popout || previewMode
                          ? (mode) =>
                              mode === "bots"
                                ? setStageMode(mode)
                                : leaveBotsGuarded(() => setStageMode(mode))
                          : null
                      }
                    />
                  )}
                  <DashboardThemeProvider
                    themeKey={workspaceSelected?.themeKey}
                  >
                    {/* Missing widgets banner */}
                    {hasMissing &&
                      missingComponents.length >= 2 &&
                      !dismissedMissingForWorkspace.has(
                        workspaceSelected?.id,
                      ) && (
                        <AlertBanner
                          variant="warning"
                          size="compact"
                          animate={false}
                          className="flex-shrink-0 mx-4 mt-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex-1 min-w-0">
                              {missingComponents.length} widgets are missing
                              from this dashboard.
                            </span>
                            <Button2
                              title="Resolve"
                              size="sm"
                              onClick={() => setIsMissingWidgetsModalOpen(true)}
                            />
                            <span className="dr-row-actions inline-flex">
                              <ButtonIcon3
                                icon="xmark"
                                ariaLabel="Dismiss"
                                backgroundColor="bg-transparent"
                                className="h-7 w-7"
                                onClick={() =>
                                  setDismissedMissingForWorkspace(
                                    (prev) =>
                                      new Set([...prev, workspaceSelected?.id]),
                                  )
                                }
                              />
                            </span>
                          </div>
                        </AlertBanner>
                      )}
                    {/* Unresolved-config banner — separates providers vs
                      listeners so the message is honest. Clicking
                      Configure opens the modal; X dismisses the banner
                      for the session. */}
                    {unresolvedCount > 0 &&
                      !previewMode &&
                      !dismissedUnresolvedForWorkspace.has(
                        workspaceSelected?.id,
                      ) && (
                        <AlertBanner
                          variant="warning"
                          size="compact"
                          animate={false}
                          className="flex-shrink-0 mx-4 mt-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex-1 min-w-0">
                              {[
                                unresolvedProvidersCount > 0 &&
                                  `${unresolvedProvidersCount} widget${unresolvedProvidersCount === 1 ? "" : "s"} need${unresolvedProvidersCount === 1 ? "s" : ""} a provider`,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                            <Button2
                              title="Configure"
                              size="sm"
                              onClick={() => openConfig("providers")}
                            />
                            <span className="dr-row-actions inline-flex">
                              <ButtonIcon3
                                icon="xmark"
                                ariaLabel="Dismiss"
                                backgroundColor="bg-transparent"
                                className="h-7 w-7"
                                onClick={() =>
                                  setDismissedUnresolvedForWorkspace(
                                    (prev) =>
                                      new Set([...prev, workspaceSelected?.id]),
                                  )
                                }
                              />
                            </span>
                          </div>
                        </AlertBanner>
                      )}
                    {stageMode === "bots" ? (
                      // The Team view is the Workflow screen (DASH-307),
                      // with its own header ("← <dashboard>").
                      <WorkflowView
                        key={workspaceSelected.id}
                        workspace={workspaceSelected}
                        workspaces={workspaceConfig}
                        team={team}
                        focus={botsFocus}
                        onBack={() =>
                          leaveBotsGuarded(() => setStageMode("dashboard"))
                        }
                        onDirtyChange={(d) => {
                          botsDirtyRef.current = d;
                        }}
                        onOpenSettings={(section) => openAppSettings(section)}
                        // The dashboard brief (DASH-316) is the dashboard's.
                        onSaveBrief={(brief) =>
                          saveRightAway(
                            { ...workspaceSelected, brief: cleanBrief(brief) },
                            "brief",
                          )
                        }
                        // Its first bot (DASH-321): a line of one has no
                        // hand-ons to keep it.
                        onOpenJobs={() =>
                          leaveBotsGuarded(() => setStageMode("goals"))
                        }
                        jobCounts={jobButtonCounts}
                        jobsRunning={dashboardJobCount.running}
                        onSaveWorkflow={(workflow) =>
                          saveRightAway(
                            {
                              ...workspaceSelected,
                              workflow: cleanWorkflow({
                                ...(workspaceSelected.workflow || {}),
                                ...workflow,
                              }),
                            },
                            "workflow",
                          )
                        }
                      />
                    ) : stageMode === "goals" ? (
                      // The dashboard's own Jobs screen (DASH-339, call
                      // 2 A), with its own header ("← <dashboard>").
                      <GoalsView
                        key={workspaceSelected.id}
                        workspace={workspaceSelected}
                        onBack={() => setStageMode("dashboard")}
                        onOpenWorkflow={() => setStageMode("bots")}
                        openGoal={
                          jobFocus &&
                          jobFocus.workspaceId === String(workspaceSelected.id)
                            ? jobFocus
                            : null
                        }
                        onOpenedGoal={() => setJobFocus(null)}
                      />
                    ) : (
                      <>
                        {/* The team, on the dashboard (DASH-290). */}
                        {hasTeamStrip ? (
                          <div className="flex-shrink-0 px-7 pb-4">
                            <TeamStrip
                              workspace={workspaceSelected}
                              team={team}
                              jobsRunning={jobButtonCounts.running}
                              jobsNeedYou={jobButtonCounts.needYou}
                              onOpenWorkflow={() => setStageMode("bots")}
                              onOpenJobs={() => setStageMode("goals")}
                            />
                          </div>
                        ) : null}
                        <PageTabBar
                          pages={workspacePages}
                          activePageId={currentActivePageId}
                          onSwitchPage={handleSwitchPage}
                          onAddPage={handleAddPage}
                          onRenamePage={handleRenamePage}
                          onDeletePage={handleDeletePage}
                          onReorderPages={handleReorderPages}
                          onDropWidget={
                            !previewMode ? handleDropWidgetOnPage : null
                          }
                          editMode={!previewMode}
                          scrollableEnabled={getRootScrollable()}
                          onScrollableChange={
                            popout ? null : handleScrollableChange
                          }
                        />
                        <div className="flex flex-row flex-1 min-h-0 overflow-clip">
                          {sidebarEnabled && !popout && (
                            <PinnedSidebar
                              pages={workspacePages}
                              activePageId={currentActivePageId}
                              onSwitchPage={stableSwitchPage}
                              sidebarLayout={sidebarLayout}
                              workspace={workspaceSelected}
                              width={sidebarWidth}
                              editMode={!previewMode}
                              onWorkspaceChange={stableWorkspaceChange}
                              onProviderSelect={stableProviderSelect}
                              onTogglePreview={stableTogglePreview}
                              onWidgetPopout={stableWidgetPopout}
                              sidebarRef={sidebarWorkspaceRef}
                            />
                          )}
                          <div
                            className={`flex flex-col w-full flex-1 ${
                              popout || previewMode === true
                                ? "overflow-y-auto"
                                : "overflow-clip"
                            }`}
                          >
                            {renderComponent(workspaceSelected)}
                          </div>
                        </div>
                        {/* Bots are on the Bots tab — the editor keeps the
                            room for the layout. */}
                      </>
                    )}
                  </DashboardThemeProvider>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center">
                  <EmptyState
                    icon={
                      <FontAwesomeIcon icon="clone" className="h-12 w-12" />
                    }
                    title={popout ? "Dashboard not found" : "Pick a dashboard"}
                    description={
                      popout
                        ? "The requested dashboard could not be loaded."
                        : "Choose one on the left, press \u2318K to search, or create a new one."
                    }
                  >
                    {!popout && (
                      <div className="flex flex-row gap-2">
                        <ButtonIcon
                          icon="magnifying-glass"
                          text="Search"
                          onClick={() => setIsCommandPaletteOpen(true)}
                          size="sm"
                        />
                        <ButtonIcon
                          icon="plus"
                          text="New Dashboard"
                          onClick={openNewDashboard}
                          size="sm"
                        />
                      </div>
                    )}
                  </EmptyState>
                </div>
              )}
            </div>
            {!isEditingDashboard &&
            !popout &&
            widgetSheet &&
            stageMode === "dashboard" &&
            workspaceSelected ? (
              <WidgetSheet
                dashboard={workspaceSelected}
                uuid={widgetSheet.uuid}
                tab={widgetSheet.tab}
                tabRequest={widgetSheet.request}
                onClose={() => setWidgetSheet(null)}
                onSave={(next) =>
                  saveRightAway(
                    reconcileWorkspaceAfterLayoutChange(next),
                    "widget",
                  )
                }
                onOpenAllListeners={() => {
                  setConfigModalTab("listeners");
                  setIsConfigModalOpen(true);
                }}
              />
            ) : null}
            {addFlowModals}
            {isEditingDashboard && (
              <PendingSettingsContext.Provider value={pendingSettings}>
                <EditPanel
                  workspace={workspaceSelected}
                  menuItems={menuItems}
                  themes={themes || {}}
                  username={authProfile?.username || ""}
                  onNameChange={handleWorkspaceNameChange}
                  onFolderChange={handleWorkspaceFolderChange}
                  onThemeChange={handleWorkspaceThemeChange}
                  scrollableEnabled={getRootScrollable()}
                  onScrollableChange={
                    workspacePages.length <= 1 ? handleScrollableChange : null
                  }
                  sidebarEnabled={sidebarEnabled}
                  onSidebarChange={handleSidebarToggle}
                  onOpenConfig={() => setIsConfigModalOpen(true)}
                  configUnresolvedCount={unresolvedCount}
                  selection={editSelection}
                  onWidgetAction={dispatchEditAction}
                  onPlaceWidget={(widgetKey) => {
                    if (editSelection?.kind !== "cell") return;
                    window.dispatchEvent(
                      new CustomEvent("dash:edit-widget-action", {
                        detail: {
                          workspaceId: workspaceSelected?.id,
                          pageId: currentActivePageId,
                          scope: editSelection.scope || "main",
                          action: "place",
                          gridItemId: editSelection.gridItemId,
                          cellNumber: editSelection.cellNumber,
                          widgetKey,
                        },
                      }),
                    );
                    setEditSelection(null);
                  }}
                  onMoveWidget={(on) =>
                    setEditSelection((sel) =>
                      sel?.kind === "widget" ? { ...sel, moving: on } : sel,
                    )
                  }
                  onBuildWithAi={() => {
                    if (editSelection?.kind !== "cell") return;
                    // A conversation with the dashboard's lead about this
                    // cell (lead-workspace release 6c, frame 38).
                    window.dispatchEvent(
                      new CustomEvent("dash:open-workspace", {
                        detail: {
                          cell: {
                            cellNumber: editSelection.cellNumber,
                            gridItemId: editSelection.gridItemId,
                            workspaceId: workspaceSelected?.id,
                            scope: editSelection.scope || "main",
                            // Its size, when it spans (the main grid's
                            // shown page).
                            span:
                              (editSelection.scope || "main") === "main"
                                ? ((
                                    (
                                      (workspaceSelected?.pages || []).find(
                                        (p) =>
                                          p && p.id === currentActivePageId,
                                      ) || workspaceSelected
                                    )?.layout || []
                                  ).find(
                                    (i) =>
                                      i && i.id === editSelection.gridItemId,
                                  )?.grid?.[editSelection.cellNumber]?.span ??
                                  null)
                                : null,
                          },
                        },
                      }),
                    );
                  }}
                  widgetOwner={selectedWidgetOwner}
                  widgetMeta={versionLine(selectedWidgetSources)}
                  pages={pageChoices}
                  widgetPageId={
                    editSelection?.kind === "widget"
                      ? currentActivePageId
                      : null
                  }
                  onMoveToPage={
                    editSelection?.kind === "widget" &&
                    editSelection.uuid &&
                    (editSelection.scope || "main") === "main"
                      ? (pageId) =>
                          handleMoveWidgetToPage(
                            editSelection.uuid,
                            pageId,
                            editSelection.label || editSelection.component,
                            currentActivePageId,
                          )
                      : null
                  }
                  widgetNotYours={selectedWidgetOwner.startsWith(
                    "From the registry",
                  )}
                  canChange={selectedWidgetOwner !== "Built into Dash"}
                  changeBlocked={changeBlocked}
                  widgetConfig={
                    editConfigTarget ? (
                      <WidgetPanel
                        key={editSelection.uuid}
                        item={editConfigTarget.item}
                        workspace={editConfigTarget.workspace}
                        name={editSelection.label || editSelection.component}
                        focus={{
                          section: editConfigSection,
                          request: editSelection.sectionRequest || 0,
                        }}
                        onCommit={(ws) =>
                          dispatchEditAction("update", null, { workspace: ws })
                        }
                        flushRef={panelFlushRef}
                        checkRef={panelCheckRef}
                        onSave={handleClickSaveWorkspace}
                        sources={selectedWidgetSources}
                        savedAt={panelSavedAt}
                      />
                    ) : null
                  }
                />
              </PendingSettingsContext.Provider>
            )}
            {!popout && (
              <WorkspaceContext.Provider value={dockWorkspaceContext}>
                {/* The Planner rail (DASH-291): the Lead, Inbox, Running
                  and History; every door to the Lead opens it. It
                  replaces the host's dock: renderAiAssistant is still
                  accepted (an older dash-electron passes it) but not
                  drawn, so there's one rail whichever lands first. */}
                <PlannerRail
                  request={workspaceRequest}
                  editing={isEditingDashboard}
                  hideLauncher={!!widgetSheet}
                  leadProps={{
                    onOpenPage: handleOpenPage,
                    onOpenDashboard: handleOpenBuiltDashboard,
                    // A theme the Dash team made or changed (theme rounds).
                    onOpenThemeEditor: handleOpenThemeManager,
                    onPublishTheme: setPublishThemeRequest,
                    // Start from › a blank dashboard, or one from a file.
                    onStartWithoutAi: handleStartWithoutAi,
                    // Where a new bot goes; Copy one of your dashboards.
                    dashboards: workspaceConfig,
                    onDuplicateDashboard: handleDuplicateDashboard,
                    onOpenSettings: (section) => openAppSettings(section),
                  }}
                />
              </WorkspaceContext.Provider>
            )}
          </div>
        </EditSelectionContext.Provider>

        {/* ─── Modals (hidden in popout mode) ────────── */}
        {!popout && (
          <>
            <NewBotModal
              key={newBotRequest ? newBotRequest.seq : "none"}
              request={newBotRequest}
              onClose={() => setNewBotRequest(null)}
              onSaved={(bot) => {
                const made = newBotMadeRef.current;
                newBotMadeRef.current = null;
                if (made) made(bot);
                setBotPageRequest({ botId: bot.id, tab: "activity" });
              }}
              workspaces={workspaceConfig}
            />
            <BotPageModal
              request={botPageRequest}
              onClose={() => setBotPageRequest(null)}
              workspaces={workspaceConfig}
              onOpenInBotsView={handleOpenBotInBotsView}
              onOpenSettings={(section) => openAppSettings(section)}
            />
            <AppSettingsModal
              isOpen={isAppSettingsOpen}
              setIsOpen={setIsAppSettingsOpen}
              initialSection={appSettingsInitialSection}
              openSeq={appSettingsSeq}
              workspaces={workspaceConfig}
              // The Manage pages (DASH-292): in Settings, in the app theme.
              pageAttention={{
                bots: pendingApprovals,
                providers: providersNeedingSetup,
                issues: issueCounts.total,
                jobs: jobCountsNow.running + jobCountsNow.needsYou,
              }}
              renderPage={(key, { viewLink, onPageView } = {}) => (
                <AppPage
                  pageKey={key}
                  viewLink={viewLink} // Spending / Activity log (DASH-343)
                  onPageView={onPageView}
                  folderLink={folderLink}
                  providerLink={providerLink}
                  widgetLink={widgetLink}
                  issueLink={issueLink}
                  jobLink={jobLink}
                  botsLink={botsLink}
                  // Jobs' This dashboard (DASH-302).
                  currentWorkspaceId={workspaceSelected?.id ?? null}
                  workspaces={workspaceConfig}
                  menuItems={menuItems}
                  dashApi={dashApi}
                  credentials={credentials}
                  onReloadWorkspaces={loadWorkspaces}
                  onReloadMenuItems={loadMenuItems}
                  // A page's Open shows the dashboard: Settings steps aside.
                  // (Opens from outside leave an open Settings as it is.)
                  onOpenWorkspace={fromSettings(handleOpenTabGuarded)}
                  onOpenThemeEditor={(themeKey) => {
                    setIsAppSettingsOpen(false);
                    handleOpenThemeManager(themeKey);
                  }}
                  onOpenBotsView={fromSettings(handleOpenDashboardBotsView)}
                  onOpenDashboardConfig={fromSettings(
                    handleOpenDashboardConfig,
                  )}
                  onOpenBotInBotsView={fromSettings(handleOpenBotInBotsView)}
                  // A section, or one provider on Providers (DASH-300).
                  onOpenAppSettings={(section, providerName = null) =>
                    openAppSettings(section, providerName)
                  }
                  onOpenPrivacySettings={() =>
                    openAppSettings("privacy-security")
                  }
                />
              )}
              authStatus={authStatus}
              authProfile={authProfile}
              onSignIn={handleSidebarSignIn}
              onSignOut={handleSidebarSignOut}
              onProfileUpdated={handleProfileUpdated}
              onReloadProfileContents={() => {
                loadWorkspaces();
                loadMenuItems();
              }}
            />

            {publishThemeRequest ? (
              <PublishThemeModal
                isOpen={true}
                setIsOpen={(open) => {
                  if (!open) setPublishThemeRequest(null);
                }}
                appId={credentials?.appId}
                themeKey={publishThemeRequest.key}
                themeName={publishThemeRequest.name}
                initialVisibility={publishThemeRequest.visibility}
              />
            ) : null}
            <ThemeManagerModal
              open={isThemeManagerOpen}
              initialThemeKey={themeEditorKey}
              initialTheme={themeInitial}
              setIsOpen={() => {
                setIsThemeManagerOpen(!isThemeManagerOpen);
                setThemeInitial(null);
              }}
              onSave={(themeKey) => {
                changeCurrentTheme(themeKey);
                setIsThemeManagerOpen(() => false);
                setThemeInitial(null);
              }}
              onEditTheme={(themeKey) => {
                setIsThemeManagerOpen(false);
                setThemeInitial(null);
                setEditThemeKey(themeKey);
              }}
            />
            <EditThemeModal
              open={!!editThemeKey}
              themeKey={editThemeKey}
              onClose={() => setEditThemeKey(null)}
            />

            <DashboardLoaderModal
              open={isDashboardLoaderOpen}
              setIsOpen={setIsDashboardLoaderOpen}
              workspaces={workspaceConfig}
              onSelecDashboard={handleSelectLoadDashboard}
              onClose={() => handleCloseDashboardLoader()}
            />

            <LayoutManagerModal
              open={isLayoutPickerOpen}
              setIsOpen={setIsLayoutPickerOpen}
              menuItems={menuItems}
              onSaveMenuItem={handleSaveNewMenuItem}
              appId={credentials?.appId}
              onReloadWorkspaces={loadWorkspaces}
              onOpenWorkspace={handleOpenTabGuarded}
              initialMethod={layoutInitialMethod}
            />

            <MissingWidgetsModal
              missingComponents={missingComponents}
              isOpen={isMissingWidgetsModalOpen}
              setIsOpen={setIsMissingWidgetsModalOpen}
              onInstallComplete={() => {
                setDismissedMissingForWorkspace(
                  (prev) => new Set([...prev, workspaceSelected?.id]),
                );
              }}
            />

            <DashboardConfigModal
              isOpen={isConfigModalOpen}
              setIsOpen={setIsConfigModalOpen}
              workspace={workspaceSelected}
              appProviders={appContext?.providers || {}}
              providersLoaded={appContext?.providersLoaded}
              // Use ComponentManager.config so legacy bare component
              // refs in `workspaceSelected.layout` still resolve to
              // their registered scoped form (post-v0.1.432). Direct
              // `componentMap[name]` returns undefined for those.
              getWidgetRequirements={(name) =>
                (name && ComponentManager.config(name)?.providers) || []
              }
              getWidgetConfig={(name) =>
                (name && ComponentManager.config(name)) || null
              }
              onSaveBindings={handleBulkProviderBindings}
              workspaces={workspaceConfig}
              onOpenBotsView={() => {
                // Bots view is a viewing mode: close the modal and leave
                // edit mode (which asks first if there are unsaved edits).
                setIsConfigModalOpen(false);
                // "Open workflow" (DASH-323): the Workflow screen only. An
                // earlier bot focus (the Bot monitor's, a popout's) would
                // reopen its bot window when the screen mounts: drop it.
                setBotsFocus(null);
                if (workspaceSelected) {
                  setStageModeByWorkspace((prev) => ({
                    ...prev,
                    [workspaceSelected.id]: "bots",
                  }));
                }
                // Opened from the header's cog the dashboard is already
                // being viewed (DASH-290); from the editor, leave it.
                if (!previewModeRef.current) handleToggleEditMode();
              }}
              onSaveListeners={handleBulkListenerBindings}
              onSaveUserPrefs={handleBulkUserPrefs}
              // One Save, every kind of change at once (DASH-289).
              onSaveAll={handleSaveDashboardSettings}
              // One widget is edited in the edit panel (Phase 3P): Config
              // keeps its changes as unsaved dashboard changes, closes, and
              // the widget opens in the panel — on its page, at the section.
              onEditInPanel={
                isEditingDashboard
                  ? (target) => {
                      const found = findWidgetForHandOff(
                        workspaceSelected,
                        target,
                      );
                      if (!found) return;
                      if (
                        found.pageId != null &&
                        found.pageId !== currentActivePageId
                      ) {
                        handleSwitchPage(found.pageId);
                      }
                      const cell = findWidgetCell(found.layout, found.item.id);
                      setEditSelection({
                        kind: "widget",
                        uuid: found.item.uuid,
                        id: found.item.id,
                        component: found.item.component,
                        gridItemId: cell ? cell.gridItemId : null,
                        cellNumber: cell ? cell.cellNumber : null,
                        scope: found.scope,
                        label: pickWidgetDisplayName(
                          found.item,
                          ComponentManager.config(
                            found.item.component,
                            found.item,
                          ),
                        ),
                        openTab: "widget",
                        section: (target && target.section) || "edit",
                        sectionRequest: Date.now(),
                      });
                    }
                  : null
              }
              onSkip={() => {
                // Suppress the unresolved-providers banner for this
                // workspace (session-scoped). Matches the banner's own
                // X-dismiss behavior so the user has parity between
                // "dismiss from the banner" and "dismiss from the
                // modal footer."
                if (workspaceSelected?.id != null) {
                  setDismissedUnresolvedForWorkspace(
                    (prev) => new Set([...prev, workspaceSelected.id]),
                  );
                }
              }}
              initialTab={configModalTab}
              menuItems={menuItems}
              themes={themes || {}}
              scrollableEnabled={getRootScrollable()}
              activePageId={currentActivePageId}
            />

            {/* Phase 3A first-run onboarding. Gated on
                `isOnboardingOpen === true` so the modal stays hidden
                during the pre-decision tri-state window and never
                flashes on returning-user launches. */}
            <OnboardingModal
              open={isOnboardingOpen === true}
              appId={credentials?.appId}
              workspaces={workspaceConfig}
              onDismiss={() => setIsOnboardingOpen(false)}
              onComplete={() => setIsOnboardingOpen(false)}
              onOpenDashboard={(ws) => {
                setIsOnboardingOpen(false);
                // Refresh workspaces before opening so the just-
                // installed Kitchen Sink shows up in the sidebar list
                // alongside the open tab.
                loadWorkspaces();
                handleOpenTabGuarded(ws);
              }}
            />
            {createDoor.render({
              dashboards: workspaceConfig,
              menuId: menuItems && menuItems.length ? menuItems[0].id : 1,
              onOpenDashboard: (ws) => (
                loadWorkspaces(),
                handleOpenTabGuarded(ws)
              ),
              onCreateDashboard: (name) =>
                handleCreateFromTemplate(
                  createLayoutFromTemplate(
                    layoutTemplates[0],
                    menuItems && menuItems.length ? menuItems[0].id : 1,
                  ),
                  themeKey || null,
                  name,
                ),
              onDuplicateDashboard: handleDuplicateDashboard,
              leadProps: {
                onOpenPage: handleOpenPage,
                onOpenDashboard: handleOpenBuiltDashboard,
                onOpenThemeEditor: handleOpenThemeManager,
                onPublishTheme: setPublishThemeRequest,
                onStartWithoutAi: handleStartWithoutAi,
                onOpenSettings: (section) => openAppSettings(section),
              },
            })}
          </>
        )}
      </DndProvider>

      {/* ─── CommandPalette Overlay (hidden in popout mode) ── */}
      {!popout && (
        <DashCommandPalette
          isOpen={isCommandPaletteOpen}
          setIsOpen={setIsCommandPaletteOpen}
          workspaces={workspaceConfig}
          // Over Settings there's no dashboard shown: every team alike.
          currentWorkspaceId={isAppSettingsOpen ? null : shownId}
          onOpenPage={handleOpenPage}
          onOpenDashboardSettings={openConfig}
          onOpenWorkspace={handleOpenTabGuarded}
          onCreateNewWorkspace={openNewDashboard}
          onCreateNewFolder={() =>
            handleOpenPage("dashboards", {
              folderLink: { newFolder: true, nonce: Date.now() },
            })
          }
          onLoadDashboard={() => setIsDashboardLoaderOpen(true)}
          providers={appContext?.providers || {}}
          onCreateNewProvider={() => openAppSettings("providers", null, true)}
          onOpenProviderDetail={(name) => openAppSettings("providers", name)}
          themes={themes || {}}
          currentThemeKey={themeKey}
          themeVariant={themeVariant}
          onChangeTheme={changeCurrentTheme}
          onOpenThemeManager={handleOpenThemeManager}
          onToggleThemeVariant={handleToggleThemeVariant}
          onOpenSettings={() => openAppSettings("general")}
          debugMode={appContext?.debugMode || false}
          onToggleDebugMode={() =>
            appContext?.changeDebugMode &&
            appContext.changeDebugMode(!appContext.debugMode)
          }
          onOpenDiscover={() => openAppSettings("widgets")}
          onCreate={openCreateWindow}
        />
      )}

      {/* Phase 2B unsaved-changes guard. Rendered at the root so it
          sits above every other surface (sidebar, modals, popouts).
          Triggered by `pendingNavigation` — set by handleToggleEditMode
          and handleOpenTabGuarded when they intercept a destructive
          action mid-edit. Discard commits the pending navigation;
          Cancel keeps the user in edit mode with their changes. */}
      {/* A widget's ⋯ › Remove from dashboard (DASH-314). */}
      <ConfirmationModal
        isOpen={Boolean(widgetToRemove)}
        setIsOpen={(open) => {
          if (!open) setWidgetToRemove(null);
        }}
        title={`Remove ${widgetToRemove?.label || "this widget"}?`}
        message="It comes off this dashboard, with its settings and links. The widget itself stays installed."
        confirmLabel="Remove"
        cancelLabel="Keep it"
        variant="danger"
        onConfirm={() => {
          const w = widgetToRemove;
          setWidgetToRemove(null);
          if (w && w.remove) w.remove();
        }}
        onCancel={() => setWidgetToRemove(null)}
      />
      {/* Leaving the Bots view with unsaved bot settings. */}
      <ConfirmationModal
        isOpen={Boolean(pendingLeaveBots)}
        setIsOpen={(open) => {
          if (!open) setPendingLeaveBots(null);
        }}
        title="Discard unsaved changes?"
        message="This bot's settings have changes that haven't been saved. Discard them and continue?"
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        variant="danger"
        onConfirm={() => {
          const action = pendingLeaveBots;
          setPendingLeaveBots(null);
          botsDirtyRef.current = false;
          if (action) action();
        }}
        onCancel={() => setPendingLeaveBots(null)}
      />
      <ConfirmationModal
        isOpen={Boolean(pendingNavigation)}
        setIsOpen={(open) => {
          if (!open) setPendingNavigation(null);
        }}
        title="Discard unsaved changes?"
        message={
          pendingNavigation?.kind === "cancel-edit"
            ? "You have edits that haven't been saved. Discard them and exit edit mode?"
            : "You have edits that haven't been saved. Discard them and leave this dashboard?"
        }
        // Phase 1e (CRE-006 AC7): list what will be discarded and kept.
        children={
          cancelChanges && cancelChanges.discarded.length > 0 ? (
            <DiscardList changes={cancelChanges} />
          ) : null
        }
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        variant="danger"
        onConfirm={() => {
          const pending = pendingNavigation;
          // Clear the prompt first so the modal teardown doesn't race
          // a re-trigger from the same dirty-state read.
          setPendingNavigation(null);
          if (!pending) return;
          if (pending.kind === "cancel-edit") {
            performCancelEdit();
          } else {
            // Clear edit refs + dirty flag before navigating so the
            // next view doesn't inherit dirty state.
            currentWorkspaceRef.current = null;
            originalWorkspaceRef.current = null;
            setIsDirty(false);
            setPreviewMode(true);
            if (pending.kind === "open-workspace") {
              handleOpenTab(pending.workspace);
            }
          }
        }}
        onCancel={() => setPendingNavigation(null)}
      />
      {/* A widget moved to another page: where, Go to it, Undo. */}
      {moveNotice ? (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50"
          data-testid="move-notice"
        >
          <Toast
            key={moveNotice.at}
            type={moveNotice.error ? "error" : null}
            message={
              moveNotice.error
                ? `Couldn't move it: ${moveNotice.error}`
                : `Moved ${moveNotice.name} to ${moveNotice.toPage.name}`
            }
            duration={10000}
            onClose={() => setMoveNotice(null)}
          >
            {moveNotice.error ? null : (
              <div className="flex flex-row gap-2 pt-2">
                <Button3
                  title={`Go to ${moveNotice.toPage.name}`}
                  size="sm"
                  onClick={() => {
                    navigateToPage(moveNotice.toPage.id);
                    setMoveNotice(null);
                  }}
                />
                <Button3 title="Undo" size="sm" onClick={undoMove} />
              </div>
            )}
          </Toast>
        </div>
      ) : null}
      <WidgetCodeModal
        isOpen={!!codeView}
        onClose={() => setCodeView(null)}
        name={codeView ? codeView.name : ""}
        sources={codeViewSources}
      />
      {/* A provider's setup, in front of any window (dash-profiles). */}
      <ProviderSetupHost />
    </LayoutContainer>
  );
};
