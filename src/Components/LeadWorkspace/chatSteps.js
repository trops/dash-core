/**
 * chatSteps — what the Lead conversation draws after a message (split
 * from LeadWorkspace, DASH-291): the plan's card under the step that
 * brought it, the widget wizard's steps asked in the chat, a build's log
 * and fixes, the reuse questions, the job it set going, and the next step.
 *
 * @param {object} ctx  the conversation's state and actions
 *   (useLeadWorkspace)
 * @returns {(m, i, api) => React.ReactNode}  AskStep's renderAfter
 */
import React from "react";
import {
  BeforeItBuilds,
  PlanCard,
  PlanChoices,
  PlanNext,
  PlanOutput,
} from "./PlanViews";
import { BuildInChat, PastBuild, PastFix } from "./BuildViews";
import { botChatCards } from "./BotQuestionCards";
import { leadOfferCards } from "./LeadOffers";
import { ChatMessage } from "@trops/dash-react";
import { ChooseProviderDialog } from "../Create/ProviderPick";
import { JobStrip } from "../Jobs/JobStrip";
import { LeadReplies } from "./LeadReplies";
import { ApprovalStopById } from "../Jobs/ApprovalCard";
import {
  ReuseReview,
  ReuseSettings,
  ReuseWhich,
  reuseQuestion,
} from "./WidgetWizard/StepReuse";
import { StepDoes, doesQuestion } from "./WidgetWizard/StepDoes";
import { StepLooks, looksQuestion } from "./WidgetWizard/StepLooks";
import { StepQuestion } from "./WidgetWizard/WizardAnswer";
import { StepReview } from "./WidgetWizard/StepReview";
import { StepTalks, talksQuestion } from "./WidgetWizard/StepTalks";
import { cellPlace } from "./workspaceStart";
import { choicesIndex, yesLabel } from "./workspacePlan";
import {
  chosenParts,
  previewRead,
  stepAnswers,
} from "./WidgetWizard/widgetSpec";
import { providerLabel } from "../Create/planChecklist";
import { needsAsking, settingsLine } from "./WidgetWizard/reuseSpec";
import { widgetChangeDetail } from "./planChanges";

// The wizard's steps after Reads from, in the order they're asked.
export const WIZARD_ASKS = ["does", "talks", "looks", "review"];

