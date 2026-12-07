import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useMemo,
} from "react";
import {
  AlertBanner,
  Button,
  Button3,
  ButtonIcon,
  ConfirmationModal,
  ResizeHandle,
  SegmentedControl,
  SelectInput,
  ThemeContext,
  useResizableWidth,
} from "@trops/dash-react";
import { BotAvatar } from "./BotAvatar";
import { TeamChart } from "./TeamChart";
import { BotPageModal } from "./BotPageModal";
import { BotFlowSummary } from "./BotFlowSummary";
import { BotRunControls } from "./BotRunControls";
import { BotDetail } from "../Settings/details/BotDetail";
import { PublishBotDialog } from "./PublishBotDialog";
import { TeamBudgetDialog } from "./TeamBudgetDialog";
import { useRegistryAuthGate } from "../../hooks/useRegistryAuthGate";
import { AppContext } from "../../Context/App/AppContext";
import { ComponentManager } from "../../ComponentManager";
import { STATUS_DOT, triggerSummary } from "./teamUtils";
import {
  addTrigger,
  botRefOf,
  eventChoices,
  removeTrigger,
  updateTrigger,
} from "./teamDiagram";
import {
  diagramWidgets,
  unwireChange,
  widgetEdges,
  wireChange,
} from "./widgetDiagram";
import { BotChecksModal } from "./BotChecksModal";
import { LINES, linesOrDefault } from "./teamFlow";
import { TeamChartLegend } from "./TeamChartLegend";
import { liveChecks } from "./checksView";
import { useGoals } from "../../hooks/useGoals";
import { useJobs } from "../../hooks/useJobs";
import { jobIndex } from "../Jobs/jobText";
import { applyWiringChanges } from "../../utils/listenerResolution";
import { applyBulkUserPrefs } from "../../utils/applyBulkUserPrefs";
import { findWidgetTarget } from "../LeadWorkspace/useWidgetTarget";
import { dropBotForm, keepBotForm } from "./botFormDrafts";
import { useTeamSetup } from "./useTeamSetup";
import { TeamSetupBadge, TeamSetupBanner } from "./TeamSetupBanner";
import { needsSetupIds } from "../../utils/teamSetupStatus";
import { openTeamSetup } from "./openTeamSetup";
import { OverflowMenu } from "../AppPages/ManageLayout";

/**
 * BotsView — a dashboard's team, full stage (bot-teams PRD TEAM-011).
 *
 * Left: the team (lead pinned, then members, status dots, + Add bot).
 * Right: the selected bot's page (BotPage, app-navigation NAV-016 AC6 — the
 * same page as Manage › Bots) with this team's actions under ⋯; a new bot
 * gets the bot form to save it first. A lead asked to make something hands
 * it to the Dash team (its answer's button opens a Dash Lead conversation). Leaving unsaved
 * Settings edits asks first. Narrow windows swap the team list for a bot
 * picker.
 *
 * @param {object} workspace   the dashboard
 * @param {object[]} workspaces all dashboards (bot form's Team field)
 * @param {object} team        useTeamBots(workspace.id)
 * @param {boolean} [narrow]   force the narrow layout (else measured)
 * @param {(dirty: boolean) => void} [onDirtyChange]  unsaved Settings edits
 *   (the stage guards leaving the Bots view with them)
 * @param {(section: string) => void} [onOpenSettings]  error next steps
 * @param {{ botId: string, tab?: string, seq: number }} [focus]  open on a
 *   bot + tab (the Bot monitor's "Open in Bots view"); a new `seq` re-applies
 *   it, through the unsaved-changes guard. A new bot's form ("__new__",
 *   Create's blank bot or copy) may bring `initial` and its `note`.
 *
 * + Add bot opens Create, making a bot for this dashboard: Ask AI, the
 * registry, a copy, a blank form or a file (lead-workspace "make it in
 * Create").
 */
const NEW_BOT = "__new__";
const NARROW_PX = 900;
const DOT = STATUS_DOT;

const getWidgetConfig = (name) =>
  (name && ComponentManager.config(name)) || null;

function api() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

function useNarrow(ref, forced) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof forced === "boolean") return undefined;
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => {
      setNarrow(entry.contentRect.width < NARROW_PX);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, forced]);
  return typeof forced === "boolean" ? forced : narrow;
}

