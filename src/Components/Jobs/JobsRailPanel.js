/**
 * JobsRailPanel — the jobs quick panel on the app's right rail (DASH-175),
 * under the Bots panel's button and built like it: a header with ×, then
 * NEEDS YOU (jobs waiting on you), RUNNING (each as a compact Build log,
 * its working bot live), RECENT (#n · key · status), and Open the Jobs
 * page; "This dashboard / All". Its content is JobsSidePanel's.
 *
 * Stays mounted while collapsed (rendering nothing), as the Bots panel
 * does, so the rail's badge stays live: `onNeedsChange({ count })`.
 * It follows the dashboard shown: another dashboard, its jobs.
 */
import React, { useContext, useEffect, useMemo, useState } from "react";
import { SegmentedControl } from "@trops/dash-react";
import { WorkspaceContext } from "../../Context/WorkspaceContext";
import { useJobs } from "../../hooks/useJobs";
import { useNeedsYou } from "../Bots/BotNotifications/useNeedsYou";
import { JobsSidePanel } from "./JobsSidePanel";
import { railJobsView } from "./jobsPanelView";

export const JobsRailPanel = ({
  collapsed = false,
  onClose = null,
  onNeedsChange = null,
}) => {
  const { workspaceData = null } = useContext(WorkspaceContext) || {};
  const current =
    workspaceData && workspaceData.id != null ? String(workspaceData.id) : null;
  const [scope, setScope] = useState("here");
  // Another dashboard: its jobs, not the last one's (DASH-175).
  useEffect(() => setScope("here"), [current]);
  const { needs } = useNeedsYou({ current });
  const { jobs: open } = useJobs(null, { open: true });
  const { jobs: ended } = useJobs(null, { limit: 50, skip: collapsed });
  const view = useMemo(
    () => railJobsView({ open, ended, needs, current, scope }),
    [open, ended, needs, current, scope],
  );
  useEffect(() => {
    if (onNeedsChange) onNeedsChange({ count: view.badge });
  }, [view.badge, onNeedsChange]);
  if (collapsed) return null;
  const here = scope === "here" && current;
  return (
    <JobsSidePanel
      key={current || "all"}
      view={view}
      jobs={view.jobs}
      onClose={onClose}
      bordered={false}
      toolbar={
        current ? (
          <SegmentedControl
            ariaLabel="Show jobs from"
            value={scope}
            onChange={setScope}
            options={[
              { value: "here", label: "This dashboard" },
              { value: "all", label: "All" },
            ]}
          />
        ) : null
      }
      emptyText={
        here
          ? "No jobs on this dashboard yet. When you ask its team lead for something, its job shows here."
          : "No jobs yet. When you ask a team lead for something, its job shows here."
      }
    />
  );
};

export default JobsRailPanel;
