import React from "react";
import { ListRow, StatusBadge } from "@trops/dash-react";
import { goalState, shownStatus } from "./goalText";
import { jobNumberText } from "../Jobs/jobText";
import { goalRowWord } from "../Jobs/jobScreenView";

/**
 * GoalRow — a bot's own run in the Jobs list, a row like a job's
 * (live-job-view LJV-003, John's drawing 27, 2026-12-28): its title and its
 * state. Who asked, its tries and its checks are on its page. `job`: the job
 * it was part of (an earlier try's checks), named by its number (DASH-170).
 */
export const GoalRow = ({ goal, job = null, active = false, onClick }) => {
  const n = jobNumberText(job);
  return (
    <ListRow
      testId="goal-row"
      title={n ? `Job ${n} · ${goal.title}` : goal.title}
      chosen={active}
      ariaCurrent={active}
      onClick={onClick}
      control={
        <StatusBadge dot={false} state={goalState(shownStatus(goal))}>
          {goalRowWord(goal)}
        </StatusBadge>
      }
    />
  );
};

export default GoalRow;
