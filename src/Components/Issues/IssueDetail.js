import React, { useContext, useState } from "react";
import { Button, Button2, ButtonIcon3, SectionLabel } from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection, OverflowMenu } from "../AppPages/ManageLayout";
import { HeaderIcon } from "../AppPages/FolderDetail";
import { MuteButton, RawToggle, useRetryWidget } from "./IssueParts";
import { IssueModelChoice } from "./IssueModelChoice";
import {
  argsText,
  assetName,
  callText,
  errorText,
  firstLineClipped,
  happenedText,
  midSentence,
  isSignInIssue,
  mutedCountText,
  mutedSinceText,
  rawErrorText,
  whenLongText,
  whereKicker,
} from "./issueText";
import {
  fixWithAi,
  openBot,
  openProvider,
  openWidgetDashboard,
  providerOf,
  reconnectProvider,
  resolveIssue,
  signsInWithCommand,
  unmuteIssue,
} from "./issueActions";

const norm = (s) =>
  String(s || "")
    .replace(/\s+/g, " ")
    .replace(/[.…\s]+$/, "")
    .trim();

/**
 * The headline and the Error line, saying the message once: a bot warning's
 * title is often "<bot>: <the message>" — then the title is clipped to its
 * first line and the full message shows once, as the error (or not at all
 * when the title already says all of it).
 * → { title, error }
 */
export function headlineOf(issue) {
  if (!issue) return { title: "", error: "" };
  const title = String(issue.title || "");
  const message = String(issue.message || "");
  if (!message) return { title, error: "" };
  const name = assetName(issue);
  const rest = norm(
    title.startsWith(`${name}: `) ? title.slice(name.length + 2) : title,
  );
  const msg = norm(message);
  const repeats = !!rest && (msg === rest || msg.startsWith(rest));
  if (!repeats) return { title, error: message };
  if (msg === rest && title.length <= 120) return { title, error: "" };
  return { title: firstLineClipped(title, 90), error: message };
}

const lowerFirst = (s) =>
  s ? `${s.charAt(0).toLowerCase()}${s.slice(1)}` : "";

/**
 * What happened, in plain words: a retired model's message, else the likely
 * cause, and what the widget showed; for a failed call with neither, what
 * it tried.
 */
export function whatHappenedLines(issue) {
  if (!issue) return [];
  const a = issue.asset || {};
  const out = [];
  if (issue.cause === "model") out.push(issue.message);
  else if (issue.hint) out.push(issue.hint);
  if (issue.shown && a.kind === "widget") {
    out.push(`The widget showed "${issue.shown}"`);
  }
  if (!out.length && !issue.call) {
    // A bot or provider issue with no likely cause: the error's first line.
    const { error } = headlineOf(issue);
    if (error) out.push(firstLineClipped(error, 160));
  }
  if (!out.length && issue.call && issue.call.tool) {
    const from = issue.call.provider ? ` from ${issue.call.provider}` : "";
    out.push(
      `${assetName(issue)} asked for ${issue.call.tool}${from}, and it failed.`,
    );
  }
  return out.filter(Boolean);
}

/** The error, as it came back: the call and its message, what it was asked with. */
export function errorLines(issue) {
  if (!issue || issue.cause === "model") return [];
  if (issue.call) {
    const call = callText(issue.call);
    const err = errorText(issue);
    const asked = argsText(issue.call.args);
    return [
      call && err ? `${call}: ${err}` : err || call,
      asked ? `Asked with ${asked}` : "",
    ].filter(Boolean);
  }
  const { error } = headlineOf(issue);
  return error ? [error] : [];
}

/**
 * IssueDetail — one issue on Settings › Issues (DASH-303, the mockup): a
 * header (an alert tile, "Issue · <where>", the title, Mark resolved and a
 * Mute icon — Unmute when muted), then flat sections:
 *
 *   What happened   plain words, when and how often (and since it was muted)
 *   Fix it          the quickest fix first, as the primary button: Reconnect
 *                   / Sign in, Open <provider>, Retry the call, Open the
 *                   widget / bot, Fix with AI; a retired model's choice
 *   Error           the call and its message, in mono; Show raw
 */
