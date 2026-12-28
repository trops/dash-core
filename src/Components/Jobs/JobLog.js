/**
 * JobLog — a job step's live activity and its checks (DASH-150, DASH-168),
 * built from the Build log's pieces (LeadWorkspace/BuildLogRows):
 *
 *   ActivityFeed  the step's time-stamped feed: what its bot was told, each
 *                 file it read, each edit with its change, each command with
 *                 its output, what was refused, then its checks running —
 *                 following live (scroll up to pause), Show everything, Copy
 *   CheckList     every check of the try from the start, each with the same
 *                 mark (✓ passed, ✕ failed, spinner running with its time,
 *                 ○ waiting), the running one's output streaming
 *   OutputBox     a long output, its last lines first, Show all and Copy
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon, useStatusTokens } from "@trops/dash-react";
import {
  StepMark,
  useLogTones,
  useRowToggle,
} from "../LeadWorkspace/BuildLogRows";
import { failedThenText } from "../Goals/JobCheckRows";
import { useStepLog } from "../../hooks/useJobs";
import { Pictures } from "../Goals/Pictures";
import { openJob } from "./jobText";
import { TextLink } from "../LeadWorkspace/WidgetWizard/TextLink";
import {
  checkList,
  checkOutputs,
  failureLines,
  feedLines,
  foldChecks,
  logText,
  reviewLines,
  tailLines,
  toolCount,
} from "./jobLogView";

/**
 * Copy text to the clipboard; resolves to whether it worked (DASH-183).
 * The app's own clipboard first (mainApi.clipboard: Electron's, which needs
 * no permission — navigator.clipboard is refused by the app's permission
 * handler, so Copy log copied nothing), then the browser's, then a hidden
 * text box and the copy command.
 */
export async function copyText(text) {
  const t = String(text == null ? "" : text);
  try {
    const app =
      typeof window !== "undefined" && window.mainApi
        ? window.mainApi.clipboard
        : null;
    if (app && typeof app.writeText === "function") {
      if ((await app.writeText(t)) !== false) return true;
    }
  } catch (_e) {
    // Try the next way.
  }
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch (_e) {
    // Not allowed here: try the next way.
  }
  return copyWithCommand(t);
}

/** The old way: select the text in a hidden box and copy it. */
function copyWithCommand(t) {
  if (typeof document === "undefined" || !document.body) return false;
  const box = document.createElement("textarea");
  box.value = t;
  box.setAttribute("readonly", "");
  box.style.position = "fixed";
  box.style.top = "-1000px";
  box.style.opacity = "0";
  document.body.appendChild(box);
  try {
    box.focus();
    box.select();
    return typeof document.execCommand === "function"
      ? !!document.execCommand("copy")
      : false;
  } catch (_e) {
    return false;
  } finally {
    document.body.removeChild(box);
  }
}

