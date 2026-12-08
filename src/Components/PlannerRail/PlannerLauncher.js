import React, { useContext } from "react";
import {
  Button2,
  ChatAvatar,
  StatusBadge,
  ThemeContext,
} from "@trops/dash-react";
import { initials } from "./plannerRailView";

/**
 * PlannerLauncher — the Planner rail, closed (DASH-291): bottom right, the
 * lead's avatar and name, the newest thing that needs you ("Plan for job
 * #12 needs your OK") and how many do. A click opens the rail.
 *
 * @param {string} name  the lead's name
 * @param {string} line  launcherLine()
 * @param {number} count  what needs you
 * @param {number} [bottom]  px from the window's bottom (above a tab bar)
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
  const { currentTheme } = useContext(ThemeContext) || {};
  const muted = (currentTheme && currentTheme["text-neutral-medium"]) || "";
  return (
    <div
      className={`fixed z-30 ${pulse ? "animate-pulse" : ""}`}
      data-pulse={pulse ? "true" : "false"}
      style={{ right: 20, bottom, maxWidth: "min(360px, calc(100vw - 40px))" }}
      data-testid="planner-launcher"
    >
      <Button2
        onClick={onOpen}
        ariaLabel={
          count
            ? `Open ${name} — ${count} ${count === 1 ? "needs" : "need"} you`
            : `Open ${name}`
        }
        spacing="pl-2 pr-3.5 py-2"
      >
        <span className="flex flex-row items-center gap-3 min-w-0">
          <ChatAvatar size="lg">{initials(name)}</ChatAvatar>
          <span className="flex flex-col items-start min-w-0 text-left overflow-hidden">
            <span
              className="block text-sm font-semibold truncate"
              style={{ maxWidth: 240 }}
            >
              {name}
            </span>
            {count && line ? (
              <span
                className={`block text-sm font-normal truncate ${muted}`}
                style={{ maxWidth: 240 }}
                data-testid="planner-launcher-line"
              >
                {line}
              </span>
            ) : null}
          </span>
          {count ? (
            <StatusBadge dot={false} state="warning">
              {String(count)}
            </StatusBadge>
          ) : null}
        </span>
      </Button2>
    </div>
  );
};

export default PlannerLauncher;
