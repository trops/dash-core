import React, { useMemo, useEffect, useRef } from "react";
import {
  pinWidgetProviders,
  providerPickAnswer,
} from "../Create/planChecklist";
import { StepReadsFrom } from "./WidgetWizard/StepReadsFrom";
import { foundLine, stepNotes } from "./WidgetWizard/widgetSpec";
import { REUSE_STEPS } from "./WidgetWizard/reuseSpec";
import { WIZARD_ASKS, chatSteps } from "./chatSteps";
import { planNext } from "./workspacePlan";
import { WORK_ROLES, startText, EMPTY } from "./leadHelpers";
import { wayScreens } from "./wayScreens";
import { useLeadContacts } from "./useLeadContacts";
import { useLeadBuild } from "./useLeadBuild";
import { useLeadMaking } from "./useLeadMaking";

// Messages already sent: this is made anew when the rail moves to another
// lead, and the last message must not go to that one too.
const sentRequests = new WeakSet();

export { NARROW_AT } from "./leadHelpers";

/**
 * LeadWorkspace — talking to a team through its lead (lead-workspace PRD,
 * release 2). A large window: on the left, who you're talking to (the Dash
 * Lead, a dashboard's lead, or a bot on no dashboard) and their
 * conversations; in the middle, the conversation (AskStep — with each
 * hand-off as a step); on the right, the team's outputs and what each bot
 * is doing (WorkspaceSide), resizable.
 *
 * A conversation always stays with the lead it was started with: switching
 * lead shows that lead's own conversations.
 *
 * @param {{ key?: string, seed? }|null} request  who to open on
 *   ("role:dashlead", "lead:<botId>", "bot:<botId>"); default the Dash Lead.
 *   `seed` (Open as a plan, release 3c): a plan from another chat, carried
 *   on as a new Dash Lead conversation. `recentId` (release 4): one of its
 *   conversations to open on
 * @param {() => void} onClose
 * @param {(page) => void} [onOpenPage]  opens an app page ("dashboards",
 *   "widgets") in the workspace's place — Start from's copy and edit
 * @param {(dashboardId) => void} [onOpenDashboard]  opens a built dashboard
 * @param {(themeKey) => void} [onOpenThemeEditor]  opens a theme it made in
 *   the theme editor (theme round)
 * @param {({ key, name, visibility }) => void} [onPublishTheme]  publishes a
 *   theme it changed (theme change round)
 *   in the workspace's place (release 3b)
 * @param {(key) => void} [onStartWithoutAi]  Start from's blank dashboard
 *   ("blank-dashboard") or file ("import-dashboard"), in the workspace's
 *   place (release 6c)
 * @param {object[]} [dashboards]  the user's dashboards — where a new bot
 *   goes, and Copy one of your dashboards ("make it in Create")
 * @param {(dashboard) => Promise} [onDuplicateDashboard]  saves a copy of
 *   one and opens it
 *
 * Making a bot or a dashboard ("make it in Create": a page's New, a
 * dashboard's Add bot, or its card on the start) shows the ways first —
 * Ask AI, or the registry, a copy, a blank one, a file — each on its own
 * screen with ← Back; the box is only Ask AI's.
 */

