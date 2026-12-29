/**
 * SequenceRow, SequenceEvent — what happened, top to bottom, as rows on a
 * line: an icon, then who did what, when. A bot's own run
 * (BotJobDetail, bot-checks CHK-003) and every job (JobSequence, live-job-view
 * LJV-003 AC5) are told the same way (John, 2026-12-28).
 */
import React from "react";
import { FontAwesomeIcon, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { whenText } from "../Issues/issueText";
import { CheckOutput } from "./JobCheckRows";
import { durationText } from "./jobTimeline";
import { Pictures } from "./Pictures";

/**
 * One row: an icon on the line, then what happened. A spinner turns: that
 * row is still going.
 */
export const SequenceRow = ({
  icon,
  iconClass,
  testId,
  children,
  last = false,
}) => {
  const { hairline } = useConfigTokens();
  return (
    <div className="flex flex-row gap-3" data-testid={testId}>
      <div className="flex flex-col items-center flex-shrink-0 w-6">
        <span
          className={`h-6 w-6 rounded-full border flex items-center justify-center text-xs ${hairline} ${iconClass || ""}`}
          data-testid={icon === "spinner" ? "row-working" : undefined}
        >
          <FontAwesomeIcon
            icon={icon}
            className={icon === "spinner" ? "animate-spin" : ""}
          />
        </span>
        {last ? null : <span className={`flex-1 w-px border-l ${hairline}`} />}
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1 pb-4">{children}</div>
    </div>
  );
};

/** " · 9:58 AM · 1m 38s", muted, after a row's words. */
export const RowTime = ({ at, ms = null, now }) => {
  const { muted } = useConfigTokens();
  const parts = [at ? whenText(at, now) : "", durationText(ms)].filter(Boolean);
  return parts.length ? (
    <span className={muted}>{` · ${parts.join(" · ")}`}</span>
  ) : null;
};

const YOU_TEXT = {
  "send-back": "You sent it back",
  done: "You approved it",
  close: "You closed it",
  "one-more-round": "You gave it one more try",
  answer: "You answered",
};

/**
 * A row of jobTimeline that isn't the bot's try: a check that failed, the
 * ones that passed, what you did, and why it came to you.
 *
 * @param {object} row      a jobTimeline row (failed | passed | you | came)
 * @param {string} botName  the bot whose work it is
 */
export const SequenceEvent = ({ row: r, botName, now, last = false }) => {
  const { muted, strong } = useConfigTokens();
  const status = useStatusTokens();
  if (r.type === "failed") {
    return (
      <SequenceRow
        icon="xmark"
        iconClass={status.error.icon}
        testId="job-failed"
        last={last}
      >
        <span className={`text-sm ${strong}`}>
          <span className="font-semibold">{r.name}</span>
          <span className={status.error.text}> failed</span>
          {r.reviewer ? (
            <span className={muted}>{` · reviewer ${r.reviewer}`}</span>
          ) : null}
        </span>
        {r.reason ? (
          <span className={`text-sm ${muted}`}>{r.reason}</span>
        ) : null}
        <Pictures pictures={r.pictures} title={r.name} />
        <CheckOutput output={r.output} exitCode={r.exitCode} />
        <span className={`text-xs ${muted}`}>
          {r.then === "back"
            ? `Sent back to ${botName} with that.`
            : r.then === "stop"
              ? "It failed: nothing was handed on."
              : "It came to you."}
        </span>
      </SequenceRow>
    );
  }
  if (r.type === "passed") {
    return (
      <SequenceRow
        icon="check"
        iconClass={status.success.icon}
        testId="job-passed"
        last={last}
      >
        <span className={`text-sm font-semibold ${strong}`}>
          {r.names.length === 1
            ? `${r.names[0].name} passed`
            : `${r.names.length} checks passed`}
        </span>
        {r.names.length > 1 || r.names[0].said ? (
          <span className={`text-sm ${muted}`}>
            {r.names
              .map((n) =>
                n.reviewer && n.said
                  ? `${n.name} (${n.reviewer}: "${n.said}")`
                  : n.name,
              )
              .join(" · ")}
          </span>
        ) : null}
        {r.names
          .filter((n) => n.output)
          .map((n, j) => (
            <CheckOutput
              key={j}
              output={n.output}
              label={r.names.length > 1 ? n.name : null}
            />
          ))}
      </SequenceRow>
    );
  }
  if (r.type === "you") {
    return (
      <SequenceRow icon="user" testId="job-you" last={last}>
        <span className={`text-sm ${strong}`}>
          <span className="font-semibold">
            {YOU_TEXT[r.action] || "You moved it"}
          </span>
          <RowTime at={r.at} now={now} />
        </span>
        {r.reason ? (
          <span className={`text-sm ${muted}`}>{`"${r.reason}"`}</span>
        ) : null}
      </SequenceRow>
    );
  }
  if (r.type === "came") {
    return (
      <SequenceRow
        icon="hand"
        iconClass={status.warning.icon}
        testId="job-came"
        last={last}
      >
        <span className={`text-sm font-semibold ${strong}`}>
          {r.ask
            ? `${r.ask.reviewer} is unsure, so it came to you`
            : "It came to you"}
        </span>
        {r.reason ? (
          <span className={`text-sm ${muted}`}>{r.reason}</span>
        ) : null}
      </SequenceRow>
    );
  }
  return null;
};

export default SequenceRow;
