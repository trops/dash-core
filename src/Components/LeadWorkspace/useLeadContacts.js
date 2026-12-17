import React, { useContext, useRef, useState, useMemo, useEffect } from "react";
import {
  ThemeContext,
  getStylesForItem,
  themeObjects,
  useStatusTokens,
  useResizableWidth,
} from "@trops/dash-react";
import { useRegistryUsername } from "../../hooks/useRegistryUsername";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import {
  useWindowWidth,
  NARROW_AT,
  useRecentEntries,
  EMPTY,
  SIDE_MIN,
  SIDE_MAX,
  botsApi,
} from "./leadHelpers";
import { useAllBots } from "../AppPages/useAllBots";
import { useTeamLeads } from "../AiAssistant/components/RecipientPicker";
import {
  contactGroups,
  findContact,
  allContactThreads,
  ownerOf,
  contactThreads,
} from "./workspaceContacts";
import { useWidgetTarget } from "./useWidgetTarget";
import { useDashboard } from "./useDashboard";
import { useTeamSetup } from "../Bots/useTeamSetup";
import { makingStart, cellStart, widgetStart, waysFor } from "./workspaceStart";
import { useWorkspacePlan } from "./useWorkspacePlan";
import { questionThreads } from "../Create/recentRows";
import { useRegistryAuthGate } from "../../hooks/useRegistryAuthGate";
import { seedConversation } from "./workspacePlan";
import { buildKind } from "./workspaceBuild";

import { isOnTeam } from "../Bots/teamUtils";
/**
 * Who the Lead conversation is with and what it's about (split from
 * LeadWorkspace, DASH-291): the leads and bots, the lead picked, a door's
 * cell or widget, what's being made and its ways, the columns' state, the
 * plan (useWorkspacePlan), Recents' threads, and moving between them.
 *
 * @param {object} ctx  useLeadWorkspace's props
 */
