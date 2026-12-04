import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  FontAwesomeIcon,
  RadioGroup,
  SegmentedControl,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { WorkspaceContext } from "../../../Context/WorkspaceContext";
import { BotAvatar } from "../BotAvatar";
import { ApprovalPreview } from "../ApprovalPreview";
import { whenText } from "./needsYou";
import { useNeedsYou } from "./useNeedsYou";
import { dropBotForm, reopenBotForm } from "../botFormDrafts";
import { activityLog } from "./activityLog";
import { jobIndex, jobNumberText, openJob } from "../../Jobs/jobText";
import {
  canDismiss,
  isDismissed,
  readDismissed,
  withDismissed,
  writeDismissed,
} from "./dismissedNeeds";
import {
  alwaysAllowLine,
  canAlwaysAllow,
  pageReach,
  pageText,
  pathTarget,
  providerFiles,
  savedText,
  webFetchTarget,
} from "../alwaysAllow";

const EMPTY = [];
const RUN_LIMIT = 50;
const SEEN_KEY = "dash:botNotifications:seenAt";
// "Always allowed" cards kept in the panel at once.
const SAVED_KEPT = 3;
// How long the Undo line stays after a dismissal.
const UNDO_MS = 8000;

/** A job's number (DASH-170), "#42": a click opens that job. */
const JobNumberLink = ({ job, className = "" }) =>
  jobNumberText(job) ? (
    <button
      type="button"
      data-testid="job-number-link"
      aria-label={`Open job ${jobNumberText(job)}`}
      onClick={() => openJob(job.id, job.stepId)}
      className={`font-mono ${className}`}
    >
      {jobNumberText(job)}
    </button>
  ) : null;

/** What the Undo line says after dismissing `items`. */
export function dismissedText(items) {
  const list = items || [];
  // Plans and bots waiting for their test stay in Recents.
  const inRecents = (n) => n.kind === "plan" || n.kind === "test";
  const plans = list.filter(inRecents).length;
  if (list.length === 1) {
    const n = list[0];
    return inRecents(n)
      ? `Dismissed “${String(n.title || "").replace(/^A plan is ready: /, "")}”. It's still in Recents.`
      : `Dismissed “${n.title}”. Its run is still in Activity.`;
  }
  const where =
    plans === list.length
      ? "They're still in Recents."
      : plans
        ? "Plans are still in Recents, runs in Activity."
        : "Their runs are still in Activity.";
  return `Cleared ${list.length}. ${where}`;
}

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/** When the user last looked at the panel — a convenience, per device. */
export function readSeenAt() {
  try {
    return Number(window.localStorage.getItem(SEEN_KEY)) || 0;
  } catch (_e) {
    return 0;
  }
}
function writeSeenAt(at) {
  try {
    window.localStorage.setItem(SEEN_KEY, String(at));
  } catch (_e) {
    // private window: NEW just isn't remembered
  }
}

/** Every bot's latest runs, newest first, kept current. */
function useRecentRuns() {
  const [runs, setRuns] = useState(EMPTY);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.listRecentRuns) return undefined;
    let alive = true;
    const load = () =>
      Promise.resolve(b.listRecentRuns(RUN_LIMIT))
        .then((r) => alive && setRuns(Array.isArray(r) ? r : EMPTY))
        .catch(() => {});
    load();
    const ids = [];
    if (b.onStream)
      ids.push(
        b.onStream(({ event } = {}) => {
          const t = event && event.type;
          if (t === "done" || t === "error") load();
        }),
      );
    return () => {
      alive = false;
      for (const id of ids) if (b.removeListener) b.removeListener(id);
    };
  }, []);
  return runs;
}

/**
 * Open a conversation ({ key, recentId? }), a job at its step ({ jobId,
 * stepId }, DASH-166) or, for a lone bot, its page.
 */
function openPlace(open) {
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
function announceChange(botId) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:always-allowed-changed", { detail: { botId } }),
  );
}

/** A bot's settings, where what it may do without asking is listed. */
function openBotSettings(botId) {
  if (typeof window === "undefined" || !botId) return;
  window.dispatchEvent(
    new CustomEvent("dash:open-bot", { detail: { botId, tab: "settings" } }),
  );
}

