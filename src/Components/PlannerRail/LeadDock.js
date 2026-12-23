import React from "react";
import { Button3, StatusBadge, Tooltip } from "@trops/dash-react";
import { initials } from "./plannerRailView";
import { BotFace } from "../Bots/BotFace";

/**
 * LeadDock — the thin right sidebar on every screen (lead-workspace.md
 * Release 7b AC1–AC2; the screen map's LeadDock, mark L, DASH-330): the
 * team lead's icon, its name as the tooltip, and a count while something
 * needs you (hidden while the panel is open). The icon opens and closes the
 * lead's panel. It replaces the bottom-right launcher (approved removal).
 *
 * @param {string} name  the lead's name ("Code Factory lead", "Dash Lead")
 * @param {boolean} open  the lead's panel is open
 * @param {number} count  what needs you (needsYou())
 * @param {boolean} [pulse]  something new arrived while it was closed
 *   (Release 7 decision 4: a brief pulse instead of opening by itself)
 * @param {() => void} onToggle
 */
export const LeadDock = ({
  name,
  open = false,
  count = 0,
  pulse = false,
  onToggle,
}) => (
  <div
    aria-label="Team lead"
    data-testid="lead-dock"
    className="flex-shrink-0 flex flex-col items-center h-full"
    style={{
      width: 48,
      gap: 8,
      paddingTop: 12,
      background: "var(--raised)",
      borderLeft: "1px solid var(--hairline)",
    }}
  >
    <Tooltip content={name} side="left">
      <span
        className={`relative block ${pulse && !open ? "animate-pulse" : ""}`}
        data-pulse={pulse && !open ? "true" : "false"}
      >
        <Button3
          ariaLabel={open ? `Close ${name}` : `Open ${name}`}
          padding="p-0"
          onClick={onToggle}
        >
          <span
            className="flex rounded-full"
            style={{
              boxShadow: open
                ? "0 0 0 2px var(--raised), 0 0 0 4px var(--accent)"
                : undefined,
            }}
          >
            <BotFace bot={{ name, role: "lead" }} size={32} />
          </span>
        </Button3>
        {count > 0 && !open ? (
          <span
            className="absolute"
            style={{ top: -4, right: -8 }}
            data-testid="lead-dock-count"
          >
            <StatusBadge dot={false} state="warning" size="xs">
              {String(count)}
            </StatusBadge>
          </span>
        ) : null}
      </span>
    </Tooltip>
  </div>
);

export default LeadDock;
