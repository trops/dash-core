import React, { useEffect } from "react";
import { Modal } from "@trops/dash-react";
import { BuildWalk } from "./BuildViews";
import { ModelInfoContext } from "./ModelInfo";
import { LeadLayoutContext } from "./leadLayoutContext";
import { useLeadWorkspace } from "./useLeadWorkspace";
import { LeadNav } from "./LeadNav";
import { LeadConversation } from "./LeadConversation";
import { LeadOutputs } from "./LeadOutputs";

export { NARROW_AT } from "./useLeadWorkspace";

/**
 * Whether the conversation wants more room than the rail has (DASH-291):
 * a way of making something on its own screen (the registry, a copy, a
 * file), the widget wizard's Looks step (drawn across the window), or the
 * outputs expanded. The rail opens to its full view for these.
 */
export function wantsFullView(ws) {
  return (!ws.open && !!ws.wayView) || ws.wizardStage === "looks" || !!ws.wide;
}

/**
 * LeadWorkspace — talking to a team through its lead (lead-workspace PRD,
 * release 2). On the left, who you're talking to (the Dash Lead, a
 * dashboard's lead, or a bot on no dashboard) and their conversations
 * (LeadNav); in the middle, the conversation (LeadConversation — AskStep,
 * with each hand-off as a step); on the right, the team's outputs and what
 * each bot is doing (LeadOutputs), resizable. Its state and actions are
 * useLeadWorkspace's.
 *
 * Two layouts (DASH-291):
 * - "modal": a large window over the app.
 * - "rail": inside the Planner rail: only the conversation (DASH-308 — no
 *   ☰ or Outputs drawers; an output opened from the chat opens the rail's
 *   full view through `onExpand`); `expanded` (the full view) unfolds the
 *   columns. It asks for the full view through `onWantsFull` when the
 *   conversation needs the room (wantsFullView).
 *
 * A conversation always stays with the lead it was started with: switching
 * lead shows that lead's own conversations.
 *
 * @param {{ key?: string, seed? }|null} request  who to open on
 *   ("role:dashlead", "lead:<botId>", "bot:<botId>"); default the Dash Lead.
 *   `seed` (Open as a plan, release 3c): a plan from another chat, carried
 *   on as a new Dash Lead conversation. `recentId` (release 4): one of its
 *   conversations to open on
 * @param {() => void} onClose  the window's close; in the rail, back from
 *   the full view
 * @param {(page) => void} [onOpenPage]  opens an app page ("dashboards",
 *   "widgets") — Start from's copy and edit
 * @param {(dashboardId) => void} [onOpenDashboard]  opens a built dashboard
 * @param {(themeKey) => void} [onOpenThemeEditor]  opens a theme it made in
 *   the theme editor (theme round)
 * @param {({ key, name, visibility }) => void} [onPublishTheme]  publishes a
 *   theme it changed (theme change round)
 * @param {(key) => void} [onStartWithoutAi]  Start from's blank dashboard
 *   ("blank-dashboard") or file ("import-dashboard") (release 6c)
 * @param {object[]} [dashboards]  the user's dashboards — where a new bot
 *   goes, and Copy one of your dashboards ("make it in Create")
 * @param {(dashboard) => Promise} [onDuplicateDashboard]  saves a copy of
 *   one and opens it
 * @param {"modal"|"rail"} [layout]
 * @param {boolean} [expanded]  the rail's full view
 * @param {(open: boolean) => void} [onActiveChange]  a conversation is open
 * @param {(wants: boolean) => void} [onWantsFull]  the rail's full view is
 *   wanted (wantsFullView)
 *
 * Making a bot or a dashboard ("make it in Create": a page's New, a
 * dashboard's Add bot, or its card on the start) shows the ways first —
 * Ask AI, or the registry, a copy, a blank one, a file — each on its own
 * screen with ← Back; the box is only Ask AI's.
 */
export const LeadWorkspace = (props) => {
  const { layout = "modal", onClose, onWantsFull = null } = props;
  const ws = useLeadWorkspace(props);
  const wantsFull = wantsFullView(ws);
  useEffect(() => {
    if (onWantsFull) onWantsFull(wantsFull);
  }, [wantsFull, onWantsFull]);
  const {
    authGate,
    drawerOpen,
    headerH,
    liveTools,
    modelInfo,
    panel,
    setNavOpen,
    setOutsOpen,
    setWalking,
    startBuild,
    walking,
    wp,
  } = ws;
  const rail = layout === "rail";
  // The folded rail (DASH-308): only the conversation — no ☰ or Outputs
  // drawers; its outputs open in the rail's full view.
  const folded = rail && !props.expanded;
  const shell = (
    <div
      className={`dr-chat-shell relative flex flex-row h-full w-full overflow-hidden ${
        rail ? "" : "rounded-xl border"
      } ${panel.backgroundColor || ""} ${panel.borderColor || ""} ${panel.textColor || ""}`}
      data-testid="lead-workspace"
      data-layout={layout}
    >
      {/* Asks the wizard's provider for its tools (draws nothing). */}
      {liveTools.reader}
      {/* A folded column open over the conversation (frames 35, 36):
        clicking beside it, or Escape, closes it. Under the header, so ☰
        and Outputs still toggle; the window's × waits until it closes. */}
      {drawerOpen && !folded ? (
        <button
          type="button"
          aria-label="Close panel"
          tabIndex={-1}
          data-testid="workspace-scrim"
          // Classes the app's prebuilt CSS has (no inset-x-0 / bottom-0 / z-20).
          className="absolute left-0 right-0 z-10 cursor-default"
          style={{ top: headerH, bottom: 0 }}
          onClick={() => {
            setNavOpen(false);
            setOutsOpen(false);
          }}
        />
      ) : null}
      {folded ? null : <LeadNav ws={ws} />}
      <LeadConversation ws={ws} />
      {folded ? null : <LeadOutputs ws={ws} />}
    </div>
  );
  const after = (
    <>
      {walking ? (
        <BuildWalk
          wp={wp}
          onReady={(checks) => {
            setWalking(false);
            startBuild({ checks });
          }}
          onCancel={() => setWalking(false)}
        />
      ) : null}
      {authGate}
    </>
  );
  return (
    <ModelInfoContext.Provider value={modelInfo}>
      <LeadLayoutContext.Provider value={layout}>
        {rail ? (
          <>
            {shell}
            {after}
          </>
        ) : (
          <Modal
            isOpen
            setIsOpen={(v) => {
              if (!v) onClose();
            }}
            width="w-11/12"
            height="h-5/6"
          >
            {shell}
            {after}
          </Modal>
        )}
      </LeadLayoutContext.Provider>
    </ModelInfoContext.Provider>
  );
};

export default LeadWorkspace;
