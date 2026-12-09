import React from "react";
import { ChatAvatar } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { initials } from "./plannerRailView";

/**
 * PlannerLauncher — the Planner rail, closed (DASH-291; drawn as the
 * approved Main board's launcher, DASH-308): bottom right, a card with the
 * lead's avatar and name, its latest line — the newest thing that needs
 * you ("Plan for job #12 needs your OK"), else the lead's last reply — and
 * how many things need you. A click opens the rail.
 *
 * A card, not a Button: the board's launcher is a raised, accent-edged
 * card (14px corners, two lines), which no dash-react button draws.
 *
 * @param {string} name  the lead's name
 * @param {string} line  launcherLine(), else the lead's last reply
 * @param {number} count  what needs you
 * @param {number} [bottom]  px from the window's bottom
 * @param {() => void} onOpen
 */
export const PlannerLauncher = ({
  name,
  line = "",
  count = 0,
  bottom = 20,
  // Something new needs the user (useAttentionPulse): a brief pulse.
  pulse = false,
  onOpen,
}) => {
  const { strong } = useConfigTokens();
  return (
    <div
      className={`fixed z-30 ${pulse ? "animate-pulse" : ""}`}
      data-pulse={pulse ? "true" : "false"}
      style={{ right: 20, bottom, maxWidth: "min(340px, calc(100vw - 40px))" }}
      data-testid="planner-launcher"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={
          count
            ? `Open ${name} — ${count} ${count === 1 ? "needs" : "need"} you`
            : `Open ${name}`
        }
        className={`flex flex-row items-center text-left text-sm font-normal ${strong}`}
        style={{
          gap: 10,
          padding: "8px 14px 8px 8px",
          borderRadius: 14,
          border:
            "1px solid color-mix(in srgb, var(--accent-fill) 50%, var(--bg))",
          background: "color-mix(in srgb, var(--accent-fill) 10%, var(--bg))",
          boxShadow: "var(--shadow)",
          maxWidth: "100%",
        }}
      >
        <ChatAvatar className="h-8 w-8 rounded-lg text-xs">
          {initials(name)}
        </ChatAvatar>
        <span className="flex flex-col min-w-0 overflow-hidden">
          <span
            className="block font-semibold truncate"
            style={{ fontSize: 13 }}
          >
            {name}
          </span>
          {line ? (
            <span
              className="block text-xs truncate dr-role-muted"
              data-testid="planner-launcher-line"
            >
              {line}
            </span>
          ) : null}
        </span>
        {count ? (
          <span
            className="flex-shrink-0 rounded-full text-xs font-bold"
            data-testid="planner-launcher-count"
            style={{
              padding: "1px 7px",
              background: "var(--st-wait)",
              color: "var(--st-wait-bg)",
            }}
          >
            {String(count)}
          </span>
        ) : null}
      </button>
    </div>
  );
};

export default PlannerLauncher;
