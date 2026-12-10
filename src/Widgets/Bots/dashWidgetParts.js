import React, { useContext } from "react";
import { StatusBadge, SubHeading3, ThemeContext } from "@trops/dash-react";

/**
 * The parts the built-in Dash widgets share (DASH-314, the DashWidgets
 * board): each is one card with a head (its title, and a chip or a control
 * at the right), then its body. Theme tokens only, so they follow light and
 * dark.
 */
export function useWidgetTokens() {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  return {
    muted: `${currentTheme["text-neutral-medium"] || ""} dr-role-muted`,
    strong: `${currentTheme["text-neutral-light"] || ""} dr-role-text`,
    hairline: `${currentTheme["border-neutral-dark"] || ""} dr-role-hairline`,
    sunken: `${currentTheme["bg-neutral-very-dark"] || ""} dr-role-surface`,
    accentSoft: `${currentTheme["bg-primary-very-dark"] || ""} ${currentTheme["text-primary-very-light"] || ""}`,
  };
}

/** The card's head: its title (an h3, as the board draws it) and `right`. */
export const WidgetHead = ({ title, right = null }) => (
  <div className="flex flex-row items-center justify-between gap-2 min-w-0">
    <SubHeading3
      as="h3"
      title={title}
      padding={false}
      className="text-sm font-semibold truncate"
    />
    {right}
  </div>
);

// A bot's state as the Team widget and the Job run chip say it.
const BOT_CHIP = {
  "Needs approval": ["warning", "You"],
  Running: ["info", "Busy"],
  Paused: ["neutral", "Paused"],
  Failed: ["error", "Failed"],
  Idle: ["success", "Idle"],
};

/** The chip for a bot's status (useTeamBots().statusOf). */
export const BotChip = ({ status }) => {
  const [state, label] = BOT_CHIP[status] || BOT_CHIP.Idle;
  return <StatusBadge dot={false} size="sm" state={state} label={label} />;
};

/** Two letters for a bot's face: "Tr" for Triage. */
export function faceLetters(name) {
  const two = String(name || "?")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 2);
  return two.charAt(0).toUpperCase() + two.slice(1).toLowerCase();
}

/** "8:27" — a feed row's time, in the user's clock. */
export function clockText(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(/\s?[AP]M$/i, "");
}

function api(name) {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi[name] || null
    : null;
}
export const botsApi = () => api("bots");
export const goalsApi = () => api("goals");
