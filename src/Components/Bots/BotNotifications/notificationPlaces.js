/**
 * notificationPlaces — where a bot notification opens (split from
 * BotNotificationsPanel, DASH-291): a conversation, a job at its step, a
 * bot's page or settings.
 */
import React from "react";
import { jobNumberText, openJob } from "../../Jobs/jobText";

export function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/**
 * Open a conversation ({ key, recentId? }), a job at its step ({ jobId,
 * stepId }, DASH-166) or, for a lone bot, its page.
 */
export function openPlace(open) {
  if (!open || typeof window === "undefined") return;
  if (open.jobId) {
    openJob(open.jobId, open.stepId || null);
  } else if (open.key) {
    window.dispatchEvent(
      new CustomEvent("dash:open-workspace", {
        detail: {
          key: open.key,
          ...(open.recentId ? { recentId: open.recentId } : {}),
        },
      }),
    );
  } else if (open.botId) {
    window.dispatchEvent(
      new CustomEvent("dash:open-bot", { detail: { botId: open.botId } }),
    );
  }
}

/** A bot's Always allow changed here: its open settings list reloads. */
export function announceChange(botId) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:always-allowed-changed", { detail: { botId } }),
  );
}

/** A bot's settings, where what it may do without asking is listed. */
export function openBotSettings(botId) {
  if (typeof window === "undefined" || !botId) return;
  window.dispatchEvent(
    new CustomEvent("dash:open-bot", { detail: { botId, tab: "settings" } }),
  );
}

/**
 * A job's number (DASH-170), "#42": a click opens that job — through
 * `onOpen` ({ jobId, stepId }), the Jobs page by default.
 */
export const JobNumberLink = ({ job, className = "", onOpen = openPlace }) =>
  jobNumberText(job) ? (
    <button
      type="button"
      data-testid="job-number-link"
      aria-label={`Open job ${jobNumberText(job)}`}
      onClick={() => onOpen({ jobId: job.id, stepId: job.stepId || null })}
      className={`font-mono ${className}`}
    >
      {jobNumberText(job)}
    </button>
  ) : null;
