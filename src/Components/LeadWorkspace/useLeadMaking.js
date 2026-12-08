import React, { useState, useEffect, useMemo } from "react";
import { botsApi } from "./leadHelpers";
import { copyCandidates, botCopy } from "../Bots/botCopy";
import { planWithDashTeam } from "../../utils/openCreate";
import {
  startOverRequest,
  answerRequest,
  decideRequest,
  fixRequest,
} from "./workspacePlan";
import { cellPlace } from "./workspaceStart";
import {
  readsFromNames,
  isNewOnlyWidget,
  wizardPin,
  reviewRows,
  settingLabel,
  toolWords,
  refreshChoices,
} from "./WidgetWizard/widgetSpec";
import { WIZARD_ASKS } from "./chatSteps";
import { useLiveTools } from "./WidgetWizard/useLiveTools";
import { preflight } from "./WidgetWizard/askChecks";
import { ComponentManager } from "../../ComponentManager";
import {
  packageComponentIds,
  componentNamed,
  settingFields,
  readsFromNeeds,
} from "./WidgetWizard/reuseSpec";

/**
 * Making something in the Lead conversation (split from LeadWorkspace,
 * DASH-291): a bot's or a dashboard's ways, the plan's actions, the widget
 * wizard's steps and reusing an installed widget, and what comes next.
 *
 * @param {object} ctx  useLeadWorkspace's props and what the hooks before it made
 */