export const IssueDetail = ({
  issue,
  dashApi = null,
  workspaces = [],
  onOpenWorkspace = null,
  onUnmuted = null,
  now = new Date(),
}) => {
  const { muted } = useConfigTokens();
  const app = useContext(AppContext) || {};
  const providers = app.providers || {};
  const api = dashApi || app.dashApi || null;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const { retry, note: retryNote } = useRetryWidget(issue, {
    workspaces,
    onOpen: onOpenWorkspace,
  });
  if (!issue) return null;
  const a = issue.asset || {};
  const kind = a.kind;
  const providerName = providerOf(issue);
  const provider = providerName ? providers[providerName] : null;
  const isMcp = !!(provider && provider.providerClass === "mcp");
  // Reconnect only when the provider is what failed — not when a tool call
  // failed on what it was given (a bad address, a missing note).
  const providerAtFault =
    kind === "provider" ||
    !!(issue.related && issue.related.provider) ||
    !!(issue.call && issue.call.tool === "connect") ||
    ["start", "sign-in", "provider"].includes(issue.cause);
  const signIn = kind === "provider" && isSignInIssue(issue);
  // Sign in with its own command; without one (OAuth), Reconnect asks for
  // the sign-in again.
  const signInHere = signIn && signsInWithCommand(provider);
  const open = issue.status === "open";
  const isMuted = issue.status === "muted";
  const { title } = headlineOf(issue);

  const reconnect = async () => {
    setBusy(true);
    setNote("");
    const res = await reconnectProvider(api, providerName, provider);
    setBusy(false);
    setNote(
      res.ok
        ? `${providerName} started again.`
        : `${providerName} didn't start: ${res.message}`,
    );
  };

  // The fixes, quickest first: the first is the primary button.
  const openProviderFix =
    providerName && !isMcp
      ? {
          key: "provider",
          title: `Open ${providerName}`,
          onClick: () => openProvider(providerName),
        }
      : null;
  const fixes = [
    isMcp && providerAtFault
      ? signInHere
        ? {
            key: "sign-in",
            title: `Sign in to ${providerName}`,
            onClick: () => openProvider(providerName),
          }
        : {
            key: "reconnect",
            title: busy ? "Reconnecting…" : `Reconnect ${providerName}`,
            disabled: busy,
            onClick: reconnect,
          }
      : null,
    providerAtFault ? openProviderFix : null,
    kind === "widget"
      ? { key: "retry", title: "Retry the call", onClick: () => retry() }
      : null,
    kind === "widget" && a.workspaceId != null
      ? {
          key: "widget",
          title: "Open the widget",
          onClick: () =>
            openWidgetDashboard(issue, { workspaces, onOpen: onOpenWorkspace }),
        }
      : null,
    kind === "bot" && a.botId
      ? { key: "bot", title: "Open the bot", onClick: () => openBot(issue) }
      : null,
    providerAtFault ? null : openProviderFix,
    issue.cause === "model"
      ? null
      : { key: "ai", title: "Fix with AI", onClick: () => fixWithAi(issue) },
  ].filter(Boolean);

  const what = whatHappenedLines(issue);
  const errors = errorLines(issue);
  const raw = issue.cause === "model" ? "" : rawErrorText(issue);
  const resolvedAt = midSentence(whenLongText(issue.resolvedAt, now));

  return (
    <div data-testid="issue-detail" className="flex flex-col min-w-0">
      <div
        className="flex flex-row items-center gap-3 pb-4 min-w-0"
        data-testid="issue-header"
      >
        <HeaderIcon icon="triangle-exclamation" />
        <div className="flex-1 min-w-0 flex flex-col">
          <SectionLabel text={`Issue · ${whereKicker(issue)}`} />
          <h1 className="text-xl font-semibold truncate" title={title}>
            {title}
          </h1>
        </div>
        {open ? (
          <Button2
            title="Mark resolved"
            size="sm"
            onClick={() => resolveIssue(issue)}
          />
        ) : null}
        {open ? <MuteButton issue={issue} icon /> : null}
        {isMuted ? (
          <ButtonIcon3
            icon="bell"
            variant="outline"
            ariaLabel="Unmute"
            tooltip="Unmute"
            onClick={async () => {
              const where = await unmuteIssue(issue);
              if (where && onUnmuted) onUnmuted(issue, where);
            }}
          />
        ) : null}
      </div>

      <DetailSection title="What happened" testId="issue-what">
        {what.length ? (
          <div className="flex flex-col gap-1 text-sm">
            {what.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        ) : null}
        <span className={`text-xs ${muted}`}>{happenedText(issue, now)}</span>
        {issue.status === "resolved" && resolvedAt ? (
          <span
            className={`text-xs ${muted}`}
          >{`Resolved ${resolvedAt}.`}</span>
        ) : null}
        {isMuted ? (
          <span
            data-testid="issue-muted"
            className={`flex flex-col gap-0.5 text-xs ${muted}`}
          >
            <span>{`${mutedSinceText(issue, now)}: ${lowerFirst(
              mutedCountText(issue),
            )}`}</span>
            <span>
              It doesn&apos;t show on cards, in the menu count or in Open.
            </span>
          </span>
        ) : null}
      </DetailSection>

      <DetailSection title="Fix it" testId="issue-fix">
        {issue.cause === "model" && kind === "bot" && open ? (
          // Its model was retired: what it uses from now on (saving resolves it).
          <IssueModelChoice issue={issue} onSaved={() => resolveIssue(issue)} />
        ) : null}
        {fixes.length ? (
          <div className="flex flex-row flex-wrap items-center gap-2">
            {/* The primary fix and two more as buttons (the mockup's three);
                any others behind ···. */}
            {fixes
              .slice(0, 3)
              .map((f, i) =>
                i === 0 && issue.cause !== "model" ? (
                  <Button
                    key={f.key}
                    title={f.title}
                    size="sm"
                    disabled={!!f.disabled}
                    onClick={f.onClick}
                  />
                ) : (
                  <Button2
                    key={f.key}
                    title={f.title}
                    size="sm"
                    disabled={!!f.disabled}
                    onClick={f.onClick}
                  />
                ),
              )}
            {fixes.length > 3 ? (
              <OverflowMenu
                quiet
                ariaLabel="More fixes"
                items={fixes.slice(3).map((f) => ({
                  label: f.title,
                  onClick: f.onClick,
                }))}
              />
            ) : null}
          </div>
        ) : null}
        {note || retryNote ? (
          <span role="status" className={`text-sm ${muted}`}>
            {note || retryNote}
          </span>
        ) : null}
      </DetailSection>

      {errors.length ? (
        <DetailSection title="Error" testId="issue-error">
          <div
            className={`font-mono text-xs whitespace-pre-line break-words ${muted}`}
          >
            {errors.join("\n")}
          </div>
          {raw ? <RawToggle raw={raw} /> : null}
        </DetailSection>
      ) : null}
    </div>
  );
};

export default IssueDetail;