export function useLeadWorkspace({
  request = null,
  onClose,
  onOpenPage = null,
  onOpenDashboard = null,
  onOpenThemeEditor = null,
  onPublishTheme = null,
  onStartWithoutAi = null,
  dashboards = EMPTY,
  onDuplicateDashboard = null,
  // Settings at a section ("ai-assistant": Settings › AI) — which model ran it.
  onOpenSettings = null,
  // "modal" (a large window) or "rail" (the Planner rail, DASH-291).
  layout = "modal",
  // The rail opened to its full view: the columns unfold.
  expanded = false,
  // (open) — whether a conversation is open, for the rail.
  onActiveChange = null,
  onWith = null,
  // { text, seq } — a message from the rail's composer (DASH-291): sent in
  // the open conversation, or asked as a new one.
  sendRequest = null,
  // The rail's full view (DASH-308): an output opened from the chat in the
  // folded rail (a plan, a build log) shows there, beside the chat.
  onExpand = null,
  // The Create window (layout "create", lead-workspace release 8): a kind
  // card picked on the first screen, and ← Back out of Ask AI.
  onPickKind = null,
  onBack = null,
  // The lead named in the rail panel's head (DASH-330): the rail's chat
  // header is left out when the chat is with that lead.
  panelLead = null,
  // The job the rail is asked about ({ text, questions, tell, clear }).
  aboutJob = null,
}) {
  const props = {
    onClose,
    request,
    onOpenPage,
    onOpenDashboard,
    onOpenThemeEditor,
    onPublishTheme,
    onStartWithoutAi,
    dashboards,
    onDuplicateDashboard,
    onOpenSettings,
    layout,
    expanded,
    onActiveChange,
    onExpand,
  };
  const contacts = useLeadContacts(props);
  const built = useLeadBuild({ ...props, ...contacts });
  const made = useLeadMaking({ ...props, ...contacts, ...built });
  const {
    all,
    allMode,
    answering,
    asideRef,
    ask,
    askBusy,
    askCtl,
    authGate,
    botGroups,
    botTarget,
    buildActions,
    buildCell,
    buildChange,
    buildError,
    buildIt,
    building,
    changeWhere,
    chooseDoes,
    chooseLook,
    chooseTalks,
    choosingAt,
    composer,
    confirmWhere,
    contact,
    convCell,
    convCounts,
    convTotal,
    convWidget,
    conversationId,
    copyPickedBot,
    copyPickedDashboard,
    copying,
    countLine,
    deleteThreads,
    draft,
    drawerOpen,
    editByHand,
    editSettings,
    fieldBg,
    groups,
    hairline,
    handleProps,
    headerH,
    headerRef,
    installReviewed,
    installed,
    installing,
    leadTeamSetup,
    leadTeamWs,
    leads,
    leaveWay,
    link,
    liveTools,
    loading,
    making,
    makingReq,
    makingShown,
    messages,
    missing,
    muted,
    narrow,
    navBtn,
    navOpen,
    navRef,
    open,
    openThread,
    outsBtn,
    outsOpen,
    panel,
    pb,
    pickRegistryBot,
    pickRegistryDashboard,
    pickWay,
    planActions,
    planChange,
    preflightProblems,
    previewBuilt,
    previewWaiting,
    raised,
    rawThemes,
    removed,
    reopenedAbout,
    reuseComponent,
    reuseConfig,
    reuseFields,
    reuseIds,
    reuseInstalled,
    reuseMissing,
    reuseName,
    reuseNeeds,
    reuseOn,
    reuseOrder,
    reusePicked,
    reusePkgLabel,
    reuseStage,
    reuseSuggested,
    reuseUnpicked,
    review,
    reviewHeld,
    reviewKey,
    reviewSet,
    savedDashboards,
    seedError,
    selectedBg,
    selectedId,
    sendFix,
    setAllMode,
    setAskBusy,
    setChoosingAt,
    setDraft,
    setMessages,
    setModePick,
    setNavOpen,
    setOutsOpen,
    setPlanChange,
    setReopenedAbout,
    setReview,
    setSelectedId,
    setSideOpen,
    setSideSummary,
    setSwitchOpen,
    setWalking,
    setWayError,
    setWayPicked,
    setWayQuery,
    setWherePick,
    setWide,
    sideOpen,
    sideSummary,
    sideWidth,
    signInToChange,
    startBuild,
    startFrom,
    startMaking,
    startNew,
    starting,
    startsHere,
    statusTokens,
    strong,
    switchOpen,
    switchTo,
    threadBusy,
    threads,
    toWizardStep,
    username,
    walking,
    way,
    wayError,
    wayPicked,
    wayQuery,
    ways,
    wherePick,
    wide,
    wizardOn,
    wizardStage,
    wizardWords,
    wp,
  } = { ...contacts, ...built, ...made };
  const useReadsPick = (chosen) => {
    const pk = wp.pick;
    if (!pk || !chosen || !chosen.length) return;
    const names = chosen.map((c) => c.name);
    const w = wp.wizard;
    if (w) {
      const { plan: pinned } = pinWidgetProviders(wp.plan, w.index, chosen);
      wp.edit(pinned, null);
    }
    wp.notePicked(names, wp.step ? wp.step.id : null);
    const list = names.join(" and ");
    // The Planner's own question: answered in its words.
    if (pk.question) {
      planActions.onAnswer(
        providerPickAnswer(pk.question.question, chosen, pk.question.options),
        `Use ${list}`,
      );
      return;
    }
    planActions.onAnswer(
      `${pk.name} reads from ${list} — the user picked ${
        names.length === 1 ? "it" : "them"
      } from their providers. Plan it with ${list} only (their saved tools); if ${
        names.length === 1 ? "it" : "one"
      } can't give what the widget needs, say so plainly.`,
      `Use ${list}`,
    );
  };
  const pickCard =
    wp.waitingForPick && wp.pick ? (
      <StepReadsFrom
        piece={wp.pick.piece || { name: wp.pick.name }}
        reads={wp.pick.reads}
        reasons={wp.pick.reasons || null}
        onUse={useReadsPick}
        readOnly={askBusy}
      />
    ) : null;
  // The step line while the user picks: what was found, not "drafted a plan".
  const stepTail = (s) => {
    if (!s) return null;
    if (wp.waitingForPick && wp.pick && wp.step && s.id === wp.step.id) {
      return foundLine(wp.pick.piece || { name: wp.pick.name }, wp.pick.reads);
    }
    if (wp.pickStepId && s.id === wp.pickStepId && wp.picked.length) {
      return `asked which connection to use · you picked ${wp.picked.join(" and ")}`;
    }
    return null;
  };
  // The lead's words on the draft the user was asked to pick at — a plan
  // that isn't one yet — stay out: the pick shows in their place.
  const pickAt = (() => {
    const id =
      wp.waitingForPick && wp.step ? wp.step.id : wp.pickStepId || null;
    return id ? messages.findIndex((m) => m && m.id === id) : -1;
  })();
  const hideMessage = (m, i) => {
    if (pickAt < 0 || i <= pickAt || !m) return false;
    if (m.who !== "role" && m.who !== "lead") return false;
    // Only the lead's answer before the user's own next message.
    for (let j = pickAt + 1; j < i; j += 1) {
      if (messages[j] && messages[j].who === "you") return false;
    }
    return true;
  };
  // The step bar in the header: the step being asked, the ones before ticked.
  const headerSteps = reuseOn
    ? REUSE_STEPS.filter((s) => reuseOrder.includes(s.id))
    : undefined;
  const headerStep = reuseOn
    ? reuseStage
    : pickCard
      ? "reads"
      : wizardStage || "reads";
  const headerDone = (() => {
    if (reuseOn) {
      const before = reuseOrder.slice(0, reuseOrder.indexOf(reuseStage));
      return Object.fromEntries(before.map((id) => [id, "Done"]));
    }
    if (!wizardOn || pickCard) return {};
    const notes = stepNotes(wp.wizard.piece, wizardWords.reads || "Picked");
    const order = ["reads", ...WIZARD_ASKS];
    const before = order.slice(0, order.indexOf(headerStep));
    return Object.fromEntries(
      Object.entries(notes).filter(([id]) => before.includes(id)),
    );
  })();
  const next = planNext({
    messages,
    busy: askBusy,
    plan: wp.plan,
    check: wp.check,
    sent: wp.sent,
    build: wp.build && !removed ? wp.build : null,
  });

  // After a message: the plan's card, the wizard's steps, a build (chatSteps).
  const renderAfter = chatSteps({
    answering,
    buildActions,
    buildCell,
    buildChange,
    buildError,
    buildIt,
    chooseDoes,
    chooseLook,
    chooseTalks,
    choosingAt,
    contact,
    convCell,
    convWidget,
    conversationId,
    editSettings,
    hairline,
    liveTools,
    making,
    messages,
    muted,
    next,
    pb,
    pickCard,
    planActions,
    preflightProblems,
    rawThemes,
    reuseComponent,
    reuseConfig,
    reuseFields,
    reuseIds,
    reuseInstalled,
    reuseMissing,
    reuseName,
    reuseNeeds,
    reuseOn,
    reuseOrder,
    reusePicked,
    reusePkgLabel,
    reuseStage,
    reuseSuggested,
    reuseUnpicked,
    reviewKey,
    reviewSet,
    setChoosingAt,
    setModePick,
    setSideOpen,
    signInToChange,
    starting,
    strong,
    toWizardStep,
    username,
    walking,
    wizardOn,
    wizardStage,
    wizardWords,
    wp,
  });

  // The Dash team's working roles, in the order they work — under a
  // dashboard lead's bots once it brings them in (release 3c).
  const dashTeamRoles = useMemo(
    () =>
      WORK_ROLES.map((r) =>
        (all.dashTeam || []).find((b) => b && b.role === r),
      ).filter(Boolean),
    [all.dashTeam],
  );
  // The folded Outputs button's dot: something on the right needs you, or
  // one of this conversation's bots waits for an approval (frame 35).
  const askingIds = contact
    ? [contact.botId, ...(contact.members || []).map((m) => m.id)]
    : [];
  const needsYou =
    sideSummary.needsYou ||
    (all.approvals || []).some(
      (a) => a && a.request && askingIds.includes(a.request.botId),
    );
  const isBot = contact && contact.kind === "bot";
  const lone = isBot ? all.bots.find((b) => b.id === contact.botId) : null;
  const start = makingShown
    ? { title: making.title, text: making.greeting, starters: making.starters }
    : startText(contact);
  // The "Making:" line: a page's New, before and after its first question,
  // or what a reopened conversation was saved as.
  const aboutShown =
    makingShown && (!open || open.making)
      ? making
      : open && open.recentId
        ? reopenedAbout
        : null;
  // Making a bot or a dashboard: the way picked, on its own screen.
  const { wayView, goesOn, backToWays } = wayScreens({
    botGroups,
    botTarget,
    changeWhere,
    confirmWhere,
    copyPickedBot,
    copyPickedDashboard,
    copying,
    installReviewed,
    installed,
    installing,
    leaveWay,
    makingReq,
    muted,
    onClose,
    onDuplicateDashboard,
    pickRegistryBot,
    pickRegistryDashboard,
    review,
    savedDashboards,
    setReview,
    setWayError,
    setWayPicked,
    setWayQuery,
    setWherePick,
    strong,
    way,
    wayError,
    wayPicked,
    wayQuery,
    ways,
    wherePick,
  });
  // Which model ran it: the team and this conversation's lead, and where
  // to change them.
  const modelInfo = {
    team: all.dashTeam || EMPTY,
    lead:
      contact && contact.kind === "lead"
        ? (() => {
            const l = (leads || []).find((x) => x && x.botId === contact.botId);
            return l ? { ...l, name: l.leadName || contact.name } : null;
          })()
        : contact && contact.kind === "dashlead"
          ? (all.dashTeam || []).find((b) => b && b.role === "dashlead") || null
          : null,
    openAiSettings: onOpenSettings
      ? () => onOpenSettings("ai-assistant")
      : null,
  };
  // Who a message goes to, for the panel's head.
  const withName = contact ? contact.name : null;
  const withBot = contact ? contact.botId : null;
  useEffect(() => {
    if (onWith) onWith(withName ? { name: withName, botId: withBot } : null);
  }, [onWith, withName, withBot]);
  const title = isBot
    ? `Your conversation with ${contact.name}`
    : open
      ? (threads.find((t) => t.id === selectedId) || {}).title ||
        open.question ||
        "Conversation"
      : "New conversation";

  // A message from the rail's composer: into the open conversation, or a
  // new one.
  const sendSeq = sendRequest ? sendRequest.seq : null;
  const sentSeq = useRef(null);
  useEffect(() => {
    if (sendSeq == null || sentSeq.current === sendSeq) return;
    if (sentRequests.has(sendRequest)) return;
    const { text, pictures = null } = sendRequest;
    if (!text && !(pictures && pictures.length)) return;
    // Not before who it's with is known (a first open of the rail).
    if (!contact) return;
    sentSeq.current = sendSeq;
    sentRequests.add(sendRequest);
    const ctl = askCtl.current;
    if (open && ctl && ctl.send) ctl.send(text, pictures);
    else ask(text, pictures);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendSeq, contact]);
  // The rail follows the dashboard shown only while no conversation is
  // open (DASH-291).
  const isOpen = !!open;
  useEffect(() => {
    if (onActiveChange) onActiveChange(isOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  return {
    layout,
    panelLead,
    expanded,
    onPickKind,
    onBack,
    aboutJob,
    aboutShown,
    all,
    allMode,
    answering,
    asideRef,
    ask,
    askCtl,
    authGate,
    backToWays,
    buildIt,
    building,
    composer,
    contact,
    convCounts,
    convTotal,
    convWidget,
    countLine,
    dashTeamRoles,
    deleteThreads,
    draft,
    drawerOpen,
    editByHand,
    fieldBg,
    goesOn,
    groups,
    hairline,
    handleProps,
    headerDone,
    headerH,
    headerRef,
    headerStep,
    headerSteps,
    hideMessage,
    isBot,
    leadTeamSetup,
    leadTeamWs,
    link,
    liveTools,
    loading,
    lone,
    making,
    makingShown,
    messages,
    missing,
    modelInfo,
    muted,
    narrow,
    navBtn,
    navOpen,
    navRef,
    needsYou,
    next,
    onClose,
    open,
    openThread,
    outsBtn,
    outsOpen,
    panel,
    pb,
    pickCard,
    pickWay,
    planActions,
    planChange,
    previewBuilt,
    previewWaiting,
    raised,
    removed,
    renderAfter,
    reuseOn,
    reviewHeld,
    seedError,
    selectedBg,
    selectedId,
    sendFix,
    setAllMode,
    setAskBusy,
    setDraft,
    setMessages,
    setModePick,
    setNavOpen,
    setOutsOpen,
    setPlanChange,
    setReopenedAbout,
    setSelectedId,
    setSideOpen,
    setSideSummary,
    setSwitchOpen,
    setWalking,
    setWide,
    sideOpen,
    sideSummary,
    sideWidth,
    signInToChange,
    start,
    startBuild,
    startFrom,
    startMaking,
    startNew,
    starting,
    startsHere,
    statusTokens,
    stepTail,
    strong,
    switchOpen,
    switchTo,
    threadBusy,
    threads,
    title,
    walking,
    way,
    wayError,
    wayView,
    ways,
    wide,
    wizardOn,
    wizardStage,
    wp,
  };
}

export default useLeadWorkspace;