export function useLeadMaking(ctx) {
  const {
    all,
    askCtl,
    botTarget,
    buildIt,
    canPlace,
    canSwap,
    contact,
    convCell,
    convWidget,
    dashboardName,
    dashboards,
    ensureAuthed,
    leaveWay,
    makingReq,
    messages,
    onClose,
    onDuplicateDashboard,
    onStartWithoutAi,
    open,
    placements,
    planActionsRef,
    removed,
    review,
    reviewHeld,
    setInstalled,
    setInstalling,
    setMakingReq,
    setReview,
    setWayError,
    setWhereNext,
    setWherePick,
    starting,
    targetId,
    walking,
    way,
    wayPicked,
    wayQuery,
    whereNext,
    wherePick,
    wp,
  } = ctx;
  const openBotForm = (initial = null, note = null) => {
    window.dispatchEvent(
      new CustomEvent("dash:new-bot", {
        detail: { workspaceId: targetId, initial, note },
      }),
    );
    onClose();
  };
  // A bot file: the file picker, then its review here.
  const startBotFile = async () => {
    const b = botsApi();
    if (!b || !b.previewTeamImport) return;
    let r;
    try {
      r = (await b.previewTeamImport(targetId)) || {};
    } catch (e) {
      r = { error: (e && e.message) || "That file couldn't be read." };
    }
    if (r.canceled || r.error) {
      // Back to the ways (from Where it goes too), saying what went wrong.
      leaveWay(null);
      if (r.error) setWayError([r.error, ...(r.errors || [])].join(" "));
      return;
    }
    leaveWay("file");
    setReview(r);
  };
  // A way, once a bot's dashboard is known.
  const goWay = (w) => {
    if (w === "blank") openBotForm();
    else if (w === "file") startBotFile();
    else leaveWay(w);
  };
  const pickWay = (w) => {
    setWayError(null);
    if (w === "ai") {
      leaveWay("ai");
      return;
    }
    if (makingReq && makingReq.kind === "dashboard") {
      if (w === "blank" || w === "file") {
        if (onStartWithoutAi)
          onStartWithoutAi(
            w === "blank" ? "blank-dashboard" : "import-dashboard",
          );
        else onClose();
        return;
      }
      leaveWay(w);
      return;
    }
    // A bot: where it goes first, unless the door said.
    if (!botTarget) {
      setWhereNext(w);
      setWherePick(null);
      leaveWay("where");
      return;
    }
    goWay(w);
  };
  const changeWhere = () => {
    setWhereNext(way);
    setWherePick(botTarget);
    leaveWay("where");
  };
  const confirmWhere = () => {
    if (!wherePick) return;
    setMakingReq((m) => ({ ...(m || { kind: "bot" }), target: wherePick }));
    const next = whereNext;
    setWhereNext(null);
    if (!next || next === "ai") {
      leaveWay(next);
      return;
    }
    // The target is read from the request: go once it's set.
    setPendingWay(next);
  };
  const [pendingWay, setPendingWay] = useState(null);
  useEffect(() => {
    if (!pendingWay || !botTarget) return;
    const next = pendingWay;
    setPendingWay(null);
    goWay(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingWay, botTarget]);
  // A registry bot or team: checked in the main process, then reviewed.
  const pickRegistryBot = async (ref) => {
    const b = botsApi();
    if (!b || !b.previewRegistryInstall) return;
    setWayError(null);
    let r;
    try {
      r = (await b.previewRegistryInstall(targetId, ref)) || {};
      if (r.authRequired) {
        const signedIn = await ensureAuthed({
          message: "Sign in to the Dash registry to install.",
        });
        if (!signedIn) return;
        r = (await b.previewRegistryInstall(targetId, ref)) || {};
      }
    } catch (e) {
      r = { error: (e && e.message) || "That package couldn't be opened." };
    }
    if (r.error) {
      setWayError([r.error, ...(r.errors || [])].join(" "));
      return;
    }
    setReview(r);
  };
  const installReviewed = async (choices, roles = null, values = null) => {
    const b = botsApi();
    if (!b || !review) return;
    setInstalling(true);
    setWayError(null);
    try {
      const r =
        (review.previewId
          ? await b.installFromRegistry(
              targetId,
              review.previewId,
              choices,
              roles,
              // Its team's settings, when it has some (DASH-57).
              ...(values ? [values] : []),
            )
          : await b.installTeam(
              targetId,
              review.manifest,
              choices,
              roles,
              ...(values ? [values] : []),
            )) || {};
      if (r.error) {
        setWayError([r.error, ...(r.errors || [])].join(" "));
        return;
      }
      setInstalled({
        name: review.manifest.name,
        bots: r.installed || [],
        // Triggers and widgets that couldn't be set up (no such widget here).
        skipped: (r.unwired || []).filter((x) => typeof x === "string"),
      });
      setReview(null);
    } catch (e) {
      setWayError((e && e.message) || "It couldn't be installed.");
    } finally {
      setInstalling(false);
    }
  };
  // Copy one of your bots: its own bot, in the form.
  const botGroups = useMemo(
    () => copyCandidates(all.bots, dashboards, wayQuery),
    [all.bots, dashboards, wayQuery],
  );
  const copyPickedBot = () => {
    const bot = (all.bots || []).find((b) => b.id === wayPicked);
    if (!bot) return;
    const { initial, note } = botCopy(bot, {
      workspaceId: targetId,
      dashboardName: targetId ? dashboardName(targetId) : "",
      fromDashboardName:
        bot.workspaceId != null ? dashboardName(bot.workspaceId) : "",
    });
    openBotForm(initial, note);
  };
  // Copy one of your dashboards: saved as its own, then opened.
  const [copying, setCopying] = useState(false);
  const copyPickedDashboard = async () => {
    const ws = (dashboards || []).find(
      (d) => d && String(d.id) === String(wayPicked),
    );
    if (!ws || !onDuplicateDashboard || copying) return;
    setCopying(true);
    setWayError(null);
    try {
      await onDuplicateDashboard(ws);
      onClose();
    } catch (e) {
      setWayError(
        `${ws.name || "That dashboard"} couldn't be copied: ${
          (e && e.message) || "try again"
        }`,
      );
    } finally {
      setCopying(false);
    }
  };

  // What a build's chat needs to know about a widget change or a cell.
  const buildChange = (b) =>
    b.kind === "edit" || b.kind === "settings"
      ? {
          displayName: convWidget ? convWidget.displayName : "",
          mode: convWidget ? convWidget.mode : null,
          dashboardName: convWidget ? convWidget.dashboardName : "",
          onDashboard: !!(convWidget && convWidget.onDashboard),
          settingLabels: convWidget ? convWidget.settingLabels : null,
          placed: placements[b.buildId],
          canPlace: canSwap,
        }
      : null;
  const buildCell = (b) =>
    b.kind === "cell"
      ? {
          dashboardName: convCell ? convCell.dashboardName : "",
          placed: placements[b.buildId],
          canPlace,
        }
      : null;

  // The plan's next step (plan → build): the app sends answers, Decide for
  // me, Ask again and Start over to the Planner itself — never through a
  // lead that might not pass them on.
  const firstAsk =
    ((messages || []).find((m) => m && m.who === "you") || {}).text ||
    (open && open.question) ||
    "";
  const lastDirect = (() => {
    for (let i = (messages || []).length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m && m.who === "step" && m.direct) return m;
    }
    return null;
  })();
  const toPlanner = (shown, request, label) =>
    !!(askCtl.current && askCtl.current.askPlanner(shown, request, label));
  // A dashboard lead's request, in Create (the Dash Lead), when its plan
  // came through incomplete (DASH-36). Create is the Dash Lead: not there.
  const openInCreate =
    contact && contact.kind === "lead" && String(firstAsk).trim()
      ? () =>
          planWithDashTeam(
            { request: firstAsk },
            {
              dashboardName:
                contact.recipient && contact.recipient.dashboardId != null
                  ? dashboardName(contact.recipient.dashboardId)
                  : "",
              from: contact.name || "",
            },
          )
      : null;
  // What the plan that came through incomplete was for: the user's words
  // just before it, asked again of the Planner itself (DASH-36).
  const lostAsk = (() => {
    const list = messages || [];
    let i = list.length - 1;
    while (i >= 0 && !(list[i] && list[i].who === "step" && list[i].planLost))
      i -= 1;
    for (let j = i - 1; j >= 0; j -= 1) {
      if (list[j] && list[j].who === "you" && list[j].text) return list[j].text;
    }
    return i >= 0 ? firstAsk : "";
  })();
  const planActions = {
    onOpenCreate: openInCreate,
    onRetryLost: String(lostAsk).trim()
      ? () =>
          toPlanner(
            "Ask again",
            startOverRequest(lostAsk),
            "Asked the Planner again",
          )
      : null,
    // A provider the user picked in a question (it counts as chosen).
    onPicked: wp.notePicked,
    // `shown`: what the chat shows as theirs (a tap: just the option).
    onAnswer: (text, shown) =>
      toPlanner(shown || text, () =>
        answerRequest(text, wp.plan, {
          asked: firstAsk,
          edits: wp.takeEdits(),
        }),
      ),
    onDecide: () =>
      toPlanner(
        "Decide for me and finish the plan",
        () =>
          decideRequest(wp.plan, { asked: firstAsk, edits: wp.takeEdits() }),
        "Asked the Planner to decide and finish the plan",
      ),
    onAskAgain: lastDirect
      ? () => toPlanner("Ask again", lastDirect.request, lastDirect.label)
      : null,
    onStartOver: String(firstAsk).trim()
      ? () =>
          toPlanner(
            "Start the plan over",
            startOverRequest(firstAsk),
            "Asked the Planner to start the plan over",
          )
      : null,
    onFix: () =>
      toPlanner(
        "Fill the gaps in the plan",
        () =>
          fixRequest((wp.check && wp.check.errors) || [], wp.plan, {
            asked: firstAsk,
            edits: wp.takeEdits(),
          }),
        "Asked the Planner to fill the gaps",
      ),
    onBuild: starting || walking ? null : buildIt,
    onChange: () => {
      const box =
        typeof document !== "undefined"
          ? document.querySelector(
              '[data-testid="lead-workspace"] [data-testid="ask-step"] textarea',
            )
          : null;
      if (box) box.focus();
    },
    onStopPlanner: () => askCtl.current && askCtl.current.stopPlanner(),
  };
  // The wizard's widget in words: where it goes, what it reads from.
  const wizardWords = wp.wizard
    ? {
        where: wp.plan && wp.plan.cell ? cellPlace(wp.plan.cell) : "",
        reads: readsFromNames(wp.wizard.piece, wp.providers, wp.picked),
      }
    : {};
  // The wizard's steps 2–5: the wizard's widget, part by part, before it's
  // built — a plan that only makes that one new widget (a reused one, or a
  // dashboard's layout, keeps the plan's own view), with no questions or
  // gaps left to settle first.
  const wizardOn =
    !!wp.wizard &&
    !!wp.plan &&
    isNewOnlyWidget(wp.plan, wp.wizard.piece) &&
    !(wp.build && !removed) &&
    !wp.waitingForPick &&
    !(wp.plan.questions || []).length &&
    !(wp.check && (wp.check.errors || []).length);
  // Which step: What it does, Talks to, then Review & build (step 5).
  // A stage from the other steps (a widget the user has) isn't one of these.
  const wizardStage = wizardOn
    ? WIZARD_ASKS.includes(wp.wizardStage)
      ? wp.wizardStage
      : "does"
    : null;
  // The provider's running tools: each step is checked against them before
  // it's asked (the approved "held to your choices" frame 3).
  const liveTools = useLiveTools(
    wizardOn ? wizardPin(wp.wizard.piece, wp.providers) : null,
  );
  const reviewing = wizardStage === "review";
  // Before Yes, build it: the whole set, checked against them.
  const preflightProblems = reviewing
    ? preflight(wp.wizard.piece, wp.providers, liveTools)
    : [];
  const reviewSet = reviewing
    ? (() => {
        const r = reviewRows(wp.plan, wp.wizard.piece, {
          providers: wp.providers,
          picked: wp.picked,
          reads: wp.wizard.reads,
          where: wizardWords.where,
        });
        return r.setCount === r.total;
      })()
    : false;
  // Reads from's Change / Choose: which widget's window is open.
  const [choosingAt, setChoosingAt] = useState(null);
  // A widget the user already has, into a cell (the approved "…goes
  // through its own steps"): Which one, Settings, Review — nothing to build.
  const reuseOn =
    !wizardOn &&
    !!wp.reuse &&
    !!wp.plan &&
    !(wp.build && !removed) &&
    !wp.waitingForPick &&
    !(wp.plan.questions || []).length &&
    !(wp.check && (wp.check.errors || []).length);
  const reuseConfig = (id) =>
    (id && ComponentManager.config && ComponentManager.config(id)) || null;
  const reuseIds = reuseOn
    ? packageComponentIds(
        wp.reuse.piece.package,
        Object.keys(
          (ComponentManager.componentMap && ComponentManager.componentMap()) ||
            {},
        ),
      )
    : [];
  // Installed: its widgets are registered here (a registry one isn't yet).
  const reuseInstalled = reuseIds.length > 0;
  const reuseSuggested = reuseOn
    ? (wp.reuse.planned.component &&
        reuseIds.find(
          (id) =>
            id.split(".").pop() ===
            String(wp.reuse.planned.component).split(".").pop(),
        )) ||
      componentNamed(
        reuseIds,
        wp.reuse.planned.name,
        (id) => (reuseConfig(id) || {}).displayName,
      )
    : null;
  const reusePicked =
    reuseOn && wp.choices.component && reuseIds.includes(wp.choices.component)
      ? wp.choices.component
      : null;
  const reuseComponent =
    reusePicked || (reuseIds.length === 1 ? reuseIds[0] : null);
  // Which one is asked only when the package has several.
  const reuseOrder =
    reuseIds.length > 1
      ? ["which", "settings", "review"]
      : ["settings", "review"];
  const reuseStage = !reuseOn
    ? null
    : reuseIds.length > 1 && !reusePicked
      ? "which"
      : reuseOrder.includes(wp.wizardStage)
        ? wp.wizardStage
        : reuseOrder[0];
  const reuseName = reuseOn
    ? (reuseConfig(reuseComponent) || {}).displayName ||
      wp.reuse.piece.name ||
      "your widget"
    : "";
  const reuseFields = reuseOn
    ? settingFields(
        (reuseConfig(reuseComponent) || {}).userConfig ||
          // Not installed yet: the Planner's settings, to type.
          Object.fromEntries(
            Object.keys(wp.reuse.planned.settings || {}).map((k) => [
              k,
              { type: "text", displayName: settingLabel(k) },
            ]),
          ),
        wp.reuse.planned.settings || {},
        wp.choices.settings || {},
      )
    : [];
  // What it reads from follows from the widget picked: the user's
  // providers of the kind it's built for (one is used as it is).
  const reuseNeeds = reuseOn
    ? readsFromNeeds(
        (reuseConfig(reuseComponent) || {}).providers ||
          (Array.isArray(wp.reuse.planned.providers)
            ? wp.reuse.planned.providers
            : []
          ).map((type) => ({ type })),
        wp.providers,
        {
          ...(wp.reuse.planned.provider || {}),
          ...(wp.choices.provider || {}),
        },
      )
    : [];
  const reuseMissing =
    reuseNeeds.find((n) => n.required && !n.options.length) || null;
  const reuseUnpicked =
    reuseNeeds.find((n) => n.required && n.options.length && !n.selected) ||
    null;
  const reusePkgLabel = reuseOn
    ? (reuseConfig(reuseIds[0]) || {}).package ||
      String(wp.reuse.piece.package).split("/").pop()
    : "";
  reviewHeld.current =
    (wizardOn && !(reviewing && reviewSet)) ||
    (reuseOn && (reuseStage !== "review" || !!reuseMissing || !!reuseUnpicked));
  // A new plan or conversation: its own window.
  const reviewKey = `${wp.key || ""}:${wp.step ? wp.step.id : ""}`;
  useEffect(() => {
    setChoosingAt(null);
  }, [reviewKey]);
  // A part chosen in the wizard: kept over every plan (wp.choose), and the
  // Planner told with the next message — only when it changed.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const editSettings = (next) => {
    const w = wp.wizard;
    if (!w || same(next, w.piece.settings || {})) return;
    wp.choose(
      "settings",
      next,
      `the user set ${w.piece.name}'s settings to: ${Object.keys(next)
        .map((k) => `${settingLabel(k)} (${k}) = ${JSON.stringify(next[k])}`)
        .join("; ")} — keep them`,
    );
  };
  const chooseDoes = ({ changes, settings, refresh }) => {
    const w = wp.wizard;
    if (!w) return;
    const name = w.piece.name;
    // Not said yet: what's ticked (even nothing — it only reads) is said now.
    const had = w.piece.changes;
    if (!Array.isArray(had) || !same(changes, had)) {
      wp.choose(
        "changes",
        changes,
        changes.length
          ? `the user chose what ${name} may change: only with ${changes.join(", ")} (${changes.map(toolWords).join(", ")}) — keep it`
          : `the user chose that ${name} only reads — it changes nothing`,
      );
    }
    editSettings(settings);
    if (refresh !== refreshChoices(w.piece).value) {
      wp.choose(
        "refresh",
        refresh,
        `the user chose how often ${name} reads again: ${refresh}`,
      );
    }
    wp.choose("confirmed", [
      ...new Set([...(wp.choices.confirmed || []), "does"]),
    ]);
    wp.setWizardStage("talks");
  };
  const chooseTalks = ({ eventsOff, listens }) => {
    const w = wp.wizard;
    if (!w) return;
    const name = w.piece.name;
    if (!same(eventsOff, wp.choices.eventsOff || [])) {
      wp.choose(
        "eventsOff",
        eventsOff,
        eventsOff.length
          ? `the user doesn't want ${name} to send: ${eventsOff.join(", ")}`
          : `the user wants ${name} to send all it proposed`,
      );
    }
    const had = Array.isArray(w.piece.listens) ? w.piece.listens : [];
    if (!same(listens, had)) {
      wp.choose(
        "listens",
        listens,
        listens.length
          ? `the user wants ${name} to show: ${listens
              .map(
                (l) => `${l.bot}'s "${l.result}" result (handler ${l.handler})`,
              )
              .join(
                "; ",
              )} — those bots are already on the dashboard; Dash wires them`
          : `the user wants ${name} to listen for nothing`,
      );
    }
    wp.choose("confirmed", [
      ...new Set([...(wp.choices.confirmed || []), "talks"]),
    ]);
    wp.setWizardStage("looks");
  };
  const chooseLook = (look) => {
    const w = wp.wizard;
    if (!w) return;
    // The Planner is told a look only when it changed.
    const was = wp.choices.look || null;
    wp.choose(
      "look",
      look,
      was && same(was, look)
        ? null
        : `the user picked how ${w.piece.name} looks: ${JSON.stringify(look)} — keep it`,
    );
    wp.setWizardStage("review");
  };
  const toWizardStep = (stage) => wp.setWizardStage(stage);
  // Step 1 · Reads from: the user's pick pins the widget and the Planner
  // plans with it.
  planActionsRef.current = planActions;
  return {
    botGroups,
    buildCell,
    buildChange,
    changeWhere,
    chooseDoes,
    chooseLook,
    chooseTalks,
    choosingAt,
    confirmWhere,
    copyPickedBot,
    copyPickedDashboard,
    copying,
    editSettings,
    firstAsk,
    goWay,
    installReviewed,
    lastDirect,
    liveTools,
    lostAsk,
    openBotForm,
    openInCreate,
    pendingWay,
    pickRegistryBot,
    pickWay,
    planActions,
    preflightProblems,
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
    reviewing,
    same,
    setChoosingAt,
    setCopying,
    setPendingWay,
    startBotFile,
    toPlanner,
    toWizardStep,
    wizardOn,
    wizardStage,
    wizardWords,
  };
}

export default useLeadMaking;
