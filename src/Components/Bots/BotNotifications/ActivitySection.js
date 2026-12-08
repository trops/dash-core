import React, { useContext, useMemo, useState } from "react";
import {
  FontAwesomeIcon,
  SegmentedControl,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { activityLog } from "./activityLog";
import { JobNumberLink, openPlace } from "./notificationPlaces";

/**
 * ActivitySection — what the bots did, this dashboard's or every one's
 * (split from BotNotificationsPanel, DASH-291; frame 29). The Planner
 * rail's History shows it under the past jobs.
 *
 * @param {object[]} runs  useRecentRuns()
 * @param {object[]} bots
 * @param {object} dashboards  { id: name }
 * @param {string|null} current  the dashboard shown
 * @param {object} jobsBy  jobIndex(): a run's job
 * @param {"here"|"all"} [scope]  set by the caller (the rail's toggle);
 *   unset, the section has its own "This dashboard / All"
 * @param {(place) => void} [onOpen]
 */
export const ActivitySection = ({
  runs,
  bots,
  dashboards,
  current,
  jobsBy,
  scope: scopeSet = null,
  onOpen = openPlace,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  const { currentTheme } = useContext(ThemeContext) || {};
  const link = `${(currentTheme && currentTheme["text-primary-medium"]) || ""} dr-role-accent`;
  const statusTokens = useStatusTokens();
  const [ownScope, setScope] = useState("here");
  const scope = scopeSet || ownScope;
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
  const toneOf = (t) =>
    t === "ok"
      ? statusTokens.success.icon
      : t === "bad"
        ? statusTokens.error.icon
        : muted;
  return (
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
        {current && !scopeSet ? (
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
                    <JobNumberLink
                      job={l.job}
                      className={link}
                      onOpen={onOpen}
                    />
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
                  onClick={() => onOpen(l.open)}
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
  );
};

export default ActivitySection;