export function useLeadContacts(ctx) {
  const { expanded, layout, onClose, request, onExpand = null } = ctx;
  // rawThemes: whose a changed theme is (theme change round).
  // changeCurrentTheme: Use the remix for the app (theme change leftovers).
  const { currentTheme, rawThemes, changeCurrentTheme, themeKey } =
    useContext(ThemeContext) || {};
  // An example's colour: the accent role (as the side's links).
  const link = `${(currentTheme && currentTheme["text-primary-medium"]) || ""} dr-role-accent`;
  const username = useRegistryUsername();
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  const { muted, strong, hairline, selectedBg, fieldBg } = useConfigTokens();
  // The lead card and the lead you are on: one step up from the panel, in
  // the theme's own colour (the neutral surface showed plain gray on a
  // coloured panel).
  const raised = `${(currentTheme && currentTheme["bg-primary-dark"]) || selectedBg} ${(currentTheme && currentTheme["border-primary-medium"]) || hairline}`;
  const statusTokens = useStatusTokens();
  const composer = useRef(null);
  // The conversation's handle (AskStep's askPlanner): the plan's card sends
  // answers straight to the Planner.
  const askCtl = useRef(null);
  // A smaller window (frames 35, 36): the columns fold away.
  // In the Planner rail the columns fold away unless it's opened to its
  // full view (DASH-291); in the window, below NARROW_AT.
  const windowNarrow = useWindowWidth() < NARROW_AT;
  // The Create window (release 8) is one size: never folded.
  const narrow =
    layout === "rail"
      ? !expanded || windowNarrow
      : layout === "create"
        ? false
        : windowNarrow;
  const [navOpen, setNavOpen] = useState(false);
  const [outsOpen, setOutsOpen] = useState(false);
  // What the right column holds, for its button: { count, needsYou }.
  const [sideSummary, setSideSummary] = useState({
    count: 0,
    needsYou: false,
  });
  const all = useAllBots();
  const { leads, loaded: leadsLoaded } = useTeamLeads(true);
  const { entries, now } = useRecentEntries();

  const groups = useMemo(
    () => contactGroups({ dashTeam: all.dashTeam, leads, bots: all.bots }),
    [all.dashTeam, leads, all.bots],
  );
  const [key, setKey] = useState((request && request.key) || "role:dashlead");
  // Recents shows every lead's conversations (the left nav's
  // Conversations); a new one goes to the lead in `key`.
  const [allMode, setAllMode] = useState(!!(request && request.all));
  // An empty cell's Build with AI (release 6c, frame 38):
  // { workspaceId, gridItemId, cellNumber, pageId, scope, span? } — talked
  // over with that dashboard's lead (the Dash Lead when it has none), once
  // the leads are in.
  const cellReq =
    request &&
    request.cell &&
    request.cell.gridItemId != null &&
    request.cell.cellNumber
      ? request.cell
      : null;
  // A widget's Change with AI (release 6c, frame 40): the door's
  // { component, sourcePackage, itemId, workspaceId, pageId, scope, … } —
  // with its dashboard's lead; from the Widgets page (no dashboard), the
  // Dash Lead.
  const widgetReq =
    request && request.widget && request.widget.component
      ? request.widget
      : null;
  const found = useWidgetTarget(widgetReq);
  // The dashboard the door is on, and its lead.
  const doorDashboardId = cellReq
    ? cellReq.workspaceId
    : widgetReq && widgetReq.itemId != null
      ? widgetReq.workspaceId
      : null;
  const cellLead =
    doorDashboardId != null
      ? (leads || []).find(
          (l) => l && String(l.dashboardId) === String(doorDashboardId),
        ) || null
      : null;
  const [cellKeyed, setCellKeyed] = useState(
    !(cellReq || widgetReq) || !!(request && request.key),
  );
  if (!cellKeyed && leadsLoaded) {
    setCellKeyed(true);
    setKey(cellLead ? `lead:${cellLead.botId}` : "role:dashlead");
  }
  const cellDashboard = useDashboard(
    doorDashboardId != null && !cellLead ? doorDashboardId : null,
  );
  // Until the lists are in, nothing is asked: a question must never go to a
  // stand-in while the lead you picked is still loading — nor before the
  // widget being changed is worked out.
  const loading =
    !!all.loading ||
    !leadsLoaded ||
    !cellKeyed ||
    (!!widgetReq && found.status === "loading");
  const picked = findContact(groups, key);
  const missing = !loading && !picked;
  const contact = loading ? null : picked;
  // A team lead's conversation: its team's setup (DASH-119). A task given
  // to a team that isn't set up says why it can't start, and where.
  const leadTeamWs = (() => {
    if (!contact || contact.kind !== "lead") return null;
    const b = (all.bots || []).find((x) => x && x.id === contact.botId);
    return b ? b.workspaceId : null;
  })();
  const leadTeamBots = useMemo(
    () =>
      leadTeamWs === null || leadTeamWs === undefined
        ? EMPTY
        : (all.bots || []).filter((b) => b && isOnTeam(b, leadTeamWs)),
    [all.bots, leadTeamWs],
  );
  const leadTeamSetup = useTeamSetup(leadTeamWs, leadTeamBots);
  // What a new conversation opened by a door is about — a page's New
  // (release 6c, frame 41: the Dash Lead, "Making:") or an empty cell
  // (frame 38: "For:") — until another conversation is opened.
  // Kept on plain values: the leads and bots lists refresh while the team
  // works, and the cell's plan shouldn't change with them.
  const cellDashboardName =
    (cellLead && (cellLead.dashboardLabel || cellLead.dashboardName)) ||
    (cellDashboard && (cellDashboard.label || cellDashboard.name)) ||
    "";
  const contactName = contact ? contact.name : "";
  // What's being made: a page's New, a dashboard's Add bot (with where the
  // bot goes, `target`), or the start's dashboard or bot card.
  const [makingReq, setMakingReq] = useState(
    (request && request.making) || null,
  );
  const making = useMemo(
    () =>
      makingStart(makingReq) ||
      cellStart(cellReq, {
        dashboardName: cellDashboardName,
        leadName: contactName,
      }) ||
      widgetStart(widgetReq, {
        target: found.target,
        mode: found.mode,
        usedOn: found.usedOn,
        dashboardName: cellDashboardName,
        leadName: contactName,
        canInPlace: found.canInPlace,
        canSignIn: found.canSignIn,
      }) ||
      (widgetReq && found.status === "missing"
        ? {
            label: "Changing",
            text: widgetReq.component.split(".").pop(),
            title: "That widget isn't installed any more",
            greeting:
              "It may have been removed or renamed. Open the dashboard it's on and choose Change on it again.",
            starters: [],
            note: "",
            gone: true,
          }
        : null),
    [makingReq, cellReq, widgetReq, found, cellDashboardName, contactName],
  );
  const [makingOn, setMakingOn] = useState(
    !!(request && request.making) || !!cellReq || !!widgetReq,
  );
  const makingShown =
    !!making &&
    makingOn &&
    !!contact &&
    (making.cell || making.widget || making.gone
      ? contact.kind !== "bot"
      : contact.kind === "dashlead");
  // Making a bot or a dashboard: its ways, then the one picked — "ai",
  // "where" (a bot's dashboard first), "registry", "copy" or "file" — one
  // at a time (null: the ways).
  const ways =
    makingShown && !making.cell && !making.widget
      ? waysFor(makingReq && makingReq.kind)
      : null;
  // A door that brings words for the box (a lead's hand-off) opens on Ask AI.
  // The Create window opens straight on Ask AI (`request.way`, release 8).
  const [way, setWay] = useState(() =>
    (request && request.way === "ai") ||
    (request && typeof request.draft === "string" && request.draft.trim())
      ? "ai"
      : null,
  );
  // After Where it goes: the way it was picked for, and the pick so far.
  const [whereNext, setWhereNext] = useState(null);
  const [wherePick, setWherePick] = useState(null);
  // A way's search, pick, review (a registry package or a file), outcome.
  const [wayQuery, setWayQuery] = useState("");
  const [wayPicked, setWayPicked] = useState(null);
  const [review, setReview] = useState(null);
  const [installing, setInstalling] = useState(false);
  const [wayError, setWayError] = useState(null);
  const [installed, setInstalled] = useState(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  // What's open in the middle: a thread ({ recentId }), a new question just
  // sent ({ question }), or nothing yet (the start).
  // Opened on a conversation (release 4: Review in conversation).
  const [open, setOpen] = useState(() =>
    request && request.recentId
      ? { key: request.recentId, recentId: request.recentId }
      : null,
  );
  const [selectedId, setSelectedId] = useState(
    (request && request.recentId) || null,
  );
  // A door's words, ready to send (release 6c: a hand-off, the Widget
  // Builder's Ask the Dash team).
  const [draft, setDraft] = useState(
    (request && typeof request.draft === "string" && request.draft) || "",
  );
  const [messages, setMessages] = useState(EMPTY);
  // The conversation is still being answered (AskStep's busy): the lead's
  // words can still be coming after the Planner's plan arrived.
  const [askBusy, setAskBusy] = useState(false);
  // What's open on the right: "plan", a step's id, or the overview (null).
  const [sideOpen, setSideShown] = useState(null);
  // The folded rail has no Outputs drawer (DASH-308): an output opened
  // from the chat opens the rail's full view, where its column shows it.
  const setSideOpen = (what) => {
    setSideShown(what);
    if (what != null && layout === "rail" && !expanded && onExpand) onExpand();
  };
  // Change the plan instead: the next reply goes to the Planner, not to the
  // Builder as a fix.
  const [planChange, setPlanChange] = useState(false);
  const [wide, setWide] = useState(false);
  // Folded drawers close when the window grows.
  useEffect(() => {
    if (!narrow) {
      setNavOpen(false);
      setOutsOpen(false);
    }
  }, [narrow]);
  // Another lead (or none while loading): the old Outputs count goes.
  useEffect(() => {
    setSideSummary({ count: 0, needsYou: false });
  }, [key]);
  // The drawers open under the header, so ☰ and Outputs stay in reach.
  const headerRef = useRef(null);
  const navBtn = useRef(null);
  const outsBtn = useRef(null);
  const navRef = useRef(null);
  const asideRef = useRef(null);
  const [headerH, setHeaderH] = useState(0);
  // Measured after every render: the header's height changes with what it
  // shows.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!narrow || !headerRef.current) return;
    setHeaderH(headerRef.current.offsetHeight || 0);
  });
  const drawerOpen = narrow && (navOpen || outsOpen);
  // Focus goes into an opened drawer, and back to its button when it
  // closes.
  const lastDrawer = useRef(null);
  useEffect(() => {
    const opened = navOpen
      ? navRef.current
      : outsOpen
        ? asideRef.current
        : null;
    if (opened) {
      lastDrawer.current = navOpen ? navBtn.current : outsBtn.current;
      const first = opened.querySelector(
        "button, [href], input, textarea, select",
      );
      if (first) first.focus();
    } else if (lastDrawer.current) {
      const back = lastDrawer.current;
      lastDrawer.current = null;
      if (back && back.isConnected) back.focus();
    }
  }, [navOpen, outsOpen]);
  // Escape closes an open drawer — not the window (the Modal listens on
  // the window, so this runs first and stops it).
  useEffect(() => {
    if (!drawerOpen || typeof window === "undefined") return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      // A row's menu closes itself first; the drawer stays.
      if (
        e.target &&
        typeof e.target.closest === "function" &&
        e.target.closest('[role="menu"]') &&
        !e.target.closest('[data-testid="workspace-switcher-menu"]')
      ) {
        return;
      }
      e.stopImmediatePropagation();
      e.stopPropagation();
      e.preventDefault();
      if (switchOpen) {
        setSwitchOpen(false);
        return;
      }
      setNavOpen(false);
      setOutsOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [drawerOpen, switchOpen]);
  // What a reopened conversation is about (its saved `about`, release 6c).
  const [reopenedAbout, setReopenedAbout] = useState(null);
  // The empty cell this conversation is about (release 6c): the door's, or
  // a reopened one's.
  const convCell =
    makingShown && making.cell && (!open || open.making)
      ? making.cell
      : open && open.recentId && reopenedAbout && reopenedAbout.cell
        ? reopenedAbout.cell
        : null;
  // The widget this conversation changes (release 6c): the door's, or a
  // reopened one's.
  const convWidgetAsIs =
    makingShown && making.widget && (!open || open.making)
      ? making.widget
      : open && open.recentId && reopenedAbout && reopenedAbout.widget
        ? reopenedAbout.widget
        : null;
  // In place or a new widget, when it can go either way: the user's pick
  // on the plan (review fix — Create › Change let them choose too).
  const [modePick, setModePick] = useState(null);
  const convWidget = useMemo(
    () =>
      convWidgetAsIs && modePick && convWidgetAsIs.canInPlace
        ? { ...convWidgetAsIs, mode: modePick }
        : convWidgetAsIs,
    [convWidgetAsIs, modePick],
  );
  // The plan this conversation is about (release 3a) — for its cell, if any.
  const wp = useWorkspacePlan({
    messages,
    recentId: open ? open.recentId || selectedId : null,
    reopened: !!(open && open.recentId),
    convKey: open ? `${key}:${open.key}` : key,
    cell: convCell,
    widget: convWidget,
  });
  const { width: sideWidth, handleProps } = useResizableWidth({
    defaultWidth: 420,
    min: SIDE_MIN,
    max: SIDE_MAX,
    edge: "left",
    storageKey: "dash:leadWorkspace:sideWidth",
  });

  // Each lead's number of conversations, for the lead box.
  const convCounts = useMemo(() => {
    const m = new Map();
    for (const e of allContactThreads(entries, groups)) {
      const o = ownerOf(e);
      m.set(o, (m.get(o) || 0) + 1);
    }
    return m;
  }, [entries, groups]);
  const convTotal = [...convCounts.values()].reduce((a, n) => a + n, 0);
  const countLine = (n) =>
    n ? `${n} conversation${n === 1 ? "" : "s"}` : null;
  const threads = useMemo(() => {
    if (!allMode) {
      return questionThreads(
        contactThreads(entries, contact && contact.key),
        now,
      );
    }
    // Each with its lead (`owner`), to open it with and name on its row.
    const list = allContactThreads(entries, groups);
    const owners = new Map(list.map((e) => [e.id, ownerOf(e)]));
    return questionThreads(list, now).map((t) => ({
      ...t,
      owner: owners.get(t.id) || null,
    }));
  }, [entries, now, contact, allMode, groups]);

  // Edit the code yourself: the Widget Builder on this widget, by hand
  // (dash-electron hears dash:edit-widget-code), with this copy's settings
  // and connections; a new widget saved there takes this one's place.
  const editByHand = () => {
    const w = making && making.widget;
    if (!w || typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("dash:edit-widget-code", {
        detail: {
          widgetComponentName: w.component,
          sourcePackage: w.package,
          widgetId: w.itemId != null ? w.itemId : `${w.package}/${w.component}`,
          workspaceId: w.workspaceId ?? null,
          gridItemId: w.gridItemId ?? null,
          cellNumber: w.cellNumber ?? null,
          userPrefs: (widgetReq && widgetReq.settings) || null,
          selectedProviders: w.providers || null,
        },
      }),
    );
    onClose();
  };
  // Signed out, a widget the user published can't change in place: sign
  // in, then work it out again (review fix — Create › Change offered it).
  const { ensureAuthed, authGate } = useRegistryAuthGate();
  const signInToChange = async () => {
    const ok = await ensureAuthed({
      message: `Sign in to the registry to change ${
        (making && making.widget && making.widget.displayName) || "it"
      } in place.`,
    });
    if (ok && found.refresh) found.refresh();
  };
  // Moving on — another lead, a new or other conversation, a question —
  // leaves what was being started behind: a seed still saving doesn't open
  // over it afterwards.
  const moves = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const moveOn = () => {
    moves.current += 1;
    setSeedError(null);
    setReopenedAbout(null);
    setModePick(null);
    leaveWay(null);
  };
  // To another way (null: the ways), leaving the last one's pick behind.
  function leaveWay(next) {
    setWay(next);
    setWayQuery("");
    setWayPicked(null);
    setReview(null);
    setWayError(null);
    setInstalled(null);
  }
  const switchTo = (next) => {
    setSwitchOpen(false);
    setNavOpen(false);
    if (next === key) return;
    moveOn();
    setKey(next);
    setOpen(null);
    setSelectedId(null);
    setMessages(EMPTY);
    setAskBusy(false);
    setSideOpen(null);
    setMakingOn(false);
  };
  // A seeded plan becomes a new Dash Lead conversation — saved, then opened
  // like any in Recents: Open as a plan (release 3c), from another chat,
  // and a registry dashboard picked in Start from (release 6c). Resolves
  // true once it's open; false when it couldn't be saved (`lostText`, if
  // given, says so at the start) or the user moved on meanwhile.
  const seeded = useRef(false);
  const [seedError, setSeedError] = useState(null);
  const startSeeded = (seed, lostText = null) => {
    setSeedError(null);
    const b = botsApi();
    const at = moves.current;
    const current = () => alive.current && moves.current === at;
    // Never lost without a word: the start says it didn't come over.
    const lost = () => {
      if (lostText && current()) setSeedError(lostText);
      return false;
    };
    if (!b || !b.saveCreateRecent || !contact || contact.kind !== "dashlead")
      return Promise.resolve(lost());
    return Promise.resolve(
      b.saveCreateRecent({
        kind: "question",
        prompt: seed.label || "From the Dash team chat",
        conversation: {
          recipient: contact.recipient,
          messages: seedConversation(seed),
        },
      }),
    )
      .then((res) => {
        if (!res || !res.id) return lost();
        if (!current()) return false;
        moveOn();
        setSelectedId(res.id);
        setSideOpen(null);
        setOutsOpen(false);
        setMakingOn(false);
        setOpen({ key: res.id, recentId: res.id });
        return true;
      })
      .catch(lost);
  };
  useEffect(() => {
    const seed = request && request.seed;
    if (!seed || seeded.current || !contact || contact.kind !== "dashlead")
      return;
    seeded.current = true;
    startSeeded(
      seed,
      "The plan from your chat didn't come over. Ask for it here, or open it again from that chat.",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, contact]);
  // A plan started in the Create window (retired in release 6c): carried
  // on as a new Dash Lead conversation — what was said, the plan on the
  // right, and its build (if any) with Carry on building. The old entry goes
  // once this one is saved (the main process moves its build over).
  const carrying = useRef(null);
  const carryOverCreatePlan = async (id, lead = contact) => {
    // Once at a time: a second click doesn't carry it twice.
    if (carrying.current) return;
    carrying.current = id;
    const b = botsApi();
    const at = moves.current;
    const lost = (why) =>
      alive.current &&
      moves.current === at &&
      setSeedError(why || "That plan from Create couldn't be opened.");
    try {
      if (!b || !b.getCreateRecent || !b.saveCreateRecent || !lead) {
        lost();
        return;
      }
      const entry = await b.getCreateRecent(id);
      if (!entry) {
        lost("That plan from Create isn't saved any more.");
        return;
      }
      const conv = entry.conversation || {};
      const plan = conv.plan || null;
      const said = Array.isArray(conv.messages) ? conv.messages : [];
      const build =
        plan && entry.build && entry.build.buildId ? entry.build : null;
      const messages = seedConversation({
        plan,
        // Closed before anything was said back: what was asked.
        messages: said.length
          ? said
          : [{ who: "you", text: entry.prompt || entry.title || "" }],
        reply: !plan
          ? "Here's what you asked in Create — it wasn't planned yet. Want me to plan it? Say yes, or tell me more."
          : build
            ? "Here's the plan you started in Create, and how its build went — the plan is on the right, the build just below."
            : "Here's the plan you started in Create — it's on the right. Want me to build it?",
      });
      const planStep = [...messages].reverse().find((m) => m && m.plan);
      // When it was planned: an old plan isn't news (the notifications panel).
      const madeAt = Date.parse(entry.updatedAt || "") || Date.now();
      const res = await b.saveCreateRecent({
        carryFrom: id,
        // Its name in Recents stays what it was (the plan's).
        prompt: entry.title || entry.prompt || "From Create",
        conversation: {
          recipient: lead.recipient,
          messages,
          ...(plan
            ? {
                workspacePlan: {
                  stepId: planStep ? planStep.id : null,
                  plan,
                  checks: conv.checks || {},
                  edits: [],
                  sent: false,
                  madeAt,
                  builds: build
                    ? [
                        {
                          stepId: planStep ? planStep.id : null,
                          buildId: build.buildId,
                          kind: buildKind(plan),
                          at: messages.length - 1,
                          leftOff: [],
                          last: build.state || null,
                        },
                      ]
                    : [],
                },
              }
            : {}),
        },
      });
      if (!alive.current || moves.current !== at) return;
      if (!res || !res.id) {
        lost(
          res && res.error
            ? `That plan from Create couldn't be opened: ${res.error}`
            : null,
        );
        return;
      }
      moveOn();
      setSelectedId(res.id);
      setSideOpen(null);
      setOpen({ key: res.id, recentId: res.id });
    } catch (_e) {
      lost();
    } finally {
      carrying.current = null;
    }
  };
  // Start from › A dashboard from the registry (frame 42): the picked one,
  // as a plan the Dash Lead sets up with you. Its row says when it
  // couldn't be opened.
  // The plan's actions, set once they're made (useLeadMaking): a bot's test
  // in the chat changes the bot through them.
  const planActionsRef = useRef(null);
  return {
    alive,
    all,
    allMode,
    asideRef,
    askBusy,
    askCtl,
    authGate,
    carryOverCreatePlan,
    carrying,
    cellDashboard,
    cellDashboardName,
    cellKeyed,
    cellLead,
    cellReq,
    changeCurrentTheme,
    composer,
    contact,
    contactName,
    convCell,
    convCounts,
    convTotal,
    convWidget,
    convWidgetAsIs,
    countLine,
    currentTheme,
    doorDashboardId,
    draft,
    drawerOpen,
    editByHand,
    ensureAuthed,
    entries,
    fieldBg,
    found,
    groups,
    hairline,
    handleProps,
    headerH,
    headerRef,
    installed,
    installing,
    key,
    lastDrawer,
    leadTeamBots,
    leadTeamSetup,
    leadTeamWs,
    leads,
    leadsLoaded,
    leaveWay,
    link,
    loading,
    making,
    makingOn,
    makingReq,
    makingShown,
    messages,
    missing,
    modePick,
    moveOn,
    moves,
    muted,
    narrow,
    navBtn,
    navOpen,
    navRef,
    now,
    open,
    outsBtn,
    outsOpen,
    panel,
    picked,
    planActionsRef,
    planChange,
    raised,
    rawThemes,
    reopenedAbout,
    review,
    seedError,
    seeded,
    selectedBg,
    selectedId,
    setAllMode,
    setAskBusy,
    setCellKeyed,
    setDraft,
    setHeaderH,
    setInstalled,
    setInstalling,
    setKey,
    setMakingOn,
    setMakingReq,
    setMessages,
    setModePick,
    setNavOpen,
    setOpen,
    setOutsOpen,
    setPlanChange,
    setReopenedAbout,
    setReview,
    setSeedError,
    setSelectedId,
    setSideOpen,
    setSideSummary,
    setSwitchOpen,
    setWay,
    setWayError,
    setWayPicked,
    setWayQuery,
    setWhereNext,
    setWherePick,
    setWide,
    sideOpen,
    sideSummary,
    sideWidth,
    signInToChange,
    startSeeded,
    statusTokens,
    strong,
    switchOpen,
    switchTo,
    themeKey,
    threads,
    username,
    way,
    wayError,
    wayPicked,
    wayQuery,
    ways,
    whereNext,
    wherePick,
    wide,
    widgetReq,
    windowNarrow,
    wp,
  };
}

export default useLeadContacts;