/** A Copy link that says Copied for a moment (or that it couldn't). */
export const CopyLink = ({ text, title = "Copy" }) => {
  const [done, setDone] = useState(null);
  useEffect(() => {
    if (done === null) return undefined;
    const t = setTimeout(() => setDone(null), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <TextLink
      title={
        done === true ? "Copied" : done === false ? "Couldn't copy" : title
      }
      onClick={async () => {
        // `text` may be a function, and its text may need reading first.
        setDone(
          await copyText(typeof text === "function" ? await text() : text),
        );
      }}
    />
  );
};

/**
 * A command's or a check's output: its last `lines` lines, or all of it
 * on Show all (scrolls inside its box), with Copy. `live`: it's still
 * printing — the newest lines show as they come.
 */
export const OutputBox = ({
  text,
  lines = 6,
  live = false,
  open: startOpen = false,
  testId = "job-log-output",
}) => {
  const { muted, strong, hairline, fieldBg } = useLogTones();
  const status = useStatusTokens();
  const [all, setAll] = useState(startOpen);
  if (!text) return null;
  const tail = tailLines(text, lines);
  const more =
    String(text)
      .split("\n")
      .filter((l) => l.trim()).length > tail.length;
  // A long output's failure lines first (DASH-183), when its last lines
  // don't already show them all.
  const fails =
    more && !all && !live
      ? failureLines(text).filter((f) => !tail.includes(f))
      : [];
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      {fails.length ? (
        <pre
          data-testid={`${testId}-failures`}
          className={`p-2 rounded-md border text-xs font-mono whitespace-pre-wrap break-words ${hairline} ${fieldBg}`}
        >
          <span className={`block ${muted}`}>
            {fails.length === 1
              ? "1 line marks a failure:"
              : `${fails.length} lines mark a failure:`}
          </span>
          {fails.map((f, i) => (
            <span key={i} className={`block ${status.error.text}`}>
              {f}
            </span>
          ))}
        </pre>
      ) : null}
      <pre
        data-testid={`${testId}-text`}
        className={`p-2 rounded-md border text-xs font-mono whitespace-pre-wrap break-words overflow-auto ${all ? "max-h-96" : ""} ${hairline} ${fieldBg} ${live ? strong : muted}`}
      >
        {all ? String(text).replace(/\s+$/, "") : tail.join("\n")}
      </pre>
      <span className="flex flex-row flex-wrap gap-3">
        {more ? (
          <TextLink
            title={all ? "Show less" : "Show all"}
            onClick={() => setAll(!all)}
          />
        ) : null}
        <CopyLink text={text} />
      </span>
    </div>
  );
};

/** An edit's change: its lines, + and − marked in the status colours. */
const DiffBox = ({ diff }) => {
  const { hairline, fieldBg, muted } = useLogTones();
  const status = useStatusTokens();
  return (
    <pre
      data-testid="job-log-diff"
      className={`p-2 rounded-md border text-xs font-mono whitespace-pre-wrap break-words max-h-80 overflow-auto ${hairline} ${fieldBg}`}
    >
      {diff.slice(0, 400).map((d, i) => (
        <span
          key={i}
          className={`block ${d.sign === "+" ? status.success.text : d.sign === "-" ? status.error.text : muted}`}
        >
          {`${d.sign === "-" ? "−" : d.sign} ${d.text}`}
        </span>
      ))}
      {diff.length > 400 ? (
        <span
          className={`block ${muted}`}
        >{`… ${diff.length - 400} more lines`}</span>
      ) : null}
    </pre>
  );
};

/** One line of the feed, with what opens under it. */
export const FeedLine = ({ line: l, newest, live, brief = false }) => {
  const { muted, strong, tone } = useLogTones();
  const status = useStatusTokens();
  const [open, setOpen] = useState(false);
  const color =
    l.tone === "bad"
      ? status.error.text
      : l.tone === "warn"
        ? status.warning.text
        : l.tone === "ok"
          ? status.success.text
          : newest && live
            ? strong
            : muted;
  const opener = l.skipped
    ? null
    : {
        told: "see what it was told",
        said: "show all it said",
        edit: "show change",
      }[l.kind];
  const hasOutput = !!l.output && ["command", "check", "tool"].includes(l.kind);
  return (
    <li
      className="flex flex-col gap-1 min-w-0"
      data-testid="job-log-line"
      data-kind={l.kind}
      data-tone={l.tone || undefined}
    >
      <span
        className={`font-mono text-xs ${brief ? "block truncate" : "break-words"} ${color}`}
        title={brief ? l.text : undefined}
      >
        {l.running && live ? (
          <FontAwesomeIcon
            icon="circle-notch"
            spin
            className={`mr-1 ${tone.running}`}
          />
        ) : null}
        {l.time ? `${l.time} · ` : ""}
        {l.text}
        {l.lines ? (
          <span className={muted}>{` (${l.lines} lines)`}</span>
        ) : null}
        {l.kind === "edit" ? (
          <>
            {" "}
            <span className={status.success.text}>{`+${l.plus}`}</span>{" "}
            <span className={status.error.text}>{`−${l.minus}`}</span>
          </>
        ) : null}
        {l.kind === "tool" && l.ok === false ? (
          <span className={status.error.text}> · failed</span>
        ) : null}
        {l.skipped ? (
          <span className={muted} data-testid="job-log-skipped">
            {" · skipped in this self-test"}
          </span>
        ) : null}
        {!brief && opener && (l.detail || (l.diff && l.diff.length)) ? (
          <>
            <span className={muted}> · </span>
            <TextLink
              title={open ? "hide" : opener}
              onClick={() => setOpen(!open)}
            />
          </>
        ) : null}
      </span>
      {l.skipped && !brief ? (
        <span
          className={`text-xs pl-4 ${muted}`}
          data-testid="job-log-skip-note"
        >
          {l.skipNote}
          {l.detail ? (
            <>
              {" · "}
              <TextLink
                title={open ? "hide" : "see what it was told"}
                onClick={() => setOpen(!open)}
              />
            </>
          ) : null}
        </span>
      ) : null}
      {open && l.skipped && l.detail ? (
        <OutputBox text={l.detail} lines={40} open testId="job-log-detail" />
      ) : null}
      {!brief && l.kind === "refused" && l.detail ? (
        <span className={`text-xs pl-4 ${muted}`}>{l.detail}</span>
      ) : null}
      {open && l.kind === "edit" ? <DiffBox diff={l.diff} /> : null}
      {open && (l.kind === "told" || l.kind === "said") ? (
        <OutputBox text={l.detail} lines={40} open testId="job-log-detail" />
      ) : null}
      {hasOutput && !brief ? (
        l.running ? (
          <OutputBox text={l.output} lines={5} live={live} />
        ) : (
          <FoldedOutput line={l} />
        )
      ) : null}
    </li>
  );
};

/** A finished command's or check's output, behind Show output. */
const FoldedOutput = ({ line: l }) => {
  const { muted } = useLogTones();
  const [open, setOpen] = useState(l.tone === "bad");
  return (
    <span className="flex flex-col gap-1 pl-4">
      <span className="flex flex-row gap-2 items-baseline">
        <TextLink
          title={open ? "Hide output" : "Show output"}
          onClick={() => setOpen(!open)}
        />
        {l.exitCode !== undefined && l.exitCode !== null ? (
          <span className={`text-xs ${muted}`}>{`exit ${l.exitCode}`}</span>
        ) : null}
      </span>
      {open ? <OutputBox text={l.output} lines={12} /> : null}
    </span>
  );
};

/** At the bottom of what's shown, within a few pixels. */
const atBottom = (el) =>
  !el || el.scrollHeight - el.scrollTop - el.clientHeight < 24;

/**
 * A job step's activity feed (DASH-168): its log as time-stamped lines,
 * the newest highlighted while it runs. It follows the newest line until
 * the user scrolls up (paused), and again once they scroll back down.
 * Shows the last `recent` lines until Show everything.
 *
 * @param {{ events: object[], cut?: boolean, live?: boolean, who?: string,
 *           recent?: number }} props
 */
export const ActivityFeed = ({
  events = [],
  cut = false,
  live = false,
  who = "",
  recent = 12,
  lines: given = null,
  // The rail's Jobs panel (DASH-177): its newest `recent` lines, one line
  // each, no output, no scroll box of its own (the job page has the rest).
  brief = false,
  // What Copy log copies, when it's more than the lines shown (the Jobs
  // screen's step log shows what it was told apart, DASH-339).
  copyLines = null,
}) => {
  const { muted, hairline } = useLogTones();
  const lines = useMemo(() => given || feedLines(events), [given, events]);
  const [all, setAll] = useState(false);
  const [follow, setFollow] = useState(true);
  const box = useRef(null);
  const shown = all ? lines : lines.slice(-recent);
  useEffect(() => {
    const el = box.current;
    if (el && follow && live) el.scrollTop = el.scrollHeight;
  }, [lines, follow, live, all]);
  if (!lines.length) {
    const empty = (
      <span className={`text-xs ${muted}`} data-testid="job-log-empty">
        {live ? "Starting…" : "No activity was kept for this step."}
      </span>
    );
    if (!(copyLines && copyLines.length)) return empty;
    return (
      <span className="flex flex-row flex-wrap items-center gap-3 text-xs">
        {empty}
        <CopyLink title="Copy log" text={() => logText(copyLines)} />
      </span>
    );
  }
  const calls = toolCount(lines);
  if (brief) {
    return (
      <ol
        aria-label={who ? `${who}'s activity` : "Activity"}
        className={`flex flex-col gap-1 border-l-2 pl-3 min-w-0 ${hairline}`}
        data-testid="job-log"
        data-brief="true"
      >
        {shown.map((l, i) => (
          <FeedLine
            key={l.n || i}
            line={l}
            newest={i === shown.length - 1}
            live={live}
            brief
          />
        ))}
      </ol>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="job-log">
      <ol
        ref={box}
        aria-label={who ? `${who}'s activity` : "Activity"}
        onScroll={(e) => setFollow(atBottom(e.currentTarget))}
        className={`flex flex-col gap-1 border-l-2 pl-3 max-h-96 overflow-auto ${hairline}`}
      >
        {shown.map((l, i) => (
          <FeedLine
            key={l.n || i}
            line={l}
            newest={i === shown.length - 1}
            live={live}
          />
        ))}
      </ol>
      <span className="flex flex-row flex-wrap items-center gap-3 text-xs">
        {live ? (
          <span className={muted} data-testid="job-log-follow">
            {follow
              ? "Following live · scroll up to pause"
              : "Paused · scroll down to follow"}
          </span>
        ) : null}
        {lines.length > shown.length || all ? (
          <TextLink
            title={
              all
                ? "Show the newest only"
                : `Show everything (${calls === 1 ? "1 tool call" : `${calls} tool calls`})`
            }
            onClick={() => setAll(!all)}
          />
        ) : null}
        <CopyLink title="Copy log" text={() => logText(copyLines || lines)} />
        {cut ? (
          <span className={muted}>
            The log got too long: later output wasn't kept.
          </span>
        ) : null}
      </span>
    </div>
  );
};

/** What a fail led to: "Coder was told what failed and tried again." */
const thenText = (then, botName) =>
  then ? failedThenText({ type: "failed", then }, botName) : "";

/** One check's row: its mark, name, what it said, its time. */
const CheckRow = ({
  row: r,
  outputs,
  round,
  live,
  botName,
  review = [],
  brief = false,
}) => {
  const { muted, strong, tone, hairline } = useLogTones();
  const status = useStatusTokens();
  const [open, setOpen] = useState(false);
  const full = outputs[`${r.id}:${round}`] || r.output || "";
  const sub = r.group
    ? r.names
    : r.state === "done" && r.reviewer && r.said
      ? `${r.reviewer}: "${r.said}"`
      : r.state === "bad"
        ? r.reason
        : "";
  // The whole line opens and folds it (DASH-178): a group's checks, or a
  // finished check's output (a failed one's is always shown).
  const canOpen =
    !brief &&
    (!!r.group || (r.state !== "running" && r.state !== "bad" && !!full));
  const toggle = useRowToggle(canOpen ? () => setOpen(!open) : null, open);
  return (
    <div
      className="flex flex-col gap-1"
      data-testid={`check-row-${r.id}`}
      data-state={r.state}
    >
      <div
        className={`flex flex-row items-start gap-2 rounded-md ${toggle.hoverClass}`}
        data-testid="check-line"
        {...toggle.props}
      >
        <StepMark state={r.state} tone={tone} ring={hairline} size="sm" />
        <span
          className={`flex-1 min-w-0 text-xs ${r.state === "waiting" || r.state === "next" ? muted : strong}`}
        >
          {r.group ? (
            <span className="text-left font-semibold">
              {r.name}
              <FontAwesomeIcon
                icon={open ? "chevron-down" : "chevron-right"}
                className={`ml-2 ${muted}`}
              />
            </span>
          ) : (
            <span className="font-semibold">{r.name}</span>
          )}
          {sub ? (
            <span className={r.state === "bad" ? status.error.text : muted}>
              {` · ${sub}`}
            </span>
          ) : null}
        </span>
        <span
          className={`text-xs font-mono flex-shrink-0 ${r.state === "bad" ? status.error.text : r.state === "you" ? status.warning.text : muted}`}
          data-testid="check-row-side"
        >
          {r.side}
        </span>
      </div>
      {brief ? null : (
        <div className="pl-6 flex flex-col gap-1">
          {r.state === "bad" && thenText(r.then, botName) ? (
            <span className={`text-xs ${muted}`} data-testid="check-then">
              {thenText(r.then, botName)}
            </span>
          ) : null}
          {r.group && open
            ? r.group.map((g) => (
                <CheckRow
                  key={g.id}
                  row={g}
                  outputs={outputs}
                  round={round}
                  live={live}
                  botName={botName}
                />
              ))
            : null}
          <Pictures pictures={r.pictures} title={r.name} size="sm" />
          {r.state === "running" && full ? (
            <OutputBox text={full} lines={5} live testId="check-live-output" />
          ) : null}
          {r.state === "running" && r.kind === "bot" && review.length ? (
            // A reviewer's check: its run, as it goes.
            <ActivityFeed lines={review} live={live} recent={5} />
          ) : null}
          {r.state === "running" && !full && live && r.kind !== "bot" ? (
            <span className={`text-xs ${muted}`}>
              Its output shows here as it runs.
            </span>
          ) : null}
          {!r.group && r.state !== "running" && full ? (
            open || r.state === "bad" ? (
              <>
                <OutputBox
                  text={full}
                  lines={r.state === "bad" ? 12 : 6}
                  testId="check-full-output"
                />
                {r.state !== "bad" ? (
                  <span>
                    <TextLink
                      title="Hide its output"
                      onClick={() => setOpen(false)}
                    />
                  </span>
                ) : null}
              </>
            ) : (
              // Its own width, not the row's (a link, not a bar).
              <span>
                <TextLink
                  title="Show its full output"
                  onClick={() => setOpen(true)}
                />
              </span>
            )
          ) : null}
        </div>
      )}
    </div>
  );
};

/**
 * Every check of a step's try (DASH-150), listed from the start, in order:
 * each with its mark and state — passed, failed with why and its output,
 * running with its time and its output streaming, the next one, waiting.
 * Earlier tries' failures fold above. `lines`: the step's feed lines, for
 * each check's whole output.
 */
export const CheckList = ({
  goal,
  lines = [],
  now = Date.now(),
  live = false,
  title = "Checks",
  // The rail's Jobs panel (DASH-177): each check a line, no output.
  brief = false,
  // An earlier failed try (DASH-217): the checks that never ran are one
  // count line, not a grey row each.
  hideNotRun = false,
}) => {
  const { muted, strong } = useLogTones();
  const status = useStatusTokens();
  const list = useMemo(() => checkList(goal, { now }), [goal, now]);
  const outputs = useMemo(() => checkOutputs(lines), [lines]);
  const review = useMemo(() => reviewLines(lines), [lines]);
  if (!list || !list.rows.length) return null;
  const unrun = hideNotRun ? list.rows.filter((r) => r.state === "off") : [];
  const rows = foldChecks(
    hideNotRun ? list.rows.filter((r) => r.state !== "off") : list.rows,
  );
  return (
    <div className="flex flex-col gap-1.5 pt-1" data-testid="job-check-list">
      <span
        className={`text-xs font-semibold uppercase tracking-wider ${muted}`}
        data-testid="job-check-list-title"
      >
        {`${title} · try ${list.round} of ${list.of}`}
        {list.working ? " · after it answers" : ""}
      </span>
      {list.earlier.map((e) => (
        <div
          key={e.round}
          className="flex flex-col gap-1"
          data-testid="check-earlier-try"
        >
          <span className={`text-xs ${strong}`}>
            <FontAwesomeIcon
              icon={e.sentBack ? "circle-user" : "circle-xmark"}
              className={`mr-2 ${e.sentBack ? status.warning.icon : status.error.icon}`}
            />
            {`Try ${e.round}: `}
            {e.sentBack ? (
              <span className="font-semibold">you sent it back</span>
            ) : (
              <>
                <span className="font-semibold">{e.name || "a check"}</span>
                <span className={status.error.text}> failed</span>
              </>
            )}
            {e.reason ? (
              <span className={muted}>{` · ${e.reason}`}</span>
            ) : null}
          </span>
          {thenText(e.then, list.botName) ? (
            <span className={`text-xs pl-6 ${muted}`} data-testid="check-then">
              {thenText(e.then, list.botName)}
            </span>
          ) : null}
          {brief ? null : (
            <div className="pl-6">
              <Pictures pictures={e.pictures} title={e.name} size="sm" />
            </div>
          )}
          {outputs[`${e.checkId}:${e.round}`] || e.output ? (
            <div className="pl-6">
              <EarlierOutput
                text={outputs[`${e.checkId}:${e.round}`] || e.output}
              />
            </div>
          ) : null}
        </div>
      ))}
      {rows.map((r) => (
        <CheckRow
          key={r.id}
          row={r}
          outputs={outputs}
          round={list.round}
          live={live}
          botName={list.botName}
          review={review}
          brief={brief}
        />
      ))}
      {unrun.length ? (
        <span className={`text-xs ${muted}`} data-testid="check-unrun-count">
          {unrun.length === 1
            ? "1 check didn't run"
            : `${unrun.length} checks didn't run`}
        </span>
      ) : null}
    </div>
  );
};

const EarlierOutput = ({ text }) => {
  const [open, setOpen] = useState(false);
  return open ? (
    <OutputBox text={text} lines={12} />
  ) : (
    <TextLink title="Show its output" onClick={() => setOpen(true)} />
  );
};

/**
 * A run's whole log, from its bot's Activity history (DASH-168): the job
 * step it was part of, read from the step's log, and a link to the job.
 * @param {{ log: { jobId, stepId } }} props
 */
export const RunStepLog = ({ log }) => {
  const { muted } = useLogTones();
  const { events, cut, loaded } = useStepLog(
    log && log.jobId,
    log && log.stepId,
  );
  if (!log || !log.jobId) return null;
  return (
    <div className="flex flex-col gap-2 pb-3" data-testid="run-step-log">
      <span className="flex flex-row items-center gap-3">
        <span
          className={`text-xs font-semibold uppercase tracking-wider ${muted}`}
        >
          Its full log
        </span>
        <TextLink title="Open the job" onClick={() => openJob(log.jobId)} />
      </span>
      {loaded ? <ActivityFeed events={events} cut={cut} /> : null}
    </div>
  );
};

export default ActivityFeed;
