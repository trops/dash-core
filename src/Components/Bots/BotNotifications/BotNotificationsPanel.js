import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Button2, FontAwesomeIcon, ThemeContext } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { WorkspaceContext } from "../../../Context/WorkspaceContext";
import { BotAvatar } from "../BotAvatar";
import { useNeedsYou } from "./useNeedsYou";
import { jobIndex } from "../../Jobs/jobText";
import { useNeedsList } from "./useNeedsList";
import { useRecentRuns } from "./useRecentRuns";
import { NeedsYouSection } from "./NeedsYouSection";
import { ActivitySection } from "./ActivitySection";
import { openPlace } from "./notificationPlaces";

export { dismissedText } from "./useNeedsList";

const EMPTY = [];
const SEEN_KEY = "dash:botNotifications:seenAt";

/** When the user last looked at the panel — a convenience, per device. */
export function readSeenAt() {
  try {
    return Number(window.localStorage.getItem(SEEN_KEY)) || 0;
  } catch (_e) {
    return 0;
  }
}
export function writeSeenAt(at) {
  try {
    window.localStorage.setItem(SEEN_KEY, String(at));
  } catch (_e) {
    // private window: NEW just isn't remembered
  }
}

/**
 * NEW: since the user last looked — read when it's opened, written when
 * it's closed (or goes away open). Shared by the panel and the Planner
 * rail's Inbox (DASH-291).
 */
export function useSeenAt(collapsed) {
  const [seenAt, setSeenAt] = useState(() => readSeenAt());
  const wasCollapsed = useRef(collapsed);
  useEffect(() => {
    if (wasCollapsed.current && !collapsed) setSeenAt(readSeenAt());
    if (!wasCollapsed.current && collapsed) writeSeenAt(Date.now());
    wasCollapsed.current = collapsed;
  }, [collapsed]);
  useEffect(
    () => () => {
      if (!wasCollapsed.current) writeSeenAt(Date.now());
    },
    [],
  );
  return seenAt;
}

/** The dashboards' names by id: { "3": "Probe" }. */
export function dashboardNames(workspaces) {
  const out = {};
  for (const w of workspaces || []) {
    if (w && w.id != null) out[String(w.id)] = w.name || w.label || "";
  }
  return out;
}

/**
 * BotNotificationsPanel — the right rail's bot notifications (lead-workspace
 * release 4, frames 22, 27–29): the shown dashboard's lead and Open
 * conversation; Needs you from every dashboard (NeedsYouSection) — Allow
 * once / Always allow / Deny (with Undo), Retry or Reconnect answered here,
 * plans opened in their conversation; and Activity (ActivitySection) for
 * this dashboard or all of them. Stays mounted while collapsed so the
 * rail's dot (and the panel opening by itself) stay live.
 *
 * The Planner rail (DASH-291) shows the same sections in its Inbox and
 * History tabs.
 *
 * @param {boolean} collapsed
 * @param {() => void} onClose
 * @param {({ count, newestAt }) => void} onNeedsChange  for the rail
 * @param {{ botId }|null} openRequest  a clicked OS notification
 */
export const BotNotificationsPanel = ({
  collapsed = false,
  onClose = null,
  onNeedsChange = null,
  openRequest = null,
}) => {
  const { muted, strong } = useConfigTokens();
  const { currentTheme } = useContext(ThemeContext) || {};
  const link = `${(currentTheme && currentTheme["text-primary-medium"]) || ""} dr-role-accent`;
  const { workspaceData = null, workspaces = EMPTY } =
    useContext(WorkspaceContext) || {};
  const runs = useRecentRuns();
  const seenAt = useSeenAt(collapsed);
  const current =
    workspaceData && workspaceData.id != null ? String(workspaceData.id) : null;
  const dashboards = useMemo(() => dashboardNames(workspaces), [workspaces]);
  // One source with the Jobs panel (DASH-166).
  const {
    needs: allNeeds,
    contacts,
    bots,
    leads,
    recentJobs,
  } = useNeedsYou({
    current,
    dashboards,
    seenAt,
  });
  const jobsBy = useMemo(() => jobIndex(recentJobs), [recentJobs]);
  const list = useNeedsList(allNeeds);
  const { needs, newestAt } = list;

  // The rail's dot, and the panel opening by itself for something new.
  useEffect(() => {
    if (onNeedsChange) onNeedsChange({ count: needs.length, newestAt });
  }, [needs.length, newestAt, onNeedsChange]);

  // A clicked OS notification about a bot: its conversation or page.
  const handled = useRef(null);
  useEffect(() => {
    if (!openRequest || !openRequest.botId || handled.current === openRequest)
      return;
    handled.current = openRequest;
    const it = needs.find((n) => String(n.botId) === String(openRequest.botId));
    openPlace(it ? it.open : { botId: openRequest.botId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  if (collapsed) return null;

  const lead = current
    ? (leads || []).find((l) => String(l.dashboardId) === current) || null
    : null;

  return (
    <aside
      aria-label="Bot notifications"
      className="flex flex-col gap-4 h-full min-h-0 overflow-y-auto p-4"
      data-testid="bot-notifications"
    >
      {/* Who to talk to about this dashboard's bots (frame 22). */}
      <div className="flex flex-row items-center gap-3">
        {lead ? (
          <BotAvatar bot={{ id: lead.botId, name: lead.leadName }} />
        ) : null}
        <span className="flex-1 min-w-0 flex flex-col">
          <span className={`text-sm font-semibold truncate ${strong}`}>
            {lead ? lead.leadName : "Bot notifications"}
          </span>
          <span className={`text-xs ${muted}`}>
            {lead
              ? "Your contact for this dashboard's bots"
              : "From every dashboard"}
          </span>
        </span>
        {onClose ? (
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className={`flex items-center justify-center h-8 w-8 rounded-lg ${muted}`}
          >
            <FontAwesomeIcon icon="xmark" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {lead ? (
        <Button2
          title={`Open conversation with ${lead.leadName}`}
          onClick={() => openPlace({ key: `lead:${lead.botId}` })}
        />
      ) : null}

      <NeedsYouSection list={list} contacts={contacts} bots={bots} />

      <ActivitySection
        runs={runs}
        bots={bots}
        dashboards={dashboards}
        current={current}
        jobsBy={jobsBy}
      />

      <span
        className={`mt-auto flex flex-row items-center gap-1 text-xs ${muted}`}
      >
        <span>
          Bot settings are on the{" "}
          <button
            type="button"
            onClick={() =>
              typeof window !== "undefined" &&
              window.dispatchEvent(
                new CustomEvent("dash:open-page", { detail: { page: "bots" } }),
              )
            }
            className={`text-xs ${link}`}
          >
            Bots page
          </button>
          .
        </span>
      </span>
    </aside>
  );
};

export default BotNotificationsPanel;
