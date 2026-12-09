import React, { useContext, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  FontAwesomeIcon,
  RadioGroup,
  StatusBadge,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ApprovalPreview } from "../ApprovalPreview";
import { whenText } from "./needsYou";
import { dropBotForm, reopenBotForm } from "../botFormDrafts";
import { jobNumberText } from "../../Jobs/jobText";
import { canDismiss } from "./dismissedNeeds";
import {
  JobNumberLink,
  announceChange,
  botsApi,
  openBotSettings,
  openPlace,
} from "./notificationPlaces";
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

// "Always allowed" cards kept at once.
const SAVED_KEPT = 3;

/** The board's chip on an Inbox card: what kind of thing waits on you. */
export const KIND_CHIP = {
  approval: "Permission",
  plan: "Plan",
  job: "Needs you",
  botchange: "Bot change",
  failed: "Failed",
  test: "Test",
  botform: "Bot form",
};

// The Inbox board's ask card: amber-edged, the kind's chip first.
const ASK_CARD = {
  background: "var(--ask-bg)",
  borderColor: "var(--ask-edge)",
};

/**
 * NeedsYouSection — what needs you, from every dashboard (split from
 * BotNotificationsPanel, DASH-291; lead-workspace release 4): Allow once /
 * Always allow / Deny (with Undo), Retry or Reconnect, a bot change to
 * Confirm or Deny, a bot form to reopen, a job or a plan opened where it's
 * answered; × and Clear all with Undo. The Planner rail's Inbox and the
 * notifications panel both show it.
 *
 * @param {object} list  useNeedsList(): the items shown and dismissing
 * @param {object} contacts  useNeedsYou's contacts (approve)
 * @param {object[]} bots
 * @param {(place) => void} [onOpen]  opens a conversation, a job or a bot
 *   (openPlace); the rail opens a job in its sheet
 */
export const NeedsYouSection = ({
  list,
  contacts,
  bots = [],
  onOpen = openPlace,
}) => {
  const { muted, strong, hairline, selectedBg } = useConfigTokens();
  const { currentTheme } = useContext(ThemeContext) || {};
  const link = `${(currentTheme && currentTheme["text-primary-medium"]) || ""} dr-role-accent`;
  const statusTokens = useStatusTokens();
  const { needs, dismissable, dismiss, undoDismiss, undoLine } = list;
  const [busy, setBusy] = useState({});
  // A web fetch's Always allow: the whole site or only the page, per ask.
  const [reach, setReach] = useState({});
  // Asks answered with Always allow here: what was saved, with Undo.
  const [saved, setSaved] = useState([]);
  // A bot change confirmed here that couldn't be saved (DASH-42).
  const [changeNote, setChangeNote] = useState(null);
  const act = async (item, call, done = true) => {
    setBusy((b) => ({ ...b, [item.id]: true }));
    try {
      await call();
      if (done) list.answered(item.id);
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

  return (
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
                s.failed ? statusTokens.warning.icon : statusTokens.success.icon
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
            className="flex flex-col gap-2 rounded-xl border p-3"
            style={ASK_CARD}
            data-testid="bot-notifications-item"
            data-kind={n.kind}
          >
            <span className="flex flex-row flex-wrap items-center gap-1.5 text-xs dr-role-faint">
              <StatusBadge dot={false} state="warning">
                {KIND_CHIP[n.kind] || "Needs you"}
              </StatusBadge>
              <span>
                {n.who}
                {n.job ? (
                  <>
                    {" · "}
                    <JobNumberLink
                      job={n.job}
                      className={link}
                      onOpen={onOpen}
                    />
                  </>
                ) : null}
              </span>
            </span>
            <span className="flex flex-row items-center gap-2">
              <span className={`flex-1 min-w-0 text-sm ${strong}`}>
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
                            Pages on {pageText(webFetchTarget(n.request).site)}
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
                            What {n.request.serverName} can reach is set in its
                            own settings.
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
                  <Button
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
                    <Button2
                      size="sm"
                      title="Always allow"
                      disabled={!!busy[n.id]}
                      onClick={() => alwaysAllow(n)}
                    />
                  ) : null}
                  <Button3
                    size="sm"
                    danger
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
                    title={n.provider ? `Reconnect ${n.provider}` : "Reconnect"}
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
                  onClick={() => onOpen(n.open)}
                />
              ) : n.kind === "test" ? (
                // Its test is in the conversation's panel (TST-003).
                <Button
                  size="sm"
                  title="Test it"
                  onClick={() => onOpen(n.open)}
                />
              ) : n.kind === "botchange" ? (
                // No passphrase: the user is at Dash (DASH-42).
                <>
                  <Button
                    size="sm"
                    title="Confirm"
                    disabled={!!busy[n.id]}
                    onClick={() => answerChange(n, true)}
                  />
                  <Button3
                    size="sm"
                    danger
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
                  onClick={() => onOpen(n.open)}
                />
              )}
              <span className="flex-1" />
              {n.kind !== "plan" &&
              n.kind !== "test" &&
              n.kind !== "job" &&
              n.open ? (
                <button
                  type="button"
                  onClick={() => onOpen(n.open)}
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
  );
};

export default NeedsYouSection;