/**
 * BotNotificationsPanel — the right rail's bot notifications (lead-workspace
 * release 4, frames 22, 27–29): the shown dashboard's lead and Open
 * conversation; Needs you from every dashboard — Allow once / Always allow /
 * Deny (with Undo), Retry or
 * Reconnect answered here, plans opened in their conversation; and Activity
 * for this dashboard or all of them. Stays mounted while collapsed so the
 * rail's dot (and the panel opening by itself) stay live.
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
  const { muted, strong, hairline, selectedBg } = useConfigTokens();
  const { currentTheme } = useContext(ThemeContext) || {};
  const link = `${(currentTheme && currentTheme["text-primary-medium"]) || ""} dr-role-accent`;
  const statusTokens = useStatusTokens();
  const { workspaceData = null, workspaces = EMPTY } =
    useContext(WorkspaceContext) || {};
  const runs = useRecentRuns();
  const [scope, setScope] = useState("here");
  // What's been answered here, for a moment, until the lists catch up.
  const [answered, setAnswered] = useState({});
  const [busy, setBusy] = useState({});
  // A web fetch's Always allow: the whole site or only the page, per ask.
  const [reach, setReach] = useState({});
  // Asks answered with Always allow here: what was saved, with Undo.
  const [saved, setSaved] = useState([]);
  // Cards taken off the list with ×, and the Undo line for the last one.
  const [dismissed, setDismissed] = useState(() => readDismissed());
  const [undoLine, setUndoLine] = useState(null);
  // A bot change confirmed here that couldn't be saved (DASH-42).
  const [changeNote, setChangeNote] = useState(null);
  useEffect(() => {
    if (!undoLine) return undefined;
    const t = setTimeout(() => setUndoLine(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undoLine]);

  // NEW: since the user last looked — read once when the panel opens.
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

  const current =
    workspaceData && workspaceData.id != null ? String(workspaceData.id) : null;
  const dashboards = useMemo(() => {
    const out = {};
    for (const w of workspaces || []) {
      if (w && w.id != null) out[String(w.id)] = w.name || w.label || "";
    }
    return out;
  }, [workspaces]);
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
  const needs = useMemo(
    () => allNeeds.filter((n) => !answered[n.id] && !isDismissed(n, dismissed)),
    [allNeeds, answered, dismissed],
  );
  const log = useMemo(
    () =>
      activityLog({
        runs,
        bots,
        dashboards,
        current,
        scope: current ? scope : "all",
        jobOf: jobsBy.ofRun,
      }),
    [runs, bots, dashboards, current, scope, jobsBy],
  );

  // The rail's dot, and the panel opening by itself for something new.
  const newestAt = needs.reduce((max, n) => Math.max(max, n.at), 0);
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
  // × and Clear all: off the list (not deleted), with Undo.
  const dismiss = (items) => {
    const list = (items || []).filter(canDismiss);
    if (!list.length) return;
    const next = withDismissed(dismissed, list);
    setUndoLine({ text: dismissedText(list), prev: dismissed });
    setDismissed(next);
    writeDismissed(next);
  };
  const undoDismiss = () => {
    if (!undoLine) return;
    setDismissed(undoLine.prev);
    writeDismissed(undoLine.prev);
    setUndoLine(null);
  };
  const dismissable = needs.filter(canDismiss);
  const act = async (item, call, done = true) => {
    setBusy((b) => ({ ...b, [item.id]: true }));
    try {
      await call();
      if (done) setAnswered((a) => ({ ...a, [item.id]: true }));
    } catch (_e) {
      // it stays; the next refresh says how it stands
    } finally {
      setBusy((b) => ({ ...b, [item.id]: false }));
    }
  };
  // Always allow: allowed now and saved for later runs; the card says what.
  const alwaysAllow = (item) =>
    act(item, async () => {
      const scope = reach[item.id] || "site";
      const res = await contacts.approve(item.approvalId, {
        allow: true,
        remember: true,
        ...(webFetchTarget(item.request) || pathTarget(item.request)
          ? { scope }
          : {}),
      });
      if (res && res.remembered) announceChange(item.botId);
      const bot = bots.find((b) => String(b.id) === String(item.botId));
      // The newest few; older ones have been read.
      setSaved((list) =>
        [
          {
            id: item.approvalId,
            request: item.request,
            botName: (bot && bot.name) || "",
            scope,
            // Allowed this once, but not saved: say so.
            failed: !(res && res.remembered),
          },
          ...list,
        ].slice(0, SAVED_KEPT),
      );
    });
  const undo = async (s) => {
    let res = null;
    try {
      res = await contacts.approve(s.id, { undo: true });
    } catch (_e) {
      res = null;
    }
    if (res && res.ok) announceChange(s.request.botId);
    setSaved((list) =>
      res && res.ok
        ? list.filter((x) => x.id !== s.id)
        : list.map((x) => (x.id === s.id ? { ...x, undoFailed: true } : x)),
    );
  };
  // A bot change over MCP (DASH-42): Confirm saves it, Deny drops it.
  const answerChange = (item, allow) =>
    act(item, async () => {
      setChangeNote(null);
      const res = await botsApi().answerWaitingBotChange(item.changeId, allow);
      if (res && res.error) {
        setChangeNote(
          `${item.title.replace(/\?$/, "")} wasn't saved: ${res.message || "Dash couldn't save it."}`,
        );
      }
    });
  const reconnect = (item) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("dash:open-page", {
        detail: { page: "providers", providerName: item.provider || null },
      }),
    );
  };
  const toneOf = (t) =>
    t === "ok"
      ? statusTokens.success.icon
      : t === "bad"
        ? statusTokens.error.icon
        : muted;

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

      {/* Needs you, from every dashboard. */}
      <section
        aria-label="Needs you"
        className="flex flex-col gap-2"
        data-testid="bot-notifications-needs"
      >
        <div className="flex flex-row items-center gap-2">
          <span
            className={`flex-1 text-xs font-semibold uppercase tracking-wider ${statusTokens.warning.icon}`}
          >
            {needs.length ? `Needs you · ${needs.length}` : "Needs you"}
          </span>
          {dismissable.length ? (
            <button
              type="button"
              onClick={() => dismiss(dismissable)}
              className={`text-xs ${link}`}
              data-testid="bot-notifications-clear"
            >
              Clear all
            </button>
          ) : null}
        </div>
        {undoLine ? (
          <div
            role="status"
            className={`flex flex-row items-center gap-2 rounded-xl border px-3 py-2 text-sm ${hairline} ${muted}`}
            data-testid="bot-notifications-undo"
          >
            <span className="flex-1 min-w-0">{undoLine.text}</span>
            <button
              type="button"
              onClick={undoDismiss}
              className={`text-sm ${link}`}
            >
              Undo
            </button>
          </div>
        ) : null}
        {changeNote ? (
          <div
            role="alert"
            className={`rounded-xl border px-3 py-2 text-sm ${hairline} ${statusTokens.error.icon}`}
            data-testid="bot-notifications-change-failed"
          >
            {changeNote}
          </div>
        ) : null}
        {saved.map((s) => (
          <div
            key={s.id}
            className={`flex flex-col gap-2 rounded-xl border p-3 ${hairline} ${selectedBg} dr-role-surface`}
            data-testid="bot-notifications-saved"
          >
            <span className="flex flex-row items-center gap-2">
              <FontAwesomeIcon
                icon={s.failed ? "circle-exclamation" : "circle-check"}
                className={`h-4 w-4 flex-shrink-0 ${
                  s.failed
                    ? statusTokens.warning.icon
                    : statusTokens.success.icon
                }`}
              />
              <span className={`flex-1 text-sm font-semibold ${strong}`}>
                {s.failed ? "Allowed this once" : "Always allowed"}
              </span>
              {s.failed ? null : (
                <button
                  type="button"
                  onClick={() => undo(s)}
                  className={`text-xs ${link}`}
                >
                  Undo
                </button>
              )}
            </span>
            <span className={`text-sm ${muted}`}>
              {s.failed
                ? "Dash couldn't save Always allow, so it will ask again next time."
                : s.undoFailed
                  ? "Dash couldn't undo this — use Ask again in the bot's settings."
                  : savedText(s.request, s.botName, s.scope)}
            </span>
            <span>
              <button
                type="button"
                onClick={() => openBotSettings(s.request.botId)}
                className={`text-xs ${link}`}
              >
                See what it may do without asking ›
              </button>
            </span>
          </div>
        ))}
        {needs.length ? (
          needs.map((n) => (
            <div
              key={n.id}
              className={`flex flex-col gap-2 rounded-xl border p-3 ${
                n.isNew ? statusTokens.warning.accentBorder : hairline
              } ${selectedBg} dr-role-surface`}
              data-testid="bot-notifications-item"
              data-kind={n.kind}
            >
              <span className={`text-xs ${muted}`}>
                {n.job ? (
                  <>
                    <JobNumberLink job={n.job} className={link} />
                    {" · "}
                  </>
                ) : null}
                {n.who}
              </span>
              <span className="flex flex-row items-center gap-2">
                <span
                  className={`flex-1 min-w-0 text-sm font-semibold ${strong}`}
                >
                  {n.title}
                </span>
                {n.where ? (
                  <span
                    className={`flex-shrink-0 rounded-full border px-2 text-xs ${hairline} ${muted}`}
                  >
                    {n.where}
                  </span>
                ) : null}
                {n.isNew ? (
                  <span
                    className={`flex-shrink-0 rounded-full px-1.5 text-xs font-semibold ${statusTokens.warning.solidBg}`}
                  >
                    NEW
                  </span>
                ) : null}
                <span className={`flex-shrink-0 text-xs ${muted}`}>
                  {whenText(n.at)}
                </span>
                {canDismiss(n) ? (
                  <button
                    type="button"
                    aria-label="Dismiss"
                    title="Dismiss"
                    onClick={() => dismiss([n])}
                    className={`flex-shrink-0 flex items-center justify-center h-6 w-6 rounded-md ${muted}`}
                    data-testid="bot-notifications-dismiss"
                  >
                    <FontAwesomeIcon icon="xmark" className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </span>
              {n.kind === "approval" ? (
                <ApprovalPreview request={n.request} />
              ) : null}
              <span
                className={`text-sm ${muted} ${
                  n.kind === "botchange"
                    ? "whitespace-pre-line max-h-48 overflow-y-auto"
                    : ""
                }`}
              >
                {n.text}
              </span>
              {n.convo ? (
                <span className={`text-xs ${muted}`}>{n.convo}</span>
              ) : null}
              {n.kind === "approval" && webFetchTarget(n.request) ? (
                <div className="flex flex-col gap-1">
                  <span
                    className={`text-xs font-semibold uppercase tracking-wider ${muted}`}
                  >
                    Always allow covers
                  </span>
                  <RadioGroup
                    name={`reach-${n.id}`}
                    value={reach[n.id] || "site"}
                    onChange={(v) => setReach((r) => ({ ...r, [n.id]: v }))}
                    options={[
                      {
                        value: "site",
                        label: (
                          <span className="flex flex-col">
                            <span className={strong}>
                              Pages on{" "}
                              {pageText(webFetchTarget(n.request).site)}
                            </span>
                            <span className={`text-xs ${muted}`}>
                              Any page on this site — not other sites
                            </span>
                          </span>
                        ),
                      },
                      {
                        value: "page",
                        label: (
                          <span className="flex flex-col">
                            <span className={strong}>Only this page</span>
                            <span className={`text-xs ${muted}`}>
                              {pageReach(webFetchTarget(n.request).url)}
                            </span>
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              ) : null}
              {n.kind === "approval" && pathTarget(n.request) ? (
                <div className="flex flex-col gap-1">
                  <span
                    className={`text-xs font-semibold uppercase tracking-wider ${muted}`}
                  >
                    Always allow covers
                  </span>
                  <RadioGroup
                    name={`reach-${n.id}`}
                    value={reach[n.id] === "provider" ? "provider" : "site"}
                    onChange={(v) => setReach((r) => ({ ...r, [n.id]: v }))}
                    options={[
                      {
                        value: "site",
                        label: (
                          <span className="flex flex-col">
                            <span className={strong}>
                              {pathTarget(n.request).isFile
                                ? `Only ${pathTarget(n.request).folder}`
                                : `Only in ${pathTarget(n.request).folder}`}
                            </span>
                            <span className={`text-xs ${muted}`}>
                              {pathTarget(n.request).isFile
                                ? "It asks again for any other file."
                                : "It asks again for a file in any other folder."}
                            </span>
                          </span>
                        ),
                      },
                      {
                        value: "provider",
                        label: (
                          <span className="flex flex-col">
                            <span className={strong}>
                              Anywhere in {providerFiles(n.request.serverName)}
                            </span>
                            <span className={`text-xs ${muted}`}>
                              Any folder, new ones included, for each{" "}
                              {n.request.serverName} tool this bot always uses.
                              What {n.request.serverName} can reach is set in
                              its own settings.
                            </span>
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              ) : null}
              <div className="flex flex-row flex-wrap items-center gap-2">
                {n.kind === "approval" ? (
                  <>
                    <Button2
                      size="sm"
                      title="Allow once"
                      disabled={!!busy[n.id]}
                      onClick={() =>
                        act(n, () =>
                          contacts.approve(n.approvalId, { allow: true }),
                        )
                      }
                    />
                    {canAlwaysAllow(n.request) ? (
                      <Button
                        size="sm"
                        title="Always allow"
                        disabled={!!busy[n.id]}
                        onClick={() => alwaysAllow(n)}
                      />
                    ) : null}
                    <Button3
                      size="sm"
                      title="Deny"
                      disabled={!!busy[n.id]}
                      onClick={() =>
                        act(n, () =>
                          contacts.approve(n.approvalId, { allow: false }),
                        )
                      }
                    />
                  </>
                ) : n.kind === "failed" ? (
                  n.reconnect ? (
                    <Button
                      size="sm"
                      title={
                        n.provider ? `Reconnect ${n.provider}` : "Reconnect"
                      }
                      onClick={() => reconnect(n)}
                    />
                  ) : (
                    <Button
                      size="sm"
                      title="Retry"
                      disabled={!!busy[n.id]}
                      onClick={() => act(n, () => botsApi().run(n.botId))}
                    />
                  )
                ) : n.kind === "job" ? (
                  // A job waiting on you (DASH-166): its step on the Jobs
                  // page, where it's answered.
                  <Button
                    size="sm"
                    title={
                      jobNumberText(n.job)
                        ? `Open job ${jobNumberText(n.job)}`
                        : "Open the job"
                    }
                    onClick={() => openPlace(n.open)}
                  />
                ) : n.kind === "test" ? (
                  // Its test is in the conversation's panel (TST-003).
                  <Button
                    size="sm"
                    title="Test it"
                    onClick={() => openPlace(n.open)}
                  />
                ) : n.kind === "botchange" ? (
                  // No passphrase: the user is at Dash (DASH-42).
                  <>
                    <Button2
                      size="sm"
                      title="Confirm"
                      disabled={!!busy[n.id]}
                      onClick={() => answerChange(n, true)}
                    />
                    <Button3
                      size="sm"
                      title="Deny"
                      disabled={!!busy[n.id]}
                      onClick={() => answerChange(n, false)}
                    />
                  </>
                ) : n.kind === "botform" ? (
                  <>
                    <Button
                      size="sm"
                      title="Open its form"
                      onClick={() => reopenBotForm(n.draftId)}
                    />
                    <Button3
                      size="sm"
                      title="Discard"
                      onClick={() => dropBotForm(n.draftId)}
                    />
                  </>
                ) : (
                  <Button
                    size="sm"
                    title="Review in conversation"
                    onClick={() => openPlace(n.open)}
                  />
                )}
                <span className="flex-1" />
                {n.kind !== "plan" &&
                n.kind !== "test" &&
                n.kind !== "job" &&
                n.open ? (
                  <button
                    type="button"
                    onClick={() => openPlace(n.open)}
                    className={`text-xs ${link}`}
                  >
                    Details
                  </button>
                ) : null}
              </div>
              {n.kind === "approval" && canAlwaysAllow(n.request) ? (
                <span className={`text-xs ${muted}`}>
                  {alwaysAllowLine(n.request, reach[n.id] || "site")}
                </span>
              ) : null}
            </div>
          ))
        ) : saved.length ? null : (
          <span
            className={`text-sm ${muted}`}
            data-testid="bot-notifications-quiet"
          >
            Nothing needs you right now.
          </span>
        )}
      </section>

      {/* What the bots did: this dashboard, or every one (frame 29). */}
      <section
        aria-label="Activity"
        className="flex flex-col gap-1 min-h-0"
        data-testid="bot-notifications-activity"
      >
        <div className="flex flex-row items-center gap-2 pb-1">
          <span
            className={`flex-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
          >
            Activity
          </span>
          {current ? (
            <SegmentedControl
              ariaLabel="Show activity from"
              value={scope}
              onChange={setScope}
              options={[
                { value: "here", label: "This dashboard" },
                { value: "all", label: "All" },
              ]}
            />
          ) : null}
        </div>
        {log.length ? (
          log.map((l) => (
            <div
              key={l.id}
              className={`flex flex-row items-start gap-3 border-b py-2 text-sm ${hairline}`}
              data-testid="bot-notifications-log"
            >
              <span className={`w-16 flex-shrink-0 text-xs ${muted}`}>
                {l.time}
              </span>
              <FontAwesomeIcon
                icon="circle"
                className={`h-2 w-2 mt-1 flex-shrink-0 ${toneOf(l.tone)}`}
                aria-hidden="true"
              />
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span>
                  {l.job ? (
                    <>
                      <JobNumberLink job={l.job} className={link} />
                      <span className={muted}>{" · "}</span>
                    </>
                  ) : null}
                  <span className={`font-semibold ${strong}`}>{l.who}</span>{" "}
                  <span className={muted}>{l.text}</span>
                  {l.where ? (
                    <span className={muted}>{` · ${l.where}`}</span>
                  ) : null}
                </span>
                {l.open ? (
                  <button
                    type="button"
                    onClick={() => openPlace(l.open)}
                    className={`self-start text-xs ${link}`}
                  >
                    Open conversation
                  </button>
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <span className={`py-2 text-sm ${muted}`}>
            {scope === "here" && current
              ? "This dashboard's bots haven't run yet."
              : "No bot has run yet."}
          </span>
        )}
      </section>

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
