/**
 * AskLeadButton: a job's "Ask the lead" (lead-workspace PRD AC10d). It goes
 * to the job's dashboard's lead, also for a job an event or a schedule
 * started, which names no lead of its own; off where there is no lead.
 */
import React from "react";
import { Button2 } from "@trops/dash-react";
import { useTeamLeads } from "../AiAssistant/components/RecipientPicker";
import { askLeadAbout } from "./aboutJob";

export const AskLeadButton = ({ job }) => {
  const { leads } = useTeamLeads(!job.leadId);
  const has =
    !!job.leadId ||
    leads.some((l) => String(l.dashboardId) === String(job.workspaceId));
  return (
    <Button2
      size="sm"
      title="Ask the lead"
      disabled={!has}
      onClick={() => askLeadAbout(job)}
    />
  );
};
