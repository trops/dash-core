import { useEffect, useState } from "react";
import {
  onDashboardsChange,
  scheduleOnlyText,
} from "../utils/dashboardWorkflow";

/**
 * Why this dashboard's workflow can't be started by hand (DASH-321: its
 * "By hand, or by asking the lead" is off), or null; follows changes.
 * Run now, Test and Start a job show disabled with it.
 */
export function useScheduleOnly(workspaceId) {
  const [text, setText] = useState(() => scheduleOnlyText(workspaceId));
  useEffect(() => {
    setText(scheduleOnlyText(workspaceId));
    return onDashboardsChange(() => setText(scheduleOnlyText(workspaceId)));
  }, [workspaceId]);
  return text;
}