/** The view's content width (px), or 0 until measured. */
function useContentWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => {
      setWidth(Math.round(entry.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

// The bot panel beside the diagram (TEAM-014): the user drags its edge.
// Starts at half; the diagram keeps DIAGRAM_MIN, the panel PANEL_MIN.
const PANEL_WIDTH_KEY = "dash:botsView:panelWidth";
const PANEL_GAP = 16; // gap-4 between the diagram and the panel
const PANEL_MIN = 360;
const DIAGRAM_MIN = 320;

// A bot's page has no conversation (lead-workspace release 6b): the lead
// is asked in the lead workspace.
const TABS = ["activity", "log", "spending", "settings"];

// Diagram / List (TEAM-014), remembered per viewer. Storage can be blocked.
const MODE_KEY = "dash:botsView:mode";
const readMode = () => {
  try {
    return window.localStorage.getItem(MODE_KEY) === "list"
      ? "list"
      : "diagram";
  } catch (_e) {
    return "diagram";
  }
};
const writeMode = (mode) => {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch (_e) {
    // Not remembered — fine.
  }
};
// The diagram's Lines toggle (DASH-139), remembered per viewer.
const LINES_KEY = "dash:botsView:lines";
const readLines = () => {
  try {
    return linesOrDefault(window.localStorage.getItem(LINES_KEY));
  } catch (_e) {
    return linesOrDefault(null);
  }
};
const writeLines = (v) => {
  try {
    window.localStorage.setItem(LINES_KEY, v);
  } catch (_e) {
    // Not remembered — fine.
  }
};

export const BotsView = ({
  workspace,
  workspaces = [],
  team,
  narrow,
  focus = null,
  onDirtyChange = null,
  onOpenSettings = null,
  // A new bot's form request was used (its seq): the host lets it go, so
  // coming back to this view never opens it again.
  onFocusApplied = null,
  // A change to this dashboard made from the diagram (a line from a bot to
  // a widget, TD-009): (change(ws) => ws, what) => Promise — saved right
  // away, or refused with the reason (unsaved edits).
  onChangeDashboard = null,
}) => {
  const currentTheme = (useContext(ThemeContext) || {}).currentTheme || {};
  const appContext = useContext(AppContext);
  const providers = appContext?.providers || {};
  const muted = `${currentTheme["text-neutral-medium"] || "text-gray-400"} dr-role-muted`;
  const hairline = `${currentTheme["border-neutral-dark"] || "border-gray-700"} dr-role-hairline`;
  const selectedBg = `${currentTheme["bg-neutral-very-dark"] || "bg-gray-800"} dr-role-surface`;
  const selectedBorder =
    currentTheme["border-primary-dark"] || "border-gray-600";
  const strong = `${currentTheme["text-neutral-light"] || "text-gray-200"} dr-role-text`;

  const rootRef = useRef(null);
  const isNarrow = useNarrow(rootRef, narrow);
  const contentWidth = useContentWidth(rootRef);
  const panelRoom = Math.max(0, contentWidth - PANEL_GAP);
  const { width: panelWidth, handleProps: panelHandle } = useResizableWidth({
    defaultWidth: Math.round(panelRoom / 2),
    min: PANEL_MIN,
    max: panelRoom - DIAGRAM_MIN,
    edge: "left",
    storageKey: PANEL_WIDTH_KEY,
  });

  const lead = team ? team.lead : null;
  const members = team ? team.members : [];
  const all = [lead, ...members].filter(Boolean);

  const focusTarget =
    focus && all.some((b) => b.id === focus.botId) ? focus : null;
  const [selectedId, setSelectedId] = useState(
    () =>
      (focusTarget && focusTarget.botId) ||
      (lead && lead.id) ||
      (members[0] && members[0].id) ||
      null,
  );
  const [tab, setTab] = useState(() =>
    focusTarget && TABS.includes(focusTarget.tab)
      ? focusTarget.tab
      : "activity",
  );
  const [menuOpen, setMenuOpen] = useState(false);
  // Team diagram (TEAM-014): the view, and whether the selected bot's
  // Conversation / Activity / Settings is open beside the diagram (else its
  // summary is). A focus request (Open in Bots view) opens it.
  const [mode, setModeState] = useState(readMode);
  const [detailOpen, setDetailOpen] = useState(() => !!focusTarget);
  const setMode = (next) => {
    setModeState(next);
    writeMode(next);
  };
  // The diagram's connections panel (DASH-139): open for the selected bot
  // after a click on it; nothing is selected on the diagram until then.
  const [panelOpen, setPanelOpen] = useState(false);
  const [lines, setLinesState] = useState(readLines);
  const setLines = (next) => {
    const v = linesOrDefault(next);
    setLinesState(v);
    writeLines(v);
  };
  // Team export (TEAM-006): the last outcome ({ text, details?: string[] }).
  const [teamNote, setTeamNote] = useState(null);
  // A new bot's form from Create: a copy's values and what came along.
  const [newFrom, setNewFrom] = useState(null);
  // Registry publish (TEAM-006 slice 3a): what's being published and how
  // it went.
  const { ensureAuthed, authGate } = useRegistryAuthGate();
  const [publishTarget, setPublishTarget] = useState(null);
  const [publishPreview, setPublishPreview] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState(null);
  const [publishError, setPublishError] = useState(null);
  const [allBots, setAllBots] = useState([]);
  const nameOf = useMemo(() => {
    const names = new Map(allBots.map((b) => [b.id, b.name]));
    return (id) => names.get(id) || id;
  }, [allBots]);
  const dirtyRef = useRef(false);
  // Unsaved Settings edits: kept in a ref for the guard, and reported to the
  // host (the stage guards the header's Dashboard switch with it).
  const onDirtyRef = useRef(onDirtyChange);
  onDirtyRef.current = onDirtyChange;
  const setDirty = useCallback((d) => {
    if (dirtyRef.current === d) return;
    dirtyRef.current = d;
    if (onDirtyRef.current) onDirtyRef.current(d);
  }, []);
  // Bumped by "Discard changes" to remount the form from the saved bot.
  const [formKey, setFormKey] = useState(0);
  // Bumped when the view picks a bot or tab (a click, Open in Bots view), so
  // the bot page reopens on it.
  const [pageSeq, setPageSeq] = useState(0);
  const reopenPage = () => setPageSeq((n) => n + 1);
  const [pendingNav, setPendingNav] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // All bots (any dashboard) — the form's "Another bot" event source and
  // names for trigger chains. Reloaded when bots change anywhere.
  useEffect(() => {
    const bots = api();
    if (!bots || !bots.list) return undefined;
    const load = () =>
      Promise.resolve(bots.list())
        .then((l) => setAllBots(Array.isArray(l) ? l : []))
        .catch(() => {});
    load();
    const id = bots.onListChanged ? bots.onListChanged(load) : null;
    return () => {
      if (id !== null && bots.removeListener) bots.removeListener(id);
    };
  }, []);

  // Providers' types and tools (TEAM-014): which tool events a bot can
  // trigger others on, in the diagram's trigger popover.
  const [toolSources, setToolSources] = useState([]);
  const workspaceId = workspace ? workspace.id : null;
  useEffect(() => {
    const bots = api();
    if (!bots || !bots.listToolSources) return undefined;
    let alive = true;
    Promise.resolve(bots.listToolSources(workspaceId))
      .then((l) => alive && setToolSources(Array.isArray(l) ? l : []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [workspaceId]);

  // Fall back to the lead when the selection disappears (deleted elsewhere).
  useEffect(() => {
    if (selectedId === NEW_BOT) return;
    if (!all.some((b) => b.id === selectedId)) {
      setSelectedId((lead && lead.id) || (members[0] && members[0].id) || null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team && team.bots]);

  const selected =
    selectedId === NEW_BOT
      ? null
      : all.find((b) => b.id === selectedId) || null;
  const isLead = !!(selected && selected.role === "lead");

  // Navigation that would drop unsaved Settings edits asks first.
  const guarded = useCallback((nav) => {
    if (dirtyRef.current) setPendingNav(() => nav);
    else nav();
  }, []);

  // Another bot while one's window is open: the window asks (DASH-287).
  const guardedBot = (nav) =>
    detailOpen && selected && selectedId !== NEW_BOT ? nav() : guarded(nav);
  const select = (id) =>
    guardedBot(() => {
      setDirty(false);
      setSelectedId(id);
      setTab(id === NEW_BOT ? "settings" : "activity");
      reopenPage();
      setMenuOpen(false);
      // Its window opens (DASH-287); a new bot's form opens beside.
      setDetailOpen(true);
    });

  // Diagram: open a bot's tab beside the diagram / back to its summary.
  const openBot = (id, nextTab) => {
    // "Ask the lead": its conversation, in the lead workspace (release 6b).
    const asked = all.find((b) => b.id === id);
    if (nextTab === "conversation" && asked && asked.role === "lead") {
      guarded(() =>
        window.dispatchEvent(
          new CustomEvent("dash:open-workspace", {
            detail: { key: `lead:${id}` },
          }),
        ),
      );
      return;
    }
    guardedBot(() => {
      setDirty(false);
      setSelectedId(id);
      setTab(TABS.includes(nextTab) ? nextTab : "activity");
      reopenPage();
      setMenuOpen(false);
      setDetailOpen(true);
    });
  };
  // + Add bot: Create, making a bot for this dashboard (Ask AI, the
  // registry, a copy, a blank form, a file).
  const addBot = () =>
    guarded(() =>
      window.dispatchEvent(
        new CustomEvent("dash:open-workspace", {
          detail: {
            key: "role:dashlead",
            making: {
              kind: "bot",
              from: "dashboard",
              target: workspace
                ? { id: String(workspace.id), name: workspace.name || "" }
                : null,
            },
          },
        }),
      ),
    );
  const closeDetail = () =>
    guarded(() => {
      setDirty(false);
      setDetailOpen(false);
      // Back to its connections panel (a new bot has none).
      setPanelOpen(selectedId !== NEW_BOT);
      // A new bot has no summary — back to the lead (or first bot).
      if (selectedId === NEW_BOT) {
        setSelectedId(
          (lead && lead.id) || (members[0] && members[0].id) || null,
        );
        setTab("activity");
      }
    });

  // An existing bot's window (BotPageModal, DASH-287): a new request on
  // each pick, so it reopens on the page asked for.
  const botRequest = useMemo(
    () =>
      detailOpen && selected ? { botId: selected.id, tab, seq: pageSeq } : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detailOpen, selected && selected.id, pageSeq],
  );
  const closeBotWindow = () => {
    setDirty(false);
    setDetailOpen(false);
    setMenuOpen(false);
    // Back to its connections panel on the diagram.
    if (mode === "diagram") setPanelOpen(true);
  };

  // A new focus request (seq) from the Bot monitor re-selects its bot.
  // Only a request that found its bot at mount counts as applied; otherwise
  // it applies once the team loads.
  const appliedSeq = useRef(focusTarget ? focus.seq : null);
  useEffect(() => {
    if (!focus || focus.seq === appliedSeq.current) return;
    // A new bot's form (Create's blank bot or copy), filled in if a copy.
    if (focus.botId === NEW_BOT) {
      // Only for this dashboard (the stage keeps one focus for all of them).
      if (
        focus.workspaceId != null &&
        !(workspace && String(workspace.id) === String(focus.workspaceId))
      )
        return;
      appliedSeq.current = focus.seq;
      guarded(() => {
        setDirty(false);
        setNewFrom(
          focus.initial
            ? {
                initial: focus.initial,
                note: focus.note,
                // A form kept in Recent, picked up again (TST-003).
                draftId: focus.draftId || null,
              }
            : null,
        );
        setSelectedId(NEW_BOT);
        setTab("settings");
        setFormKey((k) => k + 1);
        setMenuOpen(false);
        setDetailOpen(true);
      });
      if (onFocusApplied) onFocusApplied(focus.seq);
      return;
    }
    if (!all.some((b) => b.id === focus.botId)) return;
    appliedSeq.current = focus.seq;
    // A job's "See its checks" (bot-checks CHK-003): the bot selected on
    // the diagram, with its checks window open.
    if (focus.tab === "checks") {
      guarded(() => {
        setDirty(false);
        setSelectedId(focus.botId);
        setMenuOpen(false);
        setDetailOpen(false);
        setChecksFor(focus.botId);
      });
      return;
    }
    guardedBot(() => {
      setDirty(false);
      setSelectedId(focus.botId);
      setTab(TABS.includes(focus.tab) ? focus.tab : "activity");
      reopenPage();
      setMenuOpen(false);
      setDetailOpen(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    focus && focus.seq,
    focus && focus.botId,
    team && team.bots,
    workspace && workspace.id,
  ]);

  const afterChange = () => team && team.refresh && team.refresh();

  // The team's setup (DASH-119): a badge in the header, a banner until it's
  // ready, "Needs setup" on those bots; "Finish setup ›" opens the first
  // one's Settings (or, with no one bot to fix, the team's setup).
  const setup = useTeamSetup(workspaceId, team ? team.bots || all : []);
  const setupIds = needsSetupIds(setup);
  const finishSetup = (first) => {
    if (first && all.some((b) => b.id === first.botId)) {
      openBot(first.botId, "settings");
      return;
    }
    guarded(() => openTeamSetup(workspaceId));
  };
  // Team setup (DASH-118): the team's page under Manage › Bots, at its
  // setup sections (settings, Check setup, self-test, checks).
  const teamSetupButton = workspace ? (
    <Button3
      title="Team setup"
      size="sm"
      onClick={() => guarded(() => openTeamSetup(workspaceId))}
    />
  ) : null;
  const setupBanner = (
    <TeamSetupBanner status={setup} onFinish={finishSetup} finishWithoutBot />
  );

  // Diagram wiring (TEAM-014 slice 2): a trigger is a subscription on the
  // target bot, saved with the bot like the Settings picker does.
  const findBot = (id) => all.find((b) => b.id === id) || null;
  const saveTrigger = async ({
    mode,
    sourceId,
    targetId,
    oldEventType,
    event,
    label,
    note,
    // Its action and "only when" (DASH-187); none is a hand-on.
    action,
    when,
  }) => {
    const bots = api();
    const source = findBot(sourceId);
    const target = await latestBot(targetId);
    if (!bots || !source || !target) throw new Error("bot not found");
    const extras = { action, when };
    const next =
      mode === "edit"
        ? updateTrigger(
            target,
            oldEventType,
            source,
            event,
            label,
            note,
            extras,
          )
        : addTrigger(target, source, event, label, note, extras);
    // Only the triggers change — the rest of the bot stays as saved.
    await bots.save({ id: target.id, subscriptions: next.subscriptions });
    afterChange();
  };
  const removeTriggerFrom = async ({ targetId, eventType }) => {
    const bots = api();
    const target = await latestBot(targetId);
    if (!bots || !target) throw new Error("bot not found");
    await bots.save({
      id: target.id,
      subscriptions: removeTrigger(target, eventType).subscriptions,
    });
    afterChange();
  };
  // Lines from a bot to a widget (TD-009): a listener on the widget, or
  // which bot a Bot results widget shows — saved on the dashboard right
  // away. A widget that can't receive it yet goes to the Dash team.
  const widgets = useMemo(
    () =>
      diagramWidgets(workspace, (component, item) =>
        ComponentManager.config(component, item),
      ),
    [workspace],
  );
  const changeDashboard = async (change, what) => {
    if (!onChangeDashboard)
      throw new Error("this dashboard can't be changed here");
    await onChangeDashboard(change, what);
  };
  const connectWidget = async ({
    widget,
    sourceId,
    event,
    handlerName,
    edge,
  }) => {
    const source = findBot(sourceId);
    if (!source) throw new Error("bot not found");
    await changeDashboard(
      (ws) =>
        applyWiringChanges(ws, {
          adds: [wireChange(widget, source, event, handlerName)],
          removes: edge && edge.raw ? [unwireChange(widget, edge)] : [],
        }),
      "listener",
    );
  };
  const removeWidgetLine = async ({ widget, edge }) => {
    if (!edge || !edge.raw) return;
    await changeDashboard(
      (ws) => applyWiringChanges(ws, { removes: [unwireChange(widget, edge)] }),
      "listener",
    );
  };
  const showHere = async ({ widget, botId }) => {
    await changeDashboard(
      (ws) =>
        applyBulkUserPrefs(ws, [
          { widgetId: widget.itemId, key: "botId", value: botId || "" },
        ]),
      "widget settings",
    );
  };
  // The Dash team changes the widget (Create, a change to that widget),
  // with what to connect once it's saved.
  const askAboutWidget = ({
    widget,
    sourceId,
    event,
    label,
    ask,
    handlerName,
  }) => {
    const source = findBot(sourceId);
    if (!source || !workspace) return;
    guarded(() =>
      window.dispatchEvent(
        new CustomEvent("dash:edit-widget-with-ai", {
          detail: {
            widgetComponentName: widget.component,
            sourcePackage: widget.sourcePackage,
            widgetId: widget.itemId,
            gridItemId: widget.gridItemId,
            cellNumber: widget.cellNumber,
            workspaceId: workspace.id,
            pageId: widget.pageId,
            scope: "main",
            userPrefs: widget.settings,
            selectedProviders: widget.providers,
            wire: {
              botId: source.id,
              botName: source.name,
              ref: botRefOf(source),
              event,
              eventLabel: label,
              handlerName,
              ask,
            },
          },
        }),
      ),
    );
  };
  const targetFor = (widget) =>
    findWidgetTarget(
      { component: widget.component, sourcePackage: widget.sourcePackage },
      {
        api: window.mainApi || {},
        appId: appContext?.credentials?.appId,
      },
    );

  // The bot as saved right now (the view's copy can be behind a save made
  // elsewhere); falls back to the view's copy.
  const latestBot = async (id) => {
    const bots = api();
    if (bots && bots.get) {
      const fresh = await Promise.resolve(bots.get(id)).catch(() => null);
      if (fresh) return fresh;
    }
    return findBot(id);
  };

  // A bot's own checks (bot-checks CHK-002): the window from its box, and
  // what they're doing now (DASH-12) — a click on a job opens it in Jobs.
  const { goals } = useGoals(workspace ? workspace.id : null);
  // The team's jobs (DASH-170): which job each check line belongs to.
  const { jobs: teamJobList } = useJobs(workspace ? workspace.id : null, {
    limit: 100,
    skip: !workspace,
  });
  const teamJobs = useMemo(() => jobIndex(teamJobList), [teamJobList]);
  const [checksFor, setChecksFor] = useState(null);
  const checksBot = checksFor ? findBot(checksFor) : null;
  const saveChecks = async ({ checks, adds = [], removes = [] }) => {
    const bots = api();
    const bot = checksBot;
    if (!bots || !bot) throw new Error("bot not found");
    // Where its work goes: the same saves as the diagram's lines. The
    // dashboard's widgets change first, in one save (it can refuse while
    // the dashboard is being edited — then nothing has changed yet).
    const unwires = [];
    const prefs = [];
    for (const t of [...removes, ...adds]) {
      if (t.type !== "widget") continue;
      const adding = adds.includes(t);
      if (adding || (t.edge && t.edge.kind === "results")) {
        prefs.push({
          widgetId: t.widget.itemId,
          key: "botId",
          value: adding ? bot.id : "",
        });
      } else if (t.edge && t.edge.raw) {
        unwires.push(unwireChange(t.widget, t.edge));
      }
    }
    try {
      if (unwires.length || prefs.length) {
        await changeDashboard(
          (ws) =>
            applyBulkUserPrefs(
              unwires.length
                ? applyWiringChanges(ws, { removes: unwires })
                : ws,
              prefs,
            ),
          "listener",
        );
      }
      for (const t of removes) {
        if (t.type === "bot") {
          await removeTriggerFrom({ targetId: t.id, eventType: t.eventType });
        }
      }
      for (const t of adds) {
        if (t.type === "bot") {
          await saveTrigger({
            mode: "add",
            sourceId: bot.id,
            targetId: t.id,
            oldEventType: null,
            event: "completed",
            label: "Completed",
            note: "",
          });
        }
      }
      await bots.save({ id: bot.id, checks });
    } finally {
      afterChange();
    }
    setChecksFor(null);
  };

  // Place a bot widget on this dashboard (TEAM-012) and say how it went.
  const showOnDashboard = async (kind, bot = null) => {
    const bots = api();
    if (!bots || !bots.addBotWidget || !workspace) return;
    setMenuOpen(false);
    const r =
      (await bots.addBotWidget(
        workspace.id,
        kind === "results" ? { kind, botId: bot.id } : { kind },
      )) || {};
    setTeamNote({
      text: r.error
        ? r.error
        : kind === "results"
          ? `Added ${bot.name}'s results to the dashboard.`
          : "Added Bot activity to the dashboard.",
    });
  };

  const saveBot = async (definition, opts = {}) => {
    const bots = api();
    const saved = await bots.save(definition);
    // Created: a form kept in Recent for it goes (TST-003).
    if (selectedId === NEW_BOT && newFrom && newFrom.draftId) {
      dropBotForm(newFrom.draftId);
    }
    setNewFrom(null);
    if (opts.showOnDashboard && saved && saved.id) {
      await showOnDashboard("results", saved);
    }
    setDirty(false);
    afterChange();
    // A new bot: the form closes, back to the team with it selected.
    if (selectedId === NEW_BOT && saved && saved.id) {
      setSelectedId(saved.id);
      setTab("activity");
      setDetailOpen(false);
    }
    return saved;
  };

  const removeFromTeam = async () => {
    const bots = api();
    if (!bots || !selected) return;
    await bots.save({ ...selected, workspaceId: null });
    setMenuOpen(false);
    afterChange();
  };

  const deleteBot = async () => {
    const bots = api();
    if (!bots || !selected) return;
    await bots.delete(selected.id);
    setConfirmDelete(false);
    setMenuOpen(false);
    afterChange();
  };

  // ─── Team export/import (TEAM-006/007, slice 1) ───────────────────

  const exportTeam = async () => {
    const bots = api();
    if (!bots || !bots.exportTeam || !workspace) return;
    const r =
      (await bots.exportTeam(workspace.id, { name: workspace.name })) || {};
    if (r.saved) {
      const file = String(r.filePath || "")
        .split(/[\\/]/)
        .pop();
      setTeamNote({
        text: `Saved ${file} (${r.members} bot${r.members === 1 ? "" : "s"}).`,
        details: r.notIncluded || [],
      });
    } else if (r.error) {
      setTeamNote({ text: r.error });
    }
  };

  const openPublish = async (kind) => {
    const bots = api();
    if (!bots || !bots.previewPublish || !workspace) return;
    setMenuOpen(false);
    const signedIn = await ensureAuthed({
      message: "Sign in to the Dash registry to publish.",
    });
    if (!signedIn) return;
    const target = {
      kind,
      workspaceId: workspace.id,
      ...(kind === "bot" && selected ? { botId: selected.id } : {}),
      name: workspace.name,
    };
    const preview = (await bots.previewPublish(target)) || {};
    if (preview.error) {
      setTeamNote({ text: preview.error });
      return;
    }
    setPublishTarget(target);
    setPublishResult(null);
    setPublishError(null);
    setPublishPreview(preview);
  };

  const doPublish = async (meta) => {
    const bots = api();
    if (!bots || !publishTarget) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const r = (await bots.publish({ ...publishTarget, meta })) || {};
      if (r.success) {
        setPublishResult(r);
        afterChange();
      } else {
        setPublishError(r.error || "Publish failed.");
      }
    } finally {
      setPublishing(false);
    }
  };

  // Team budget (bot-factory US-019 AC2).
  const [teamBudgetOpen, setTeamBudgetOpen] = useState(false);

  const closePublish = () => {
    setPublishPreview(null);
    setPublishTarget(null);
    setPublishResult(null);
    setPublishError(null);
  };

  // The team's other actions, under ⋯ next to Team setup (DASH-118,
  // mockup 1): budget, export, activity on the dashboard, publish.
  const teamMenu = (
    <OverflowMenu
      ariaLabel="More team actions"
      items={[
        workspace
          ? {
              label: "Team budget…",
              onClick: () => setTeamBudgetOpen(true),
            }
          : null,
        { label: "Export team", onClick: exportTeam },
        {
          label: "Show team activity",
          onClick: () => showOnDashboard("activity"),
        },
        {
          label: "Publish team…",
          onClick: () => openPublish("team"),
        },
      ]}
    />
  );
  // What the last of them did (an export's file, a publish's error).
  const teamNoteView = teamNote ? (
    <div
      className={`text-xs flex flex-col gap-0.5 ${muted}`}
      data-testid="team-note"
    >
      <span>{teamNote.text}</span>
      {teamNote.details && teamNote.details.length ? (
        <>
          <span>Not included:</span>
          {teamNote.details.map((d, i) => (
            <span key={i}>{`· ${d}`}</span>
          ))}
        </>
      ) : null}
    </div>
  ) : null;

  const turnOffLead = async () => {
    const bots = api();
    if (!bots || !workspace) return;
    await bots.setLeadEnabled(workspace.id, false, workspace.name);
    setMenuOpen(false);
    afterChange();
  };

  const turnOnLead = async () => {
    const bots = api();
    if (!bots || !workspace) return;
    await bots.setLeadEnabled(workspace.id, true, workspace.name);
    afterChange();
  };

  const row = (b) => {
    const s = team ? team.statusOf(b.id) : "Idle";
    const dot = DOT[s] || DOT.Idle;
    const active = b.id === selectedId;
    return (
      <button
        key={b.id}
        type="button"
        onClick={() => select(b.id)}
        aria-current={active ? "true" : undefined}
        className={`w-full text-left rounded-lg px-3 py-2 flex flex-row items-center gap-3 border ${
          active ? `${selectedBg} ${selectedBorder}` : "border-transparent"
        }`}
      >
        <BotAvatar bot={b} />
        <div className="flex-1 min-w-0">
          <div className="flex flex-row items-center gap-2 text-sm font-medium">
            <span className="truncate">{b.name}</span>
            {b.role === "lead" ? (
              <span
                className={`text-xs uppercase tracking-wider font-semibold ${muted}`}
              >
                Lead
              </span>
            ) : null}
          </div>
          <div className={`text-xs truncate ${muted}`}>
            {b.role === "lead"
              ? "Answers questions about this team"
              : triggerSummary(b)}
          </div>
        </div>
        <span
          role="img"
          aria-label={s}
          title={s}
          className={`h-2 w-2 rounded-full flex-shrink-0 ${dot}`}
        />
      </button>
    );
  };

  const teamLabel = (
    <h3 className={`text-sm font-semibold ${strong}`}>
      Team{" "}
      <span className={`font-normal ${muted}`}>
        · {all.length} bot{all.length === 1 ? "" : "s"}
      </span>
    </h3>
  );
  const viewSwitch = (
    <SegmentedControl
      ariaLabel="Team view"
      size="sm"
      value={mode}
      onChange={(v) => setMode(v === "list" ? "list" : "diagram")}
      options={[
        { value: "diagram", label: "Diagram" },
        { value: "list", label: "List" },
      ]}
    />
  );

  const teamList = (
    <nav
      aria-label="Team"
      className={`w-72 flex-shrink-0 dr-card flex flex-col gap-1 rounded-xl border p-2 ${hairline}`}
    >
      <div className="flex flex-row items-center justify-between gap-2 px-2 pt-1 pb-2">
        {teamLabel}
        {viewSwitch}
      </div>
      {setup.ready ? null : <div className="px-1 pb-2">{setupBanner}</div>}
      {lead ? (
        row(lead)
      ) : (
        <div
          className={`flex flex-row items-center justify-between px-3 py-2 text-xs ${muted}`}
        >
          <span>Team lead is off</span>
          <Button3 title="Turn on" size="sm" onClick={turnOnLead} />
        </div>
      )}
      <div className={`border-t my-1 ${hairline}`} />
      {members.map(row)}
      {!members.length ? (
        <div className={`px-3 py-2 text-xs ${muted}`}>
          No bots on this dashboard yet.
        </div>
      ) : null}
      <div className="flex-1" />
      {teamNoteView}
      <div className="flex flex-row items-center gap-2">
        {teamSetupButton}
        <span className="flex-1">
          <Button title="Add bot" size="sm" onClick={addBot} />
        </span>
        {teamMenu}
      </div>
    </nav>
  );

  // Diagram mode (TEAM-014, DASH-139): the team in work order with the
  // selected bot's connections panel; the header has the widget count, the
  // Lines toggle, Diagram / List and + Add bot; team actions stay
  // reachable underneath.
  // A click selects a bot and opens its panel (with its page open beside
  // the diagram, the page switches to it); a click on it again or ✕ closes.
  const selectOnDiagram = (id) => {
    if (!id) {
      setPanelOpen(false);
      return;
    }
    if (detailOpen) {
      openBot(id, tab);
      return;
    }
    guarded(() => {
      setDirty(false);
      setSelectedId(id);
      setTab("activity");
      setMenuOpen(false);
      setPanelOpen(true);
    });
  };
  const diagramSelected =
    (panelOpen || detailOpen) && selectedId !== NEW_BOT ? selectedId : null;
  const teamDiagram = (
    <section
      aria-label="Team"
      className={`dr-card flex-1 min-w-0 min-h-0 flex flex-col rounded-xl border ${hairline}`}
    >
      <div
        className={`flex flex-row flex-wrap items-center gap-3 px-4 py-3 border-b ${hairline}`}
      >
        {teamLabel}
        <TeamSetupBadge status={setup} />
        <span className={`flex-1 text-xs ${muted}`}>
          {widgets.length
            ? `· ${widgets.length} widget${widgets.length === 1 ? "" : "s"} on this dashboard`
            : ""}
        </span>
        <span className={`text-xs ${muted}`}>Lines</span>
        <SegmentedControl
          ariaLabel="Lines"
          size="sm"
          value={lines}
          onChange={setLines}
          options={LINES}
        />
        <TeamChartLegend />
        {viewSwitch}
        {teamSetupButton}
        <Button title="Add bot" size="sm" onClick={addBot} />
        {teamMenu}
      </div>
      {/* The diagram and its panel scroll on their own (DASH-139). */}
      <div className="flex-1 min-h-0 flex flex-col">
        <TeamChart
          fill
          before={
            <>
              {setup.ready ? null : (
                <div className="px-4 pt-3">{setupBanner}</div>
              )}
              {lead ? null : (
                <div
                  className={`flex flex-row items-center gap-3 px-3 py-2 text-xs ${muted}`}
                >
                  <span>Team lead is off</span>
                  <Button3 title="Turn on" size="sm" onClick={turnOnLead} />
                </div>
              )}
            </>
          }
          lead={lead}
          members={members}
          selectedId={diagramSelected}
          // The bot's page beside the diagram takes the panel's place.
          showPanel={!detailOpen}
          lines={lines}
          statusOf={(id) => (team ? team.statusOf(id) : "Idle")}
          approvalsFor={(id) => (team ? team.approvalsFor(id) : [])}
          setupFor={(id) => setupIds.has(String(id))}
          onSelect={selectOnDiagram}
          onOpen={openBot}
          // Off while a bot's Settings is open: saving from the diagram
          // would overwrite that form's unsaved edits.
          canWire={!(detailOpen && tab === "settings")}
          choicesFor={(id) => eventChoices(findBot(id), toolSources)}
          onSaveTrigger={saveTrigger}
          onRemoveTrigger={removeTriggerFrom}
          widgets={widgets}
          // Any bot's name (a source on another dashboard too).
          nameOf={(id) => {
            const n = nameOf(id);
            return n === id ? null : n;
          }}
          onConnectWidget={connectWidget}
          onShowHere={showHere}
          onAskWidget={askAboutWidget}
          onRemoveWidgetLine={removeWidgetLine}
          findWidgetTarget={targetFor}
          liveFor={(id) =>
            liveChecks(goals, id, {
              // Each line names its job's number (DASH-170).
              jobOf: teamJobs.ofGoal,
              // Pause all holds a started job's next try (a bot paused on
              // its own finishes it).
              paused: !!(
                team &&
                team.allPaused &&
                team.statusOf(id) !== "Running"
              ),
            })
          }
          onOpenChecks={(id) => setChecksFor(id)}
          onOpenJob={(goalId, workspaceId, jobId) =>
            window.dispatchEvent(
              new CustomEvent("dash:open-job", {
                // The job itself when it's known (DASH-170).
                detail: { workspaceId, goalId, ...(jobId ? { jobId } : {}) },
              }),
            )
          }
        />
      </div>
      {teamNoteView ? (
        <div className={`px-4 py-3 border-t ${hairline}`}>{teamNoteView}</div>
      ) : null}
    </section>
  );
  const diagramMode = mode === "diagram";
  // The diagram with the summary / bot detail beside it (wide windows only;
  // narrow windows keep the bot picker).
  const sideBySide = diagramMode && !isNarrow;
  // Its width is the user's once the view has been measured and has room
  // for both minimums.
  const resizable = sideBySide && panelRoom >= PANEL_MIN + DIAGRAM_MIN;

  const picker = (
    <div className="flex flex-row items-end gap-2">
      <div className="flex-1">
        <SelectInput
          label="Bot"
          value={selectedId || ""}
          onChange={(v) => (v === NEW_BOT ? addBot() : select(v))}
          options={[
            ...all.map((b) => ({ value: b.id, label: b.name })),
            { value: NEW_BOT, label: "+ Add bot" },
          ]}
        />
      </div>
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={`flex flex-1 min-h-0 gap-4 p-4 ${strong} ${isNarrow ? "flex-col" : "flex-row"}`}
    >
      {isNarrow ? (
        <div className="flex flex-col gap-2">
          {setupBanner}
          {picker}
          <div className="flex flex-row items-center gap-2">
            {teamSetupButton}
            {teamMenu}
          </div>
          {teamNoteView}
        </div>
      ) : diagramMode ? (
        teamDiagram
      ) : (
        teamList
      )}

      {/* Diagram: the selected bot's connections panel is in the diagram;
          its page opens here, beside it. */}
      {/* An existing bot opens in its window (BotPageModal, DASH-287);
          beside the list its summary stays, and a new bot's form shows. */}
      {selectedId === NEW_BOT ||
      (selectedId && !selected && (detailOpen || !sideBySide)) ||
      (!sideBySide && selected) ? (
        <>
          {resizable ? (
            // Sits in the gap: the negative margins keep the gap 16px.
            <div className="flex flex-row" style={{ margin: "0 -12px" }}>
              <ResizeHandle {...panelHandle} ariaLabel="Resize bot panel" />
            </div>
          ) : null}
          <section
            aria-label="Selected bot"
            className={`${
              resizable
                ? "flex-shrink-0"
                : sideBySide
                  ? "w-1/2 flex-shrink-0"
                  : "flex-1"
            } min-w-0 min-h-0 flex flex-col rounded-xl border ${hairline}`}
            style={resizable ? { width: panelWidth } : undefined}
          >
            {selected ? (
              <BotFlowSummary
                bot={selected}
                team={all}
                nameOf={nameOf}
                status={team ? team.statusOf(selected.id) : "Idle"}
                onOpen={(t) => openBot(selected.id, t)}
                runControls={<BotRunControls bot={selected} />}
                onOpenChecks={() => setChecksFor(selected.id)}
              />
            ) : selectedId && selectedId !== NEW_BOT ? (
              // Just created: shown once the team has it (not the empty form).
              <p
                className={`p-5 text-sm ${muted}`}
                data-testid="bots-view-loading"
              >
                Loading…
              </p>
            ) : (
              // A new bot: the form, to save it first.
              <>
                <div className="flex flex-row items-start justify-between gap-4 px-5 pt-4">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold truncate">
                      {newFrom && !newFrom.draftId
                        ? "New bot — a copy"
                        : "New bot"}
                    </h2>
                    <div className={`text-sm ${muted}`}>
                      {`Joins the ${workspace ? workspace.name : "dashboard"} team`}
                    </div>
                  </div>
                  {sideBySide ? (
                    <ButtonIcon
                      icon="xmark"
                      size="sm"
                      ariaLabel="Close"
                      onClick={closeDetail}
                    />
                  ) : null}
                </div>
                <div
                  role="tablist"
                  className={`flex flex-row gap-6 px-5 mt-3 border-b ${hairline}`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected="true"
                    className="py-2.5 text-sm font-medium -mb-px border-b-2 border-indigo-400"
                  >
                    New bot
                  </button>
                </div>
                <div className="flex-1 min-h-0 flex flex-col">
                  <BotDetail
                    key={`${selectedId || NEW_BOT}-${formKey}`}
                    bot={null}
                    isCreating
                    initial={newFrom ? newFrom.initial : null}
                    header={
                      newFrom && newFrom.note ? (
                        <div className="px-5 pt-3" data-testid="bot-copy-note">
                          <AlertBanner
                            variant="info"
                            size="compact"
                            message={newFrom.note}
                          />
                        </div>
                      ) : null
                    }
                    defaultWorkspaceId={workspace ? workspace.id : null}
                    providers={providers}
                    workspaces={workspaces}
                    getWidgetConfig={getWidgetConfig}
                    bots={allBots}
                    onSave={saveBot}
                    canShowOnDashboard={!!workspace}
                    // Leaving a new bot's form loses nothing — it's kept
                    // in Recent (TST-003) — so it never asks to discard.
                    onLeave={(definition) =>
                      keepBotForm({
                        definition,
                        workspaceId: workspace
                          ? workspace.id
                          : definition.workspaceId,
                        draftId: newFrom ? newFrom.draftId : null,
                      })
                    }
                  />
                </div>
              </>
            )}
          </section>
        </>
      ) : null}

      <BotPageModal
        request={botRequest}
        onClose={closeBotWindow}
        workspaces={workspaces}
        onOpenSettings={onOpenSettings}
        pageProps={{
          onChanged: afterChange,
          onDirtyChange: setDirty,
          onTabChange: setTab,
          onDeleted: afterChange,
          onOpenBot: (id, t) => openBot(id, t),
          // This team's actions under ⋯ (the window has Delete bot…).
          actions: (
            <Button3
              title="⋯"
              size="sm"
              ariaLabel="More actions"
              onClick={() => setMenuOpen((v) => !v)}
            />
          ),
          below: menuOpen ? (
            <div className="flex flex-row flex-wrap gap-2">
              {isLead ? (
                <Button3
                  title="Turn off lead"
                  size="sm"
                  onClick={turnOffLead}
                />
              ) : (
                <>
                  <Button3
                    title="Show on dashboard"
                    size="sm"
                    onClick={() => showOnDashboard("results", selected)}
                  />
                  <Button3
                    title="Publish bot…"
                    size="sm"
                    onClick={() => openPublish("bot")}
                  />
                  <Button3
                    title="Remove from team"
                    size="sm"
                    onClick={removeFromTeam}
                  />
                </>
              )}
            </div>
          ) : null,
        }}
      />
      {/* Dialogs mount only while open, so they stack above the bot's
          window (a dialog's layer is placed when it mounts). */}
      {pendingNav ? (
        <ConfirmationModal
          isOpen={!!pendingNav}
          setIsOpen={(open) => !open && setPendingNav(null)}
          title="Discard unsaved changes?"
          message="Your changes to this bot's settings haven't been saved."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          variant="danger"
          onConfirm={() => {
            const nav = pendingNav;
            setPendingNav(null);
            setDirty(false);
            if (nav) nav();
          }}
          onCancel={() => setPendingNav(null)}
        />
      ) : null}
      <ConfirmationModal
        isOpen={confirmDelete}
        setIsOpen={setConfirmDelete}
        title={`Delete ${selected ? selected.name : "bot"}?`}
        message="This removes the bot, its run history and its remembered approvals."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={deleteBot}
        onCancel={() => setConfirmDelete(false)}
      />
      {checksBot ? (
        <BotChecksModal
          key={checksBot.id}
          bot={checksBot}
          members={members}
          widgets={widgets}
          wEdges={widgetEdges(widgets, members)}
          onSave={saveChecks}
          onClose={() => setChecksFor(null)}
        />
      ) : null}
      <TeamBudgetDialog
        open={teamBudgetOpen}
        workspace={workspace}
        onClose={() => setTeamBudgetOpen(false)}
      />
      {publishPreview ? (
        <PublishBotDialog
          open
          preview={publishPreview}
          publishing={publishing}
          result={publishResult}
          error={publishError}
          onPublish={doPublish}
          onClose={closePublish}
        />
      ) : null}
      {/* Last, so the sign-in prompt stacks above the publish dialog. */}
      {authGate}
    </div>
  );
};
