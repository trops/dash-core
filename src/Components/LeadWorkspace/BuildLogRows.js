/**
 * BuildLogRows — the Build log's step rows (DASH-20), shared with the job
 * view (DASH-150, DASH-168): a step's mark (done, running, stopped,
 * waiting on you, to come), its label and side line ("started 08:39 ·
 * 13s"), and, opened, who's doing what, its time-stamped activity and what
 * its bot said.
 *
 *   StepMark      a step's mark
 *   LogActivity   its time-stamped lines, the newest highlighted
 *   useLogTones   the marks' colours (dash-react status tokens)
 *   BuildLogRow   one row: folds and opens like the Build log's
 *   useRowToggle  a whole row as its toggle (DASH-178): click, Enter, Space
 *
 * A row: { id, label, state, who, side, note, now, activity: [{ time,
 * text, tone }], tries, badge, detail, oneLine? } (oneLine: the label on
 * one line, cut short, DASH-177). state: "done" | "running" | "bad"
 * | "warn" | "you" | "next" | "off".
 */
import React, { useState } from "react";
import { FontAwesomeIcon, Tag, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/** The marks' and lines' colours, from the theme. */
export function useLogTones() {
  const config = useConfigTokens();
  const statusTokens = useStatusTokens();
  const tone = {
    ok: statusTokens.success.icon,
    bad: statusTokens.error.icon,
    warn: statusTokens.warning.icon,
    running: statusTokens.info.icon,
    idle: config.muted,
  };
  return { ...config, tone, statusTokens };
}

/**
 * A Build log step's mark: done, running, stopped on it, waiting on the
 * user, or to come (a dashed ring for one that won't start this time).
 * `size`: "sm" for a check row inside a step.
 */
export const StepMark = ({ state, tone, ring, size = "md" }) => {
  const box = size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5";
  if (state === "next" || state === "off")
    return (
      <span
        className="w-4 flex-shrink-0 pt-1"
        data-testid="step-mark"
        data-state={state}
      >
        <span
          className={`block ${box} rounded-full border-2 ${state === "off" ? "border-dashed" : ""} ${ring}`}
        />
      </span>
    );
  const [name, color] = {
    done: ["circle-check", tone.ok],
    running: ["circle-notch", tone.running],
    bad: ["circle-xmark", tone.bad],
    warn: ["circle-pause", tone.warn],
    you: ["circle-user", tone.warn],
  }[state] || ["circle", tone.idle];
  return (
    <span
      className={`w-4 flex-shrink-0 pt-0.5 ${size === "sm" ? "text-xs" : ""}`}
      data-testid="step-mark"
      data-state={state}
    >
      <FontAwesomeIcon
        icon={name}
        spin={state === "running"}
        className={color}
      />
    </span>
  );
};

/** What the step's role did, with times — its earlier tries first. */
export const LogActivity = ({
  activity,
  muted,
  strong,
  hairline,
  live,
  warn,
}) =>
  activity.length ? (
    <div className={`flex flex-col gap-1 border-l-2 pl-3 ${hairline}`}>
      {activity.map((a, i) => (
        <span
          key={i}
          className={`font-mono text-xs ${a.tone === "warn" ? warn : live && i === activity.length - 1 ? strong : muted}`}
          data-testid={
            a.tone === "warn"
              ? "workspace-build-log-try"
              : "workspace-build-log-activity"
          }
        >
          {a.time ? `${a.time} · ` : ""}
          {a.text}
        </span>
      ))}
    </div>
  ) : null;

// A click on these inside a row is theirs, never the row's toggle.
const OWN_CLICK = "a,button,input,select,textarea,label,[role='link']";

/**
 * A whole row as its toggle (DASH-178; John: not only the tiny chevron):
 * the props for the row's header — role="button", aria-expanded, focusable,
 * Enter/Space, a pointer and the theme's surface on hover. A click on a
 * link or button inside it stays theirs. `onToggle` null: not a toggle.
 */
export function useRowToggle(onToggle, isOpen, { label } = {}) {
  const { selectedBg } = useLogTones();
  const [hover, setHover] = useState(false);
  if (!onToggle) return { props: {}, hoverClass: "" };
  const own = (e) => {
    const hit = e.target && e.target.closest && e.target.closest(OWN_CLICK);
    return !!hit && hit !== e.currentTarget;
  };
  return {
    props: {
      role: "button",
      tabIndex: 0,
      "aria-expanded": !!isOpen,
      ...(label ? { "aria-label": label } : {}),
      onClick: (e) => {
        if (own(e)) return;
        onToggle();
      },
      onKeyDown: (e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      },
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
    },
    hoverClass: `cursor-pointer select-none ${hover ? selectedBg : ""}`,
  };
}

/**
 * One Build log row. A running or failed row is open; another opens on
 * its label when it has more to show. `children`: more of the row's body
 * (the job view's activity feed and checks), after its lines. `open`:
 * keep it open (a step waiting on you). `testId` names the row.
 */
export const BuildLogRow = ({
  row: r,
  first = false,
  isOpen = false,
  onToggle = null,
  saidOpen = false,
  onSaid = null,
  open = false,
  children = null,
  testId = "workspace-build-log-row",
  id = undefined,
}) => {
  const { muted, strong, hairline, selectedBg, tone } = useLogTones();
  const live = r.state === "running";
  const failed = r.state === "bad";
  const forced = live || failed || open;
  const more =
    !forced &&
    !!(
      (r.tries || []).length ||
      (r.activity || []).length ||
      r.detail ||
      children
    );
  const body = forced || isOpen;
  const dim = r.state === "next" || r.state === "off";
  const sideTone =
    r.state === "you" ? tone.warn : r.state === "bad" ? tone.bad : muted;
  // The whole row opens and folds it (DASH-178), not only its chevron.
  const toggle = useRowToggle(more && onToggle ? onToggle : null, isOpen);
  return (
    <div
      id={id}
      className={`flex flex-col min-w-0 ${first ? "" : `border-t ${hairline}`} ${live || failed ? selectedBg : ""}`}
      data-testid={testId}
      data-state={r.state}
    >
      <div
        className={`flex flex-row items-start gap-3 min-w-0 px-4 pt-3 ${body ? "pb-2" : "pb-3"} ${toggle.hoverClass}`}
        data-testid="build-log-row-head"
        {...toggle.props}
      >
        <StepMark state={r.state} tone={tone} ring={hairline} />
        <div className="flex flex-row items-center gap-2 flex-wrap flex-1 min-w-0">
          {more && onToggle ? (
            <span className={`text-left text-sm ${strong}`}>
              {r.label}
              <FontAwesomeIcon
                icon={isOpen ? "chevron-down" : "chevron-right"}
                className={`ml-2 text-xs ${muted}`}
              />
            </span>
          ) : (
            <span
              className={`text-sm ${live || failed ? "font-semibold" : ""} ${dim ? muted : strong} ${r.oneLine ? "flex-1 min-w-0 truncate" : ""}`}
              title={r.oneLine ? r.label : undefined}
              data-testid="build-log-row-label"
            >
              {r.label}
            </span>
          )}
          {r.sub ? (
            <span
              className={`text-sm min-w-0 truncate ${muted}`}
              data-testid="build-log-row-sub"
            >
              {r.sub}
            </span>
          ) : null}
          {r.badge && (live || failed) ? (
            <Tag
              text={r.badge}
              padding="px-2 py-0.5"
              textSize="text-xs"
              rounded="rounded-full"
              className={tone.warn}
            />
          ) : null}
          {r.oneLine ? null : <span className="flex-1" />}
          {r.side || !r.oneLine ? (
            <span
              className={`text-xs flex-shrink-0 ${live || failed || r.state === "done" ? "font-mono" : ""} ${sideTone}`}
              data-testid="build-log-row-side"
            >
              {r.side}
            </span>
          ) : null}
        </div>
      </div>
      <div
        className={body ? "flex flex-col gap-2 pl-11 pr-4 pb-3 min-w-0" : ""}
      >
        {body ? (
          <>
            {r.now ? (
              <span className={`text-sm ${strong}`}>{r.now}</span>
            ) : null}
            {r.note ? (
              <span className={`text-sm ${tone.bad}`}>{r.note}</span>
            ) : null}
            <LogActivity
              activity={r.activity || []}
              muted={muted}
              strong={strong}
              hairline={hairline}
              live={live}
              warn={tone.warn}
            />
            {/* The bot's own answer: folded — the line above already says
                why; open it to read the rest. */}
            {r.detail && onSaid ? (
              <button
                type="button"
                onClick={onSaid}
                aria-expanded={saidOpen}
                className={`text-left text-xs ${muted}`}
              >
                {`What the ${r.who || "bot"} said`}
                <FontAwesomeIcon
                  icon={saidOpen ? "chevron-down" : "chevron-right"}
                  className="ml-2"
                />
              </button>
            ) : null}
            {saidOpen && r.detail ? (
              typeof r.detail === "string" ? (
                <span className={`whitespace-pre-wrap text-xs ${muted}`}>
                  {r.detail}
                </span>
              ) : (
                r.detail
              )
            ) : null}
            {children}
          </>
        ) : null}
      </div>
    </div>
  );
};
