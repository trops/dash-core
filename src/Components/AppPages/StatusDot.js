import React from "react";
import { useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/**
 * StatusDot — a bot's status as an 8px dot beside its row on Settings ›
 * Bots (DASH-297): running green, needs you amber, failed red, idle muted.
 * Paused is a ring in the warning role (as Dash shows a paused bot), so it
 * never looks idle or like one that needs you. Named for screen readers
 * and on hover.
 */
export const StatusDot = ({ status = "Idle" }) => {
  const { muted } = useConfigTokens();
  const tokens = useStatusTokens();
  const paused = status === "Paused";
  const tone =
    status === "Running"
      ? tokens.success.icon
      : paused || status === "Needs approval" || status === "Over budget"
        ? tokens.warning.icon
        : status === "Failed"
          ? tokens.error.icon
          : muted;
  return (
    <span
      role="img"
      aria-label={status}
      title={status}
      data-testid="status-dot"
      data-status={status}
      className={`flex-shrink-0 inline-block h-2 w-2 rounded-full ${
        paused ? "border-2 border-current" : "bg-current"
      } ${tone}`}
    />
  );
};

export default StatusDot;
