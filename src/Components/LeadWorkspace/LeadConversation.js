import React, { useState } from "react";
import { AskStep } from "../Create/AskStep";
import { BotChat } from "../Bots/BotChat";
import {
  Button3,
  ButtonIcon3,
  ConfirmationModal,
  FontAwesomeIcon,
} from "@trops/dash-react";
import { DashTeamApprovals } from "../Bots/DashTeamApprovals";
import { LOOKS_GOOD, PLEASANTRY, railChipsShown } from "./leadHelpers";
import { makingAbout } from "./workspaceStart";
import { StepBar } from "./WidgetWizard/StepReview";
import { StepTailContext } from "./HandoffStep";
import { TeamSetupBanner } from "../Bots/TeamSetupBanner";
import { WaysChooser } from "./MakeWays";
import { canBuild, isPlainYes, withPlanContext } from "./workspacePlan";
import { openTeamSetup } from "../Bots/openTeamSetup";
import { stepRun } from "./ModelInfo";
import { workingLine } from "./workspaceBuild";
import { LeadStart } from "./LeadStart";
import { RAIL_STARTERS, initials } from "../PlannerRail/plannerRailView";
import { BotFace } from "../Bots/BotFace";

/**
 * LeadConversation — the conversation in the middle (split from
 * LeadWorkspace, DASH-291): its header, what it's about, the team's setup
 * and approvals, then the conversation (AskStep, with each hand-off as a
 * step), a bot's own chat, the ways of making something, or the start.
 *
 * @param {object} ws  the conversation's state and actions (useLeadWorkspace)
 */
