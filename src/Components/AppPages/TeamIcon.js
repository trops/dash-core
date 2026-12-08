import React from "react";
import { FontAwesomeIcon, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/**
 * TeamIcon — a team's mark on Settings › Bots (DASH-297, the mockup): a
 * square outline with the people icon, so a team never looks like one of
 * its bots (they have filled avatars). `large` is the Team settings
 * header's (40px); the list row's is 28px.
 *
 * dash-react has no outlined icon tile (ChatAvatar is filled, or dashed for
 * "empty"), so it's drawn here from the theme's hairline and muted roles.
 */
export const TeamIcon = ({ large = false }) => {
  const { muted, hairline } = useConfigTokens();
  const size = large
    ? "h-10 w-10 rounded-lg text-lg"
    : "h-7 w-7 rounded-md text-xs";
  return (
    <span
      aria-hidden="true"
      data-testid="team-icon"
      className={`flex-shrink-0 flex items-center justify-center border ${size} ${hairline} ${muted}`}
    >
      <FontAwesomeIcon icon="user-group" />
    </span>
  );
};

/**
 * StatusDot — a bot's status as an 8px dot (running green, needs you amber,
 * failed red, else muted), named for screen readers and on hover.
 */
export const StatusDot = ({ status = "Idle" }) => {
  const { muted } = useConfigTokens();
  const tokens = useStatusTokens();
  const tone =
    status === "Running"
      ? tokens.success.icon
      : status === "Needs approval" || status === "Over budget"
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
      className={`flex-shrink-0 inline-block h-2 w-2 rounded-full bg-current ${tone}`}
    />
  );
};

export default TeamIcon;
