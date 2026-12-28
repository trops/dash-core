import React, { useRef, useEffect, useState, useMemo } from "react";
import { registrySeed } from "./workspaceStart";
import { EMPTY, botsApi } from "./leadHelpers";
import { findContact } from "./workspaceContacts";
import { isAsking } from "../Create/AskStep";
import { usePlanBuild } from "./usePlanBuild";
import {
  buildKind,
  buildOptions,
  isBuilding,
  waitingFor,
  buildStatus,
} from "./workspaceBuild";
import { planTarget } from "../../utils/teamPlan";
import { dirtyDashboardId } from "./dirtyDashboard";
import {
  cellBuildPlan,
  widgetBuildPlan,
  stillAnswering,
} from "./workspacePlan";
import { normalizeType } from "../Create/planChecklist";
import { listenersFor } from "./WidgetWizard/widgetSpec";

import { isOnTeam } from "../Bots/teamUtils";
/**
 * The Lead conversation's threads and its build (split from LeadWorkspace,
 * DASH-291): opening, deleting and starting conversations, asking, building
 * the plan, placing what was made in its cell or swapping a widget in place,
 * the preview's fixes, and the build's actions.
 *
 * @param {object} ctx  useLeadWorkspace's props and what the hooks before it made
 */
export function useLeadBuild(ctx) {
  const {
    alive,
    all,
    askBusy,
    askCtl,
    carryOverCreatePlan,
    carrying,
    changeCurrentTheme,
    contact,
    convCell,
    convWidget,
    dashboards,
    draft,
    groups,
    key,
    leaveWay,
    loading,
    making,
    makingReq,
    makingShown,
    messages,
    moveOn,
    onClose,
    onOpenDashboard,
    onOpenPage,
    onOpenThemeEditor,
    onPublishTheme,
    onStartWithoutAi,
    open,
    planActionsRef,
    selectedId,
    setAskBusy,
    setDraft,
    setKey,
    setMakingOn,
    setMakingReq,
    setMessages,
    setNavOpen,
    setOpen,
    setPlanChange,
    setSelectedId,
    setSideOpen,
    startSeeded,
    themeKey,
    wp,
  } = ctx;
  const pickRegistryDashboard = (dashboard, config) =>
    startSeeded(registrySeed(dashboard, config)).then((ok) =>
      ok
        ? null
        : {
            error: `${dashboard.name} didn't come over. Pick it again, or click Ask AI instead.`,
          },
    );
  // A Recents row: open that conversation.
  const openThread = (t) => {
    setNavOpen(false);
    if (open && t.id === selectedId) return;
    // A Create plan being carried on: one at a time.
    if (carrying.current) return;
    // From all of them: it goes on with its own lead.
    if (t.owner && t.owner !== key) setKey(t.owner);
    setSelectedId(t.id);
    setMessages(EMPTY);
    setAskBusy(false);
    setSideOpen(null);
    setMakingOn(false);
    moveOn();
    // A plan from the Create window: carried on as a conversation
    // (release 6c).
    if (t.fromCreate) {
      // The start shows while it's carried (and says so if it can't be).
      setOpen(null);
      carryOverCreatePlan(
        t.id,
        (t.owner && findContact(groups, t.owner)) || contact,
      );
      return;
    }
    setOpen({ key: t.id, recentId: t.id });
  };
  // Still answering or building: can't be deleted until it stops.
  const threadBusy = (t) =>
    t.built === "building" ||
    isAsking(t.id) ||
    (open && t.id === selectedId && askBusy);
  // Delete from Recents, for good (conversation cleanup, frame 3.3); the
  // open one closes first. `deleteGoals`: the goals they started go too.
  const deleteThreads = async (ids, opts = {}) => {
    const b = botsApi();
    const failed = [];
    if (!b || !b.removeCreateRecent) {
      return {
        failed: ids.map((id) => ({ id, error: "Dash couldn't delete it." })),
      };
    }
    if (open && ids.includes(selectedId)) startNew();
    for (const id of ids) {
      try {
        const res = await b.removeCreateRecent(id, {
          deleteGoals: !!(opts && opts.deleteGoals),
        });
        if (res && res.error) failed.push({ id, error: res.error });
      } catch (err) {
        failed.push({
          id,
          error: (err && err.message) || "Dash couldn't delete it.",
        });
      }
    }
    return { failed };
  };
  const startNew = () => {
    moveOn();
    setNavOpen(false);
    setOpen(null);
    setSelectedId(null);
    setMessages(EMPTY);
    setAskBusy(false);
    setSideOpen(null);
    setMakingOn(false);
  };
  // `pictures`: sent with it (LW-PIC).
  const ask = (text, pictures = null) => {
    const q = String(text || draft).trim();
    if ((!q && !(pictures && pictures.length)) || !contact) return;
    moveOn();
    setDraft("");
    setSideOpen(null);
    setOpen({
      key: `new:${Date.now()}`,
      question: q,
      ...(pictures && pictures.length ? { pictures } : {}),
      // A widget that's gone isn't what this question is about.
      making: makingShown && !making.gone,
    });
  };

  // From the Bots diagram (TD-009): what the user said the widget should
  // show from a bot is asked straight away, once.
  const wireAsked = useRef(false);
  useEffect(() => {
    const w = making && making.widget && making.widget.wire;
    if (!w || !w.ask || wireAsked.current || loading || !contact) return;
    wireAsked.current = true;
    ask(w.ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [making, loading, contact]);

  // The plan's build, live (release 3b) — from how it last ended until the
  // main process says more.
  const pb = usePlanBuild(
    wp.build ? wp.build.buildId : null,
    wp.build ? wp.build.last || null : null,
  );
  const [walking, setWalking] = useState(false);
  // Between Yes, build it and the build being there: it can't be pressed
  // twice.
  const [starting, setStarting] = useState(false);
  const [buildError, setBuildError] = useState(null);
  const conversationId = open ? open.recentId || selectedId : null;
  const removed = !!(pb.state && pb.state.status === "removed");

  // Builds the plan here, in the conversation, after its last message. A
  // changed plan reuses what an earlier build made (resumeFrom); Carry on
  // building continues this plan's build.
  const startBuild = async ({ checks = null, carryOn = false } = {}) => {
    setBuildError(null);
    const b = botsApi();
    if (!wp.plan || !b || !b.startPlanBuild) {
      setBuildError("Building from a plan isn't available in this version.");
      return;
    }
    const kind = carryOn && wp.build ? wp.build.kind : buildKind(wp.plan);
    // Two saves at once would overwrite each other (as Create, 5e-2b) — a
    // cell build saves nothing: the editor places it (release 6c).
    const target = planTarget(wp.plan);
    if (kind !== "cell" && target && dirtyDashboardId() === target.id) {
      setBuildError(
        `Save or cancel your edits to ${target.name} first, then say yes again.`,
      );
      return;
    }
    const earlier = carryOn
      ? wp.build
      : wp.lastBuild && wp.lastBuild.stepId !== (wp.step && wp.step.id)
        ? wp.lastBuild
        : null;
    // Where it started: if the user moves on meanwhile, it isn't added there.
    const from = { key: wp.key, stepId: wp.step ? wp.step.id : null };
    const at = carryOn && wp.build ? wp.build.at : messages.length - 1;
    const start = (resumeFrom) =>
      b.startPlanBuild(
        kind === "cell"
          ? cellBuildPlan(wp.plan)
          : kind === "settings" || kind === "edit"
            ? widgetBuildPlan(wp.plan)
            : wp.plan,
        {
          ...buildOptions(kind, wp.plan),
          ...(resumeFrom ? { resumeFrom } : {}),
          ...(conversationId ? { recentId: conversationId } : {}),
        },
      );
    setStarting(true);
    try {
      let res = await start(earlier ? earlier.buildId : null);
      // An earlier plan's build that can't be reused (removed, or another
      // dashboard): this one starts fresh.
      if (res && res.error && earlier && !carryOn) res = await start(null);
      if (!res || res.error) {
        setBuildError((res && res.error) || "The build couldn't start.");
        return;
      }
      wp.addBuild({
        buildId: res.buildId,
        kind,
        at,
        ...from,
        ...(carryOn && wp.build
          ? { replaces: wp.build.buildId, leftOff: wp.build.leftOff }
          : {}),
        ...(checks ? { checks } : {}),
      });
    } catch (err) {
      setBuildError((err && err.message) || "The build couldn't start.");
    } finally {
      setStarting(false);
    }
  };
  // Yes, build it: what's left to review first, then the build. Once —
  // again only after what was built was removed.
  const reviewHeld = useRef(false);
  const buildIt = () => {
    if (!wp.plan || walking || starting || (wp.build && !removed)) return;
    // The wizard: not before Review & build, nor until every part is set.
    if (reviewHeld.current) return;
    setBuildError(null);
    setWalking(true);
  };
  const building = isBuilding(pb.state);
  // How it ended, kept with the build (an earlier one shows after a restart).
  const ended = pb.state && !building ? pb.state : null;
  useEffect(() => {
    if (ended && wp.build) wp.keepLast(wp.build.buildId, ended);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended && ended.status, ended && ended.finishedAt]);
  // A provider the build waits for got connected (here, or anywhere): the
  // steps that need it carry on. Once per change in what's connected — if
  // the build still waits after that, it waits for the user.
  const resumed = useRef(null);
  const waitingTypes = pb.state
    ? waitingFor(pb.state)
        .map(normalizeType)
        // A provider type, not a description of what's missing.
        .filter((t) => t && /^[a-z0-9][a-z0-9._-]*$/.test(t))
    : [];
  const ready =
    !!pb.state &&
    !building &&
    waitingTypes.length > 0 &&
    waitingTypes.every((t) => wp.have.has(t));
  const resumeKey = ready
    ? `${wp.build.buildId}:${[...wp.have].sort().join(",")}`
    : null;
  useEffect(() => {
    // A restored build has nothing running to resume: Carry on building.
    if (!resumeKey || resumed.current === resumeKey || pb.restored) return;
    resumed.current = resumeKey;
    pb.resume();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeKey]);
  // A cell build that's done (release 6c): the editor puts it in the cell
  // — an unsaved change, as Create did. Once, when it finishes here; the
  // editor says whether it went in, or why not (LayoutBuilder: "preview",
  // "gone", "taken", "unknown-widget", "failed"; no answer: "no-answer"),
  // and Put it in the cell tries again — only ever into an empty cell.
  // buildId → "placing" | true | a reason.
  const [placements, setPlacements] = useState({});
  const madeForCell = (pb.state && pb.state.made && pb.state.made[0]) || null;
  const canPlace = !!(
    wp.build &&
    convCell &&
    madeForCell &&
    madeForCell.component
  );
  const placeInCell = () => {
    if (!canPlace) return;
    const build = wp.build;
    const at = convCell;
    const made = madeForCell;
    const id = build.buildId;
    // Put in again while it's still there: the cell is taken by it.
    const was = placements[id];
    const set = (v) =>
      alive.current && setPlacements((cur) => ({ ...cur, [id]: v }));
    set("placing");
    let answered = false;
    let timer = null;
    const answer = (result) => {
      if (answered) return;
      answered = true;
      if (timer) clearTimeout(timer);
      set(
        result === true || (was === true && result === "taken")
          ? true
          : String(result || "failed"),
      );
    };
    // No editor answers (that dashboard, or its page, isn't open).
    timer = setTimeout(() => answer("no-answer"), 8000);
    const inputs = made.inputs || {};
    window.dispatchEvent(
      new CustomEvent("dash:place-widget-in-cell", {
        detail: {
          widgetComponentName: made.component,
          cellNumber: at.cellNumber,
          gridItemId: at.gridItemId,
          workspaceId: at.workspaceId,
          pageId: at.pageId ?? null,
          scope: at.scope || "main",
          userPrefs: inputs.settings || null,
          selectedProviders: inputs.providers || null,
          // What it shows from the dashboard's bots (Talks to).
          listeners: wp.wizard ? listenersFor(wp.wizard.piece) : null,
          onPlaced: answer,
        },
      }),
    );
  };
  // Seen running here: only then is it placed by itself when it's done (a
  // reopened, finished one asks first).
  const sawRunning = useRef(null);
  const cellBuildId =
    wp.build && wp.build.kind === "cell" ? wp.build.buildId : null;
  // Done as the chat says it: finished (anything failed left off), or
  // waiting only for a provider.
  const cellStatus =
    cellBuildId && pb.state
      ? buildStatus(pb.state, (wp.build && wp.build.leftOff) || [])
      : null;
  const cellDone =
    cellStatus === "done" || cellStatus === "waiting-for-providers";
  useEffect(() => {
    if (!cellBuildId || !cellStatus) return;
    if (!cellDone) {
      sawRunning.current = cellBuildId;
      return;
    }
    if (
      sawRunning.current === cellBuildId &&
      placements[cellBuildId] === undefined
    )
      placeInCell();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellBuildId, cellStatus]);
  // Put in the cell here: the widget is done — the window closes onto the
  // dashboard, where it shows (a moment first, so the line is seen).
  const placedHere = cellBuildId && placements[cellBuildId] === true;
  useEffect(() => {
    if (!placedHere) return undefined;
    const t = setTimeout(() => {
      if (alive.current) onClose();
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedHere]);
  // A change to one widget that's done (release 6c), once, when it
  // finishes here: in place, it reloads everywhere it runs; a new widget
  // goes in your widgets and, made from one on a dashboard, the editor puts
  // it in that one's place — an unsaved change, told back as a cell build's
  // is (`placements`).
  const changeBuildId =
    wp.build && wp.build.kind === "edit" ? wp.build.buildId : null;
  const changeStatus =
    changeBuildId && pb.state
      ? buildStatus(pb.state, (wp.build && wp.build.leftOff) || [])
      : null;
  const changeDone =
    changeStatus === "done" || changeStatus === "waiting-for-providers";
  const canSwap = !!(
    convWidget &&
    convWidget.onDashboard &&
    convWidget.mode === "new" &&
    madeForCell &&
    madeForCell.component
  );
  const swapInPlace = () => {
    if (!canSwap || !wp.build) return;
    const id = wp.build.buildId;
    const w = convWidget;
    const set = (v) =>
      alive.current && setPlacements((cur) => ({ ...cur, [id]: v }));
    set("placing");
    let answered = false;
    let timer = null;
    const answer = (result) => {
      if (answered) return;
      answered = true;
      if (timer) clearTimeout(timer);
      set(result === true ? true : String(result || "failed"));
      // The copy is in the widget's place: now its listener (TD-009),
      // once the editor has the swap — on every try that places it.
      if (result === true && w.wire && w.onDashboard && w.itemId != null) {
        setTimeout(wireWidget(w), 50);
      }
    };
    timer = setTimeout(() => answer("no-answer"), 8000);
    window.dispatchEvent(
      new CustomEvent("dash:swap-widget-in-cell", {
        detail: {
          widgetComponentName: madeForCell.component,
          widgetId: w.itemId,
          workspaceId: w.workspaceId,
          pageId: w.pageId ?? null,
          scope: w.scope || "main",
          onPlaced: answer,
        },
      }),
    );
  };
  const sawChanging = useRef(null);
  // A change from the Bots diagram (TD-009) made as a copy: the editor
  // connects the bot to it once it's in the widget's place (changed in
  // place, the main process wires it when it installs).
  const wireWidget = (w) => () =>
    window.dispatchEvent(
      new CustomEvent("dash:wire-bot-to-widget", {
        detail: { ...w.wire, workspaceId: w.workspaceId, itemId: w.itemId },
      }),
    );
  useEffect(() => {
    if (!changeBuildId || !changeStatus) return;
    if (!changeDone) {
      sawChanging.current = changeBuildId;
      return;
    }
    if (sawChanging.current !== changeBuildId) return;
    sawChanging.current = null;
    const w = convWidget;
    if (w && w.mode === "update") {
      window.dispatchEvent(
        new CustomEvent("dash:widget-changed", {
          detail: { package: w.package, component: w.component },
        }),
      );
    }
    window.dispatchEvent(new Event("dash:widgets-updated"));
    if (canSwap && placements[changeBuildId] === undefined) swapInPlace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changeBuildId, changeStatus]);
  // The built widget waiting on a look: what's typed (or marked) is a fix
  // to it — the Builder changes its own code, never a new plan.
  const previewWaiting =
    wp.build && !removed && pb.state && pb.state.status === "waiting-for-you"
      ? (pb.state.steps || []).find(
          (s) => s.kind === "preview" && s.status === "needs-you",
        ) || null
      : null;
  // Built here (the Builder's draft), or a widget the user already has.
  const previewBuilt =
    !!previewWaiting &&
    ((pb.state && pb.state.steps) || []).some((s) => s.kind === "build");
  const sendFix = async (stepId, note, marks = null) => {
    const res = await pb.revise(stepId, note, marks);
    const say = askCtl.current && askCtl.current.say;
    const went = !!res && !res.error;
    if (say) {
      // Your words in the chat, with what you marked — a fix only if it
      // went to the Builder.
      say({
        who: "you",
        text: note,
        ...(went ? { fix: true } : { local: true }),
        ...(went && res.marked
          ? { marks: { count: res.marked, thumb: res.thumb || null } }
          : {}),
      });
      if (res && res.error) {
        say({
          who: "note",
          text: `Couldn't send that to the Builder: ${res.error}`,
        });
      }
    }
    setPlanChange(false);
    return res;
  };
  // The lead is still answering: the plan isn't changed meanwhile.
  const answering = stillAnswering(messages) || askBusy;
  const buildActions = {
    placeInCell,
    swapInPlace,
    fix: pb.fix,
    retry: pb.retry,
    approve: pb.approve,
    leaveOff: wp.leaveOff,
    carryOn: () => !starting && startBuild({ carryOn: true }),
    buildAgain: buildIt,
    openDashboard: onOpenDashboard,
    openThemeEditor: onOpenThemeEditor,
    publishTheme: onPublishTheme,
    // The app's theme switches only when the user clicks (leftovers).
    useThemeForApp: changeCurrentTheme
      ? (key) => changeCurrentTheme(key)
      : null,
    appThemeKey: themeKey || null,
    open: setSideOpen,
    // A bot's test, run in the chat (DASH-21 frame 8): the build, and a
    // change to the bot, for the Planner.
    pb,
    changeBot: answering ? null : (t) => planActionsRef.current.onAnswer(t),
    // What's connected, and a provider just connected (DASH-21 frame 6).
    have: wp.have,
    onConnected: () => {
      if (wp.refreshProviders)
        Promise.resolve(wp.refreshProviders()).catch(() => {});
    },
    changePlan: () => {
      setPlanChange(true);
      if (askCtl.current && askCtl.current.focusReply) {
        askCtl.current.focusReply();
      }
    },
  };

  // Or start from shows in a new Dash Lead conversation, in the middle.
  // Making a bot or a dashboard has its own ways instead.
  const startsHere =
    !open && !!contact && contact.kind === "dashlead" && !makingShown;
  // Making a bot or a dashboard: its ways first (one place to start → make
  // it in Create).
  const startMaking = (kind, next = null) => {
    setMakingReq({ kind });
    setMakingOn(true);
    leaveWay(next);
  };
  // Start from (frame 13): the registry's dashboards and copying one open
  // on their own, as making a dashboard does; editing a widget is on its
  // page.
  const startFrom = (kind) => {
    if (kind === "registry" || kind === "copy") {
      startMaking("dashboard", kind);
      return;
    }
    if (kind === "blank" || kind === "import") {
      if (onStartWithoutAi)
        onStartWithoutAi(
          kind === "blank" ? "blank-dashboard" : "import-dashboard",
        );
      else onClose();
      return;
    }
    if (onOpenPage) onOpenPage("widgets");
    else onClose();
  };

  // ── Making a bot: where it goes, and each way ──
  const botTarget = makingReq && makingReq.target ? makingReq.target : null;
  const targetId =
    botTarget && !botTarget.none && botTarget.id != null
      ? String(botTarget.id)
      : null;
  const savedDashboards = useMemo(
    () =>
      (dashboards || [])
        .filter((d) => d && d.id !== undefined && d.id !== null)
        .map((d) => ({
          id: String(d.id),
          name: d.name || "Dashboard",
          bots: (all.bots || []).filter(
            (b) =>
              b &&
              b.role !== "lead" &&
              b.workspaceId != null &&
              isOnTeam(b, d.id),
          ).length,
        })),
    [dashboards, all.bots],
  );
  const dashboardName = (id) => {
    const d = savedDashboards.find((x) => x.id === String(id));
    return d ? d.name : "";
  };
  // The bot form, for a blank bot or a copy: on its dashboard's Bots view,
  // or in a window for no dashboard (DashboardStage hears dash:new-bot).
  return {
    answering,
    ask,
    botTarget,
    buildActions,
    buildError,
    buildIt,
    building,
    canPlace,
    canSwap,
    cellBuildId,
    cellDone,
    cellStatus,
    changeBuildId,
    changeDone,
    changeStatus,
    conversationId,
    dashboardName,
    deleteThreads,
    ended,
    madeForCell,
    openThread,
    pb,
    pickRegistryDashboard,
    placeInCell,
    placedHere,
    placements,
    previewBuilt,
    previewWaiting,
    ready,
    removed,
    resumeKey,
    resumed,
    reviewHeld,
    savedDashboards,
    sawChanging,
    sawRunning,
    sendFix,
    setBuildError,
    setPlacements,
    setStarting,
    setWalking,
    startBuild,
    startFrom,
    startMaking,
    startNew,
    starting,
    startsHere,
    swapInPlace,
    targetId,
    threadBusy,
    waitingTypes,
    walking,
    wireAsked,
    wireWidget,
  };
}

export default useLeadBuild;