export const LeadConversation = ({ ws }) => {
  const {
    aboutJob,
    aboutShown,
    all,
    answering,
    askCtl,
    buildIt,
    building,
    contact,
    panelLead,
    hairline,
    headerDone,
    headerRef,
    headerStep,
    headerSteps,
    hideMessage,
    isBot,
    layout,
    leadTeamSetup,
    leadTeamWs,
    loading,
    lone,
    making,
    missing,
    muted,
    narrow,
    navBtn,
    navOpen,
    needsYou,
    next,
    onClose,
    open,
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
    selectedBg,
    sendFix,
    setAskBusy,
    setMessages,
    setNavOpen,
    setOutsOpen,
    setPlanChange,
    setReopenedAbout,
    setSelectedId,
    sideSummary,
    starting,
    statusTokens,
    stepTail,
    strong,
    title,
    walking,
    way,
    wayError,
    wayView,
    ways,
    wizardOn,
    wizardStage,
    wp,
  } = ws;
  // The Create window (release 8): Create has the title, so no header;
  // ← Back leaves a conversation once asked, saying it's kept.
  const create = layout === "create";
  const [leaving, setLeaving] = useState(false);
  const shownAbout =
    create && aboutShown && aboutShown.label === "Making" ? null : aboutShown;
  return (
    <section
      aria-label="Conversation"
      // Lifted above the quiet sides: the conversation is the focus.
      className={`dr-chat-stage flex-1 min-w-0 flex flex-col min-h-0 ${
        narrow || create ? "" : "mx-3 my-3 rounded-xl border overflow-hidden"
      } ${hairline} ${panel.backgroundColor || ""}`}
    >
      {create ||
      (layout === "rail" &&
        narrow &&
        panelLead &&
        contact &&
        contact.name === panelLead) ? null : layout === "rail" && narrow ? (
        // The rail (DASH-308, the Main board): straight into the chat —
        // who it's with, no bar of switches. Past chats are in History.
        <header
          ref={headerRef}
          className="flex-shrink-0 flex flex-row items-center gap-2.5 px-4 pt-3 pb-2"
          data-testid="rail-lead-head"
        >
          <BotFace
            bot={{
              id: contact ? contact.botId : null,
              name: contact ? contact.name : "Planner",
              role: "lead",
            }}
            size={28}
          />
          <span className={`text-sm font-semibold truncate ${strong}`}>
            {contact ? contact.name : "Planner"}
          </span>
        </header>
      ) : (
        <header
          ref={headerRef}
          className={`flex-shrink-0 flex flex-row items-center px-6 py-3 border-b ${hairline}`}
        >
          {/* Folded (frame 35): plain bordered toggles — Button3 can't
                  say it's open (aria-expanded). */}
          {narrow ? (
            <button
              ref={navBtn}
              type="button"
              aria-label="Conversations and leads"
              aria-expanded={navOpen}
              onClick={() => {
                setOutsOpen(false);
                setNavOpen((v) => !v);
              }}
              className={`${layout === "rail" ? "min-w-0" : "flex-shrink-0 max-w-xs"} mr-3 truncate rounded-lg border px-2.5 py-1 text-sm ${hairline} ${strong} ${navOpen ? selectedBg : ""}`}
              // In the rail it shares the row with the title (DASH-291).
              style={layout === "rail" ? { maxWidth: "50%" } : undefined}
            >
              {`☰ ${contact ? contact.name : "Conversations"}`}
            </button>
          ) : null}
          <span
            className={`flex-1 min-w-0 text-sm font-semibold truncate ${strong}`}
          >
            {title}
          </span>
          {/* Where the widget's steps are, small (the chat asks them). */}
          {!narrow && (pickCard || wizardOn || reuseOn) ? (
            <span className="flex-shrink-0 ml-3">
              <StepBar
                compact
                current={headerStep}
                done={headerDone}
                {...(headerSteps ? { steps: headerSteps } : {})}
              />
            </span>
          ) : null}
          {/* Step 4 draws the looks across the window: no side column,
                  so the window's × is here. */}
          {!narrow && wizardStage === "looks" && layout !== "rail" ? (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className={`flex-shrink-0 ml-3 flex items-center justify-center h-8 w-8 rounded-lg ${muted}`}
            >
              <FontAwesomeIcon icon="xmark" className="h-4 w-4" />
            </button>
          ) : null}
          {narrow ? (
            <span className="flex-shrink-0 flex flex-row items-center gap-2 ml-3">
              <button
                ref={outsBtn}
                type="button"
                aria-label={`Outputs ${sideSummary.count}${needsYou ? " — something needs you" : ""}`}
                aria-expanded={outsOpen}
                onClick={() => {
                  setNavOpen(false);
                  setOutsOpen((v) => !v);
                }}
                className={`flex flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm ${hairline} ${strong} ${outsOpen ? selectedBg : ""}`}
              >
                {`Outputs ${sideSummary.count}`}
                {/* Something needs you (frame 35). */}
                {needsYou ? (
                  <span
                    aria-hidden="true"
                    data-testid="workspace-outputs-dot"
                    className={`inline-block h-2 w-2 rounded-full ${statusTokens.warning.solidBg}`}
                  />
                ) : null}
              </button>
              {/* In the rail, its header has the close. */}
              {layout === "rail" ? null : (
                <button
                  type="button"
                  aria-label="Close"
                  onClick={onClose}
                  className={`flex items-center justify-center h-8 w-8 rounded-lg ${muted}`}
                >
                  <FontAwesomeIcon icon="xmark" className="h-4 w-4" />
                </button>
              )}
            </span>
          ) : null}
        </header>
      )}
      {/* What this conversation is about (frame 41): a page's New —
              also when it's reopened. */}
      {create && open && ws.onBack ? (
        <div
          className="flex-shrink-0 flex flex-row flex-wrap items-center gap-3 px-6 pt-4"
          data-testid="create-conversation-back"
        >
          <Button3 size="sm" title="← Back" onClick={() => setLeaving(true)} />
          {ws.goesOn}
        </div>
      ) : null}
      {shownAbout ? (
        <div
          // In Create the line sits over the start, as the board draws it.
          className={`flex-shrink-0 flex flex-row px-6 pt-4 ${
            create ? "-mb-2" : `pb-3 border-b ${hairline}`
          }`}
        >
          <span
            className={`rounded-full border px-3 py-1 text-sm ${hairline}`}
            data-testid="workspace-about"
          >
            <span className={muted}>{shownAbout.label}:</span>{" "}
            <span className={`font-semibold ${strong}`}>{shownAbout.text}</span>
          </span>
        </div>
      ) : null}
      {/* The job it's asked about, from the Jobs screen's Ask the lead (PRD
          AC10d): told with each message until its ✕. */}
      {aboutJob ? (
        <div
          className="flex-shrink-0 flex flex-row items-center justify-between gap-2 px-4 pt-2 text-sm"
          data-testid="lead-about-job"
        >
          <span className="truncate">
            <span className={muted}>About</span>{" "}
            <span className={`font-semibold ${strong}`}>{aboutJob.text}</span>
          </span>
          <ButtonIcon3
            icon="xmark"
            ariaLabel={`Stop asking about ${aboutJob.text}`}
            onClick={aboutJob.clear}
          />
        </div>
      ) : null}
      {leaving ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setLeaving(false)}
          title="Leave this?"
          message="What you've said so far is kept."
          confirmLabel="Leave"
          onConfirm={() => {
            setLeaving(false);
            if (ws.onBack) ws.onBack();
          }}
          onCancel={() => setLeaving(false)}
        />
      ) : null}
      {/* A lead's team that isn't set up (DASH-119): its tasks can't
              start yet. "Finish setup ›" opens the first bot's Settings. */}
      {contact && contact.kind === "lead" && !leadTeamSetup.ready ? (
        <div className="flex-shrink-0 px-6 pt-3">
          <TeamSetupBanner
            status={leadTeamSetup}
            finishWithoutBot
            onFinish={(first) => {
              onClose();
              if (!first) {
                // No one bot to fix: the team's setup (DASH-118).
                openTeamSetup(leadTeamWs);
                return;
              }
              window.dispatchEvent(
                new CustomEvent("dash:open-bot", {
                  detail: { botId: first.botId, tab: "settings" },
                }),
              );
            }}
          />
        </div>
      ) : null}
      {/* Where no conversation shows them (a bot's own chat, the start):
                its approvals, answered here (DASH-21 frame 7). An open
                conversation asks in its own messages. */}
      {contact && !loading && !missing && (!open || (isBot && lone)) ? (
        <div className="flex-shrink-0 px-6 pt-3 empty:hidden">
          <DashTeamApprovals
            compact
            bots={[
              { id: contact.botId, name: contact.name },
              ...(contact.members || []),
            ]}
          />
        </div>
      ) : null}
      {loading ? (
        <div
          className={`flex-1 flex items-center justify-center text-sm ${muted}`}
          data-testid="workspace-loading"
        >
          Loading…
        </div>
      ) : missing ? (
        <div
          className={`flex-1 flex flex-col items-center justify-center gap-2 px-6 text-sm ${muted}`}
          data-testid="workspace-missing"
        >
          <span>That lead or bot isn&apos;t available any more.</span>
          <span>Pick who to talk to at the top left.</span>
        </div>
      ) : isBot && lone ? (
        <BotChat key={lone.id} bot={lone} />
      ) : !open && ways && way === null && create ? null : !open && // The Create window has its own ways (it goes back to them).
        ways &&
        way === null ? (
        // Making a bot or a dashboard: its ways (frames 2 and 10).
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col px-6 py-6">
          <div className="my-auto">
            <WaysChooser
              ways={ways}
              onPick={pickWay}
              raised={raised}
              error={wayError}
            />
          </div>
        </div>
      ) : !open && wayView ? (
        wayView
      ) : open && contact ? (
        <StepTailContext.Provider value={stepTail}>
          <AskStep
            // A new lead is a new conversation (never a carried-over one).
            key={`${contact.key}:${open.key}`}
            question={open.question || ""}
            pictures={open.pictures || null}
            // A page's New: saved with it, and the Dash Lead is told
            // what's being made.
            about={open.making ? makingAbout(making) : null}
            onAbout={setReopenedAbout}
            recentId={open.recentId || null}
            recipient={contact.recipient}
            hideTo
            approvalBots={[
              { id: contact.botId, name: contact.name },
              ...contact.members,
            ]}
            onStarted={setSelectedId}
            onMessagesChange={setMessages}
            onBusyChange={setAskBusy}
            // Which model ran it: what each hand-off starts on.
            stepRun={(step) => stepRun(step, all.dashTeam)}
            renderAfter={renderAfter}
            hideMessage={hideMessage}
            // A typed reply takes the plan (and the changes made to it on
            // the right) along, so a change reaches the Planner whole.
            prepareSend={(t) => {
              const full = withPlanContext(t, wp.plan, wp.takeEdits());
              return aboutJob ? aboutJob.tell(full) : full;
            }}
            prepareFirst={aboutJob ? aboutJob.tell : undefined}
            // A typed "yes" to a plan that can be built builds it, as Yes;
            // a reply while the plan has questions answers them — straight
            // to the Planner.
            controlRef={askCtl}
            takeReply={(t) => {
              if (next === "question" || (next === "nothing" && wp.plan))
                return planActions.onAnswer(t);
              // The built widget is waiting on a look: a change is a fix
              // to it, for the Builder — unless the plan is to change.
              if (planChange) {
                setPlanChange(false);
                return false;
              }
              if (previewWaiting) {
                const say = askCtl.current && askCtl.current.say;
                // "Yes" / "looks good": Looks good.
                if (isPlainYes(t) || LOOKS_GOOD.test(t)) {
                  if (say) say({ who: "you", text: t, local: true });
                  pb.approve(previewWaiting.id, {});
                  return true;
                }
                // "Thanks", "nice": not a change — no rebuild for it.
                if (PLEASANTRY.test(t)) {
                  if (say) {
                    say({ who: "you", text: t, local: true });
                    say({
                      who: "note",
                      text: "Nothing sent to the Builder. Click Looks good to keep it, or say what to change.",
                    });
                  }
                  return true;
                }
                // A widget the user already has: no Builder draft to fix —
                // a change goes to the Planner.
                if (!previewBuilt) return false;
                sendFix(previewWaiting.id, t);
                return true;
              }
              // A yes to a plan that came through incomplete (DASH-36):
              // nothing to build — said here, not sent to the lead.
              if (next === "lost" && isPlainYes(t)) {
                const say = askCtl.current && askCtl.current.say;
                if (!say) return false;
                say({ who: "you", text: t, local: true });
                say({
                  who: "note",
                  text: "There's no plan to build yet: the Planner's plan came through incomplete. Click Ask again on the card, or open it in Create.",
                });
                return true;
              }
              if (
                !isPlainYes(t) ||
                // The wizard's yes is its own button: a typed one goes
                // to the Planner, never lost.
                reviewHeld.current ||
                answering ||
                walking ||
                starting ||
                wp.sent ||
                (wp.build && !removed) ||
                !canBuild({ plan: wp.plan, check: wp.check })
              )
                return false;
              buildIt();
              return true;
            }}
            placeholder={
              planChange
                ? "Tell the Planner what to change in the plan"
                : previewWaiting && previewBuilt
                  ? "Tell me what to change — it goes to the Builder as a fix"
                  : layout === "rail"
                    ? "Message the lead"
                    : "Reply"
            }
            // The rail's suggestion chips, on the Lead tab too (DASH-292):
            // only when a new question is what's wanted, and sent as one.
            suggestions={
              railChipsShown({
                rail: layout === "rail",
                next,
                plan: wp.plan,
                planChange,
                previewWaiting,
                answering,
                walking,
              })
                ? aboutJob
                  ? aboutJob.questions
                  : RAIL_STARTERS
                : null
            }
            hint={null}
            // While it builds, the reply box says what's going on and Stop
            // stops the build; the chat follows it as it goes.
            working={
              building
                ? {
                    text: pb.stopping
                      ? "Stopping after this step…"
                      : workingLine(pb.state),
                    onStop: pb.stop,
                  }
                : null
            }
            follow={
              pb.state
                ? `${pb.state.status}:${(pb.state.steps || []).filter((x) => x.status !== "waiting").length}`
                : null
            }
          />
        </StepTailContext.Provider>
      ) : (
        <LeadStart ws={ws} />
      )}
    </section>
  );
};

export default LeadConversation;
