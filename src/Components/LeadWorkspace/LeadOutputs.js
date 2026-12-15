import React from "react";
import { FontAwesomeIcon, ResizeHandle } from "@trops/dash-react";
import { WIDE } from "./leadHelpers";
import { WorkspaceSide } from "./WorkspaceSide";
import { askRows } from "./WidgetWizard/askChecks";

/**
 * LeadOutputs — the team's outputs and what each bot is doing (split from
 * LeadWorkspace, DASH-291): a resizable column in the full view; folded
 * (the rail, a small window), it slides over the conversation from Outputs.
 *
 * @param {object} ws  the conversation's state and actions (useLeadWorkspace)
 */
export const LeadOutputs = ({ ws }) => {
  const {
    answering,
    asideRef,
    buildIt,
    contact,
    convWidget,
    dashTeamRoles,
    hairline,
    handleProps,
    headerH,
    layout,
    liveTools,
    making,
    messages,
    muted,
    narrow,
    onClose,
    outsOpen,
    panel,
    pb,
    planActions,
    reuseOn,
    sendFix,
    setModePick,
    setOutsOpen,
    setSideOpen,
    setSideSummary,
    setWide,
    sideOpen,
    sideWidth,
    signInToChange,
    starting,
    walking,
    wide,
    wizardOn,
    wizardStage,
    wp,
  } = ws;
  return (
    <>
      {narrow || wizardStage === "looks" ? null : (
        <ResizeHandle {...handleProps} quiet ariaLabel="Resize outputs" />
      )}
      <aside
        ref={asideRef}
        aria-label="Outputs"
        // Folded (frame 36): it slides over the conversation; closed, it
        // stays mounted (hidden) so its button keeps count.
        className={
          narrow
            ? outsOpen
              ? `absolute right-0 z-30 flex flex-col min-h-0 border-l shadow-lg ${hairline} ${panel.backgroundColor || ""}`
              : "hidden"
            : wizardStage === "looks"
              ? // Step 4 draws the looks across the window: no strip left
                // over (mounted, so the Outputs count holds).
                "hidden"
              : `dr-chat-shell-side flex-shrink-0 flex flex-col min-h-0 border-l ${hairline}`
        }
        style={
          narrow
            ? // Frame 36: 380 wide, under the header, never past the window.
              { width: 380, maxWidth: "100%", top: headerH, bottom: 0 }
            : wizardStage === "looks"
              ? // Step 4 draws the looks across the window (the mockup):
                // only the window's close stays.
                {}
              : {
                  // Expanded (frame 37): 760 wide, and never more than half the
                  // screen, so the conversation keeps room.
                  width: wide
                    ? Math.min(
                        WIDE,
                        Math.round(
                          (typeof window !== "undefined"
                            ? window.innerWidth
                            : 1600) * 0.5,
                        ),
                      )
                    : sideWidth,
                }
        }
      >
        {/* The window's close, in its own row above the column. In the
            rail's full view its header has the close; in Create (release
            8) Create's title bar does. */}
        {(layout === "rail" && !narrow) || layout === "create" ? null : (
          <div
            className={`flex-shrink-0 flex flex-row items-center justify-end px-3 py-2 border-b ${hairline}`}
          >
            {/* A plain ×, quiet until it's wanted (frame 1). Folded, it
                  closes the outputs; the window's × is in the header. */}
            <button
              type="button"
              aria-label={narrow ? "Close outputs" : "Close"}
              onClick={narrow ? () => setOutsOpen(false) : onClose}
              className={`flex items-center justify-center h-8 w-8 rounded-lg ${muted}`}
            >
              <FontAwesomeIcon icon="xmark" className="h-4 w-4" />
            </button>
          </div>
        )}
        {contact && !(wizardStage === "looks" && !narrow) ? (
          <WorkspaceSide
            contact={contact}
            planActions={planActions}
            reviewInChat={wizardOn || reuseOn}
            reuseInChat={reuseOn}
            sketchHidden={wizardStage === "looks"}
            checkedBefore={
              wizardOn && !wp.build && wizardStage !== "looks"
                ? askRows(wizardStage, wp.wizard.piece, wp.providers, liveTools)
                : null
            }
            // A change to one widget (release 6c): in place or new, and
            // signing in to change it in place.
            onWidgetMode={
              convWidget && convWidget.canInPlace ? setModePick : null
            }
            onSignIn={
              convWidget && convWidget.canSignIn && making && making.widget
                ? signInToChange
                : null
            }
            messages={messages}
            wp={wp}
            planReadOnly={answering}
            onBuild={starting || walking ? null : buildIt}
            build={wp.build}
            // A fix from the preview shows in the chat too.
            pb={pb ? { ...pb, revise: sendFix } : pb}
            dashTeam={dashTeamRoles}
            open={sideOpen}
            onOpen={setSideOpen}
            wide={wide}
            // No Expand in a small window: the column already covers it.
            onToggleWide={narrow ? null : () => setWide((v) => !v)}
            onSummary={setSideSummary}
          />
        ) : null}
      </aside>
    </>
  );
};

export default LeadOutputs;