export function chatSteps(ctx) {
  const {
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
  } = ctx;
  // After a message: the plan's card under the step that brought it, and
  // the reply choices under the lead's answer to it.
  const choicesAt = choicesIndex(messages);
  const leadName = contact ? contact.name : "Dash Lead";
  const fixAts = wp.build
    ? messages
        .map((x, j) =>
          x && x.who === "you" && x.fix && j > wp.build.at ? j : -1,
        )
        .filter((j) => j >= 0)
    : [];
  const lastFix = fixAts.length ? fixAts[fixAts.length - 1] : -1;
  // A new bot with the lead (DASH-313, the AddBotLead board): its
  // questions as cards and its plan as a bot draft card.
  const { botCards, botCard, createdCard } = botChatCards({
    ...{ wp, making, wizardOn, reuseOn, next, contact, planActions },
    ...{ starting, walking, buildIt },
  });
  // A plan that only adds widgets you can have and new bots to a dashboard
  // (DASH-315, the AddViaLead board): its pieces as cards to add one by one.
  const { offers, offerCard } = leadOfferCards({
    ...{ wp, wizardOn, reuseOn, botCards, next },
  });
  const renderAfterMessage = (m, i, api) => {
    // Under a fix: the Builder changing the widget, then the widget changed
    // (the latest), or what an earlier one did.
    const fixN = fixAts.indexOf(i);
    if (fixN >= 0) {
      return i === lastFix ? (
        <BuildInChat
          build={wp.build}
          state={pb.state}
          leadName={leadName}
          current
          fix={fixN + 1}
          actions={buildActions}
          restored={pb.restored}
          change={buildChange(wp.build)}
          cell={buildCell(wp.build)}
          actionError={pb.actionError || buildError}
        />
      ) : (
        <PastFix state={pb.state} n={fixN + 1} />
      );
    }
    // A build shows after the message it started from (release 3b).
    const builds = wp.builds.filter((b) => b.at === i);
    if (builds.length) {
      return (
        <>
          {builds.map((b) =>
            b === wp.build ? (
              <React.Fragment key={b.buildId}>
                <BuildInChat
                  build={b}
                  state={pb.state}
                  leadName={leadName}
                  current
                  earlier={lastFix >= 0}
                  yes={yesLabel(wp.plan, { rawThemes, username })}
                  actions={buildActions}
                  restored={pb.restored}
                  change={buildChange(b)}
                  cell={buildCell(b)}
                  actionError={pb.actionError || buildError}
                />
                {createdCard(pb.state)}
              </React.Fragment>
            ) : (
              <PastBuild
                key={b.buildId}
                build={b}
                leadName={leadName}
                onOpen={() => setSideOpen(null)}
              />
            ),
          )}
        </>
      );
    }
    // The wizard (steps 2–5), as a chat: each step the Planner's question in
    // its bubble with your answer in one card under it; the steps before it
    // read as its question and your answer. Review & build ends with the
    // plan's own buttons.
    const wizardDashboard =
      (convCell && convCell.dashboardName) ||
      (wp.plan && wp.plan.dashboard && wp.plan.dashboard.name) ||
      "";
    const questions = !wizardOn
      ? {}
      : {
          does: doesQuestion(wp.wizard.piece, wp.providers, liveTools),
          talks: talksQuestion(
            wp.plannedPiece || wp.wizard.piece,
            wp.choices.eventsOff || [],
            wizardDashboard,
          ),
          looks: looksQuestion(),
          review: {
            question: reviewSet
              ? "Here's the whole widget. Build it?"
              : "Here's the whole widget — one part needs you.",
            why: reviewSet
              ? "I proposed what you didn't say. Check each part and change anything now — it's free until it's built."
              : "Which connection it reads from. The rest I proposed — check it, change anything.",
          },
        };
    const answers = wizardOn ? stepAnswers(wp.wizard.piece, wp.providers) : {};
    const askedBefore = (stage) =>
      WIZARD_ASKS.slice(0, WIZARD_ASKS.indexOf(stage)).map((id) => (
        <React.Fragment key={id}>
          <ChatMessage
            role="reply"
            label="Planner"
            meta={`Step ${WIZARD_ASKS.indexOf(id) + 2} of 5`}
          >
            {questions[id].question}
          </ChatMessage>
          <ChatMessage role="you">{answers[id]}</ChatMessage>
        </React.Fragment>
      ));
    const ask = (stage, answer) => (
      <>
        {askedBefore(stage)}
        <ChatMessage
          role="reply"
          label="Planner"
          meta={`Step ${WIZARD_ASKS.indexOf(stage) + 2} of 5`}
          testId="wizard-ask"
          footer={answer}
        >
          <StepQuestion
            question={questions[stage].question}
            why={questions[stage].why}
          />
        </ChatMessage>
      </>
    );
    const providerDialog =
      choosingAt !== null ? (
        <ChooseProviderDialog
          plan={wp.plan}
          index={choosingAt}
          onEdit={wp.edit}
          picked={wp.picked}
          onPicked={wp.notePicked}
          onReplan={planActions.onAnswer}
          onClose={() => setChoosingAt(null)}
        />
      ) : null;
    const reviewCard = !wizardOn ? null : wizardStage === "does" ? (
      <>
        {ask(
          "does",
          <StepDoes
            key={`does:${reviewKey}`}
            piece={wp.wizard.piece}
            providers={wp.providers}
            live={liveTools}
            readOnly={answering}
            onNext={chooseDoes}
            onBack={() => setChoosingAt(wp.wizard.index)}
          />,
        )}
        {providerDialog}
      </>
    ) : wizardStage === "looks" ? (
      ask(
        "looks",
        <StepLooks
          key={`looks:${reviewKey}`}
          piece={wp.wizard.piece}
          preview={previewRead(wp.wizard.piece, wp.providers)}
          look={wp.choices.look || null}
          readOnly={answering}
          onPick={(look) => wp.choose("look", look)}
          onNext={chooseLook}
          onBack={() => toWizardStep("talks")}
          onDescribe={() => api.focusReply()}
        />,
      )
    ) : wizardStage === "talks" ? (
      ask(
        "talks",
        <StepTalks
          key={`talks:${reviewKey}`}
          plannedPiece={wp.plannedPiece}
          piece={wp.wizard.piece}
          eventsOff={wp.choices.eventsOff || []}
          botEmitters={wp.hasDashboard ? wp.botEmitters : []}
          hasDashboard={wp.hasDashboard}
          dashboardName={wizardDashboard}
          readsFrom={wizardWords.reads}
          readOnly={answering}
          onNext={chooseTalks}
          onBack={() => toWizardStep("does")}
          onDescribe={() => api.focusReply()}
        />,
      )
    ) : (
      <>
        {ask(
          "review",
          <StepReview
            plan={wp.plan}
            piece={wp.wizard.piece}
            providers={wp.providers}
            picked={wp.picked}
            reads={wp.wizard.reads}
            where={wizardWords.where}
            edited={chosenParts(wp.choices)}
            readOnly={answering}
            onChoose={() => setChoosingAt(wp.wizard.index)}
            onSettings={editSettings}
            onChat={() => api.focusReply()}
            onStep={toWizardStep}
            footer={
              !wp.build && !api.busy ? (
                <>
                  {preflightProblems.length ? (
                    <div
                      className="flex flex-col gap-1"
                      data-testid="review-preflight"
                    >
                      {preflightProblems.map((p, i) => (
                        <span key={i} className={`text-sm ${muted}`}>
                          {p.text}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <PlanChoices
                    plan={wp.plan}
                    check={wp.check}
                    sent={wp.sent}
                    onSend={api.send}
                    onBuild={starting || walking ? null : buildIt}
                    onChange={api.focusReply}
                    onAnswer={planActions.onAnswer}
                    onDecide={planActions.onDecide}
                    onFix={planActions.onFix}
                    onPicked={planActions.onPicked}
                    yesTitle="Yes, build it"
                    yesDisabled={!reviewSet || preflightProblems.length > 0}
                  />
                </>
              ) : null
            }
          />,
        )}
        {buildError ? (
          <span
            className={`text-xs ${muted}`}
            data-testid="workspace-build-error"
          >
            {buildError}
          </span>
        ) : null}
        {providerDialog}
      </>
    );
    // A widget the user already has: its own steps, asked the same way.
    const reuseQs = !reuseOn
      ? {}
      : {
          which: reuseQuestion("which", {
            count: reuseIds.length,
            pkgLabel: reusePkgLabel,
            installed: reuseInstalled,
          }),
          settings: reuseQuestion("settings", { name: reuseName }),
          review: reuseQuestion("review", { name: reuseName }),
        };
    const reuseSaid = {
      which: reuseName,
      settings: settingsLine(reuseFields),
    };
    const reuseStep = (id) =>
      `Step ${reuseOrder.indexOf(id) + 1} of ${reuseOrder.length}`;
    const reuseAsk = (stage, answer) => (
      <>
        {reuseOrder.slice(0, reuseOrder.indexOf(stage)).map((id) => (
          <React.Fragment key={id}>
            <ChatMessage role="reply" label="Planner" meta={reuseStep(id)}>
              {reuseQs[id].question}
            </ChatMessage>
            <ChatMessage role="you">{reuseSaid[id]}</ChatMessage>
          </React.Fragment>
        ))}
        <ChatMessage
          role="reply"
          label="Planner"
          meta={reuseStep(stage)}
          testId="reuse-ask"
          footer={answer}
        >
          <StepQuestion
            question={reuseQs[stage].question}
            why={reuseQs[stage].why}
          />
        </ChatMessage>
      </>
    );
    const pieceName = reuseOn ? wp.reuse.piece.name : "";
    const reuseCard = !reuseOn
      ? null
      : reuseStage === "which"
        ? reuseAsk(
            "which",
            <ReuseWhich
              key={`which:${reviewKey}`}
              ids={reuseIds}
              configOf={reuseConfig}
              packageId={wp.reuse.piece.package}
              installed={reuseInstalled}
              picked={reusePicked}
              suggested={reuseSuggested}
              settings={wp.reuse.planned.settings || {}}
              readOnly={answering}
              onNext={(id) => {
                const c = reuseConfig(id) || {};
                wp.choose(
                  "component",
                  id,
                  id === wp.choices.component
                    ? null
                    : `the user picked ${c.displayName || id} (component ${id}) for ${pieceName} — keep it`,
                );
                wp.setWizardStage("settings");
              }}
              onBuildNew={() =>
                planActions.onAnswer(
                  `None of the ${reusePkgLabel} widgets fit. Plan a new widget for this cell instead (source "new").`,
                  "Build a new one instead",
                )
              }
            />,
          )
        : reuseStage === "settings"
          ? reuseAsk(
              "settings",
              <ReuseSettings
                key={`settings:${reviewKey}:${reuseComponent || ""}`}
                fields={reuseFields}
                readsFrom={reuseNeeds.filter(needsAsking)}
                readOnly={answering}
                onBack={
                  reuseIds.length > 1 ? () => wp.setWizardStage("which") : null
                }
                onNext={(values, reads = {}) => {
                  // What it reads from: picked here, or the only one.
                  const pins = {
                    ...Object.fromEntries(
                      reuseNeeds
                        .filter((n) => n.selected)
                        .map((n) => [n.type, n.selected]),
                    ),
                    ...reads,
                  };
                  if (
                    Object.keys(pins).length &&
                    JSON.stringify(pins) !==
                      JSON.stringify(wp.choices.provider || null)
                  ) {
                    wp.choose(
                      "provider",
                      pins,
                      `the user picked what ${reuseName} reads from: ${Object.entries(
                        pins,
                      )
                        .map(([t, n]) => `${n} (${t})`)
                        .join(", ")} — keep it`,
                    );
                  }
                  // Picked, as the provider question would have (the
                  // build's checklist counts it).
                  if (Object.keys(pins).length)
                    wp.notePicked(Object.values(pins));
                  const planned = wp.reuse.planned.settings || {};
                  const changed = Object.keys(values).some(
                    (k) =>
                      String(values[k] ?? "") !==
                      String(
                        planned[k] ??
                          reuseFields.find((f) => f.key === k)?.suggested ??
                          "",
                      ),
                  );
                  if (changed || wp.choices.settings) {
                    wp.choose(
                      "settings",
                      values,
                      `the user set ${reuseName}'s settings to: ${Object.keys(
                        values,
                      )
                        .map((k) => `${k} = ${JSON.stringify(values[k])}`)
                        .join("; ")} — keep them`,
                    );
                  }
                  wp.setWizardStage("review");
                }}
              />,
            )
          : reuseAsk(
              "review",
              <ReuseReview
                rows={[
                  {
                    key: "widget",
                    label: "Widget",
                    value: `${reuseName} — ${
                      reuseInstalled
                        ? "yours, already installed"
                        : "from the registry, installed when you say yes"
                    }`,
                    chose: !!reusePicked,
                    change: reuseIds.length > 1 ? "which" : null,
                  },
                  {
                    key: "reads",
                    label: "Reads from",
                    value: reuseNeeds.length
                      ? reuseNeeds
                          .map(
                            (n) =>
                              n.selected ||
                              (n.options.length
                                ? `Choose which ${providerLabel(n.type)}`
                                : `Needs a ${providerLabel(n.type)} connection`),
                          )
                          .join(", ")
                      : "Nothing — it needs no connection",
                    chose: !!wp.choices.provider,
                    change: reuseNeeds.some((n) => n.options.length > 1)
                      ? "settings"
                      : null,
                  },
                  {
                    key: "settings",
                    label: "Settings",
                    value: settingsLine(reuseFields),
                    chose: !!wp.choices.settings,
                    change: "settings",
                  },
                  {
                    key: "where",
                    label: "Where it goes",
                    value: wp.plan.cell
                      ? `${
                          (convCell && convCell.dashboardName) ||
                          (wp.plan.dashboard && wp.plan.dashboard.name) ||
                          "Your dashboard"
                        } — ${cellPlace(wp.plan.cell)}`
                      : "",
                  },
                ]}
                onStep={(stage) => wp.setWizardStage(stage)}
                installed={reuseInstalled}
                blocked={
                  reuseMissing
                    ? `${reuseName} reads from ${providerLabel(
                        reuseMissing.type,
                      )}, and you don't have one it can use yet. Add one on the Connections page, then come back — this conversation keeps your place.`
                    : reuseUnpicked
                      ? `Choose which ${providerLabel(
                          reuseUnpicked.type,
                        )} it reads from first — in Settings.`
                      : null
                }
                readOnly={answering}
                footer={
                  !wp.build && !api.busy ? (
                    <PlanChoices
                      plan={wp.plan}
                      check={wp.check}
                      sent={wp.sent}
                      onSend={api.send}
                      onBuild={starting || walking ? null : buildIt}
                      onChange={api.focusReply}
                      onAnswer={planActions.onAnswer}
                      onDecide={planActions.onDecide}
                      onFix={planActions.onFix}
                      onPicked={planActions.onPicked}
                      yesTitle="Yes, preview it"
                    />
                  ) : null
                }
              />,
            );
    const choices =
      i === choicesAt && pickCard && !api.busy ? (
        pickCard
      ) : i === choicesAt && botCards && botCard(api) ? (
        botCard(api)
      ) : i === choicesAt && offers && offerCard(api) ? (
        offerCard(api)
      ) : i === choicesAt && wizardOn && !api.busy ? (
        reviewCard
      ) : i === choicesAt && reuseOn && !api.busy ? (
        reuseCard
      ) : i === choicesAt &&
        wp.plan &&
        !wp.build &&
        !api.busy &&
        next !== "lost" ? (
        // The plan's next step, in the chat (DASH-21): its questions, or Yes.
        <div
          className="flex flex-col gap-2"
          data-testid="chat-plan-next"
          data-next={next || ""}
        >
          <PlanChoices
            plan={wp.plan}
            check={wp.check}
            sent={wp.sent}
            onSend={api.send}
            onBuild={starting || walking ? null : buildIt}
            onChange={api.focusReply}
            onAnswer={planActions.onAnswer}
            onDecide={planActions.onDecide}
            onFix={planActions.onFix}
            onPicked={planActions.onPicked}
          />
          {buildError ? (
            <span
              className={`text-xs ${muted}`}
              data-testid="workspace-build-error"
            >
              {buildError}
            </span>
          ) : null}
        </div>
      ) : null;
    if (m.who === "step" && wp.step && m.id === wp.step.id && wp.plan) {
      // Nothing is planned until the user picks: the pick, not the plan.
      if (pickCard) return choicesAt === -1 ? pickCard : choices;
      // A new bot: its cards are the plan (no plan card above them).
      if (botCards) return choicesAt === -1 ? botCard(api) : choices;
      // Offers: the cards are the plan.
      if (offers) return choicesAt === -1 ? offerCard(api) : choices;
      // The wizard's widget: its review, under the lead's answer.
      if (wizardOn) return choicesAt === -1 ? reviewCard : choices;
      if (reuseOn) return choicesAt === -1 ? reuseCard : choices;
      return (
        <>
          {/* The whole plan, read here — no click to the side to decide. */}
          <div
            className={`dr-chat-card self-start w-full max-w-2xl rounded-xl border p-4 ${hairline}`}
            data-testid="chat-plan"
          >
            {/* What the user is about to agree to, said plainly (DASH-21
                frame 1) — once it's built, the plan is only a record. */}
            {!wp.build ? (
              <span
                className={`block mb-3 text-sm ${strong}`}
                data-testid="chat-plan-intro"
              >
                {widgetChangeDetail(wp.plan)
                  ? "Here's the plan. This is exactly what the Builder will be asked to do — read it, then say yes or tell me what to change."
                  : "Here's the plan — read it, then say yes or tell me what to change."}
              </span>
            ) : null}
            <PlanOutput
              wp={wp}
              onReplan={planActions.onAnswer}
              readOnly={answering}
              leadName={contact ? contact.name : undefined}
              onWidgetMode={
                convWidget && convWidget.canInPlace ? setModePick : null
              }
              onSignIn={
                convWidget && convWidget.canSignIn && making && making.widget
                  ? signInToChange
                  : null
              }
            />
            {/* What has to happen first, in the plan above Yes (DASH-21
                frame 5) — once it builds, what's left is asked as it's needed. */}
            {!wp.build && !wp.waitingForPick ? (
              <div className="mt-4">
                <BeforeItBuilds wp={wp} readOnly={answering} inChat />
              </div>
            ) : null}
          </div>
          {/* Brought by the app's own hand-off: its choices are here. */}
          {choices}
        </>
      );
    }
    // The draft the user was asked to pick at: no plan card — the pick was
    // the answer (frame 1).
    if (m.who === "step" && wp.pickStepId && m.id === wp.pickStepId) {
      return null;
    }
    // An earlier plan keeps its card: the history still opens it.
    if (m.who === "step" && m.plan) {
      return (
        <PlanCard
          plan={m.plan}
          earlier
          onOpen={() => setSideOpen(`plan:${m.id}`)}
        />
      );
    }
    return choices;
  };
  // The plan's next step where the chat has no choices of its own for it
  // (DASH-21): no new plan (Ask again, Decide for me, Start over), gaps to
  // fill, the Planner still answering (Stop) — under the latest message,
  // never only in the sidebar. Questions, Yes and the build's choices are
  // already in the chat.
  const nextInChat =
    !!next && !wizardOn && !reuseOn && !pickCard && next !== "build";
  const renderAfter = (m, i, api) => {
    const after = renderAfterMessage(m, i, api);
    // The lead's note on a job's "You approve" stop (DASH-330): the shared
    // approval card under it, live (answered anywhere, it says how).
    const said =
      m && m.stop && m.stop.jobId ? (
        <>
          {after}
          <div className="self-start w-full max-w-2xl">
            <ApprovalStopById jobId={m.stop.jobId} stepId={m.stop.stepId} />
          </div>
        </>
      ) : (
        after
      );
    // The replies the lead's latest answer offers (DASH-330).
    const before =
      m && m.who === "lead" && m.replies && i === messages.length - 1 ? (
        <>
          {said}
          <LeadReplies replies={m.replies} onSend={api.send} busy={api.busy} />
        </>
      ) : (
        said
      );
    // The job the conversation set going, under its latest answer (DASH-31).
    const out =
      conversationId && i === messages.length - 1 ? (
        <>
          {before}
          <JobStrip
            conversationId={conversationId}
            // A build under way (or failed) says how it went itself.
            atAnswer={!!m && m.who === "lead" && !wp.build}
            workspaceId={
              contact && contact.recipient
                ? contact.recipient.dashboardId
                : null
            }
          />
        </>
      ) : (
        before
      );
    // Shown under the plan already: its card has the choices.
    // A plan that came through incomplete has no card: its next step shows.
    const underPlan =
      !!wp.plan &&
      !wp.build &&
      choicesAt !== -1 &&
      !api.busy &&
      next !== "lost";
    if (!nextInChat || underPlan || i !== messages.length - 1) return out;
    return (
      <>
        {out}
        <div className="self-start w-full max-w-2xl">
          <PlanNext
            next={next}
            plan={wp.plan}
            check={wp.check}
            leadName={leadName}
            {...planActions}
          />
        </div>
      </>
    );
  };
  return renderAfter;
}

export default chatSteps;
