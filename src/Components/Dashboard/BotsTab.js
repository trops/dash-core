import React, { useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  EmptyState,
  FontAwesomeIcon,
  ListRow,
  PanelHeader,
  Toast,
} from "@trops/dash-react";
import { useTeamBots } from "../Bots/useTeamBots";
import { TeamBudgetDialog } from "../Bots/TeamBudgetDialog";
import { useTeamActions } from "../Bots/Workflow/useTeamActions";
import { STATUS_DOT, triggerSummary } from "../Bots/teamUtils";
import { useConfigTokens } from "./ConfigListRow";

/** A bot's status as the Bots view shows it: a coloured dot + text. */
const StatusDot = ({ status, muted }) => {
  const dot = STATUS_DOT[status] || STATUS_DOT.Idle;
  return (
    <span
      data-testid="bot-status"
      className={`flex flex-row items-center gap-1.5 text-sm flex-shrink-0 ${muted}`}
    >
      <span
        data-testid="bot-status-dot"
        className={`inline-block h-2 w-2 rounded-full ${dot}`}
      />
      {status}
    </span>
  );
};

/**
 * BotsTab — Dashboard settings › Bots: a read-only summary of this
 * dashboard's team (bot-teams PRD TEAM-011; DASH-289 lays it out as one
 * bordered list). Managing bots — adding, editing, talking to them —
 * happens in the Bots view; "Open in Bots view" goes there.
 *
 * The team's actions sit in the header beside it (DASH-322, moved here
 * from the Workflow screen's ⋯): Team budget… (the Team budget window),
 * Export team and Publish team… (useTeamActions: the same export, registry
 * sign-in and publish dialog the Workflow screen used).
 */
export const BotsTab = ({ workspace, onOpenBotsView = null }) => {
  const team = useTeamBots(workspace ? workspace.id : null);
  const { lead, members, attention, loading } = team;
  const { muted, hairline } = useConfigTokens();
  const row = `rounded-none px-3.5 border-t ${hairline}`;

  const [budgetOpen, setBudgetOpen] = useState(false);
  const [note, setNote] = useState(null); // { text, details? }
  const teamActions = useTeamActions({
    workspace,
    refresh: () => team.refresh && team.refresh(),
    setNote,
  });
  const actions = (
    <span className="flex flex-wrap items-center gap-2">
      <Button2
        title="Team budget…"
        size="sm"
        onClick={() => setBudgetOpen(true)}
      />
      <Button2 title="Export team" size="sm" onClick={teamActions.exportTeam} />
      <Button2
        title="Publish team…"
        size="sm"
        onClick={() => teamActions.openPublish("team")}
      />
      {onOpenBotsView ? (
        <Button title="Open in Bots view" size="sm" onClick={onOpenBotsView} />
      ) : null}
    </span>
  );
  // What Export / Publish said (a saved file, an error).
  const noteBar = note ? (
    <Toast className="w-full mb-3">
      <div className="flex items-center gap-2.5">
        <span className="flex-1 text-sm" data-testid="bots-team-note">
          {note.text}
          {note.details && note.details.length
            ? ` Not included: ${note.details.join(", ")}.`
            : ""}
        </span>
        <Button3 title="Close" size="sm" onClick={() => setNote(null)} />
      </div>
    </Toast>
  ) : null;
  const dialogs = (
    <>
      <TeamBudgetDialog
        open={budgetOpen}
        workspace={workspace}
        onClose={() => setBudgetOpen(false)}
      />
      {teamActions.dialogs}
    </>
  );

  if (!loading && !members.length && !lead) {
    return (
      <div className="flex flex-col gap-3 items-start">
        <EmptyState
          icon={<FontAwesomeIcon icon="robot" className="h-8 w-8 opacity-50" />}
          title="No bots on this dashboard yet"
          description="Add bots, talk to them and change their settings in the Bots view."
        />
        {actions}
        {noteBar}
        {dialogs}
      </div>
    );
  }

  // A fragment: the page's layout is unchanged when there's no note.
  return (
    <>
      {noteBar}
      <Card
        variant="outline"
        padding="p-0"
        className="overflow-hidden"
        testId="bots-page"
      >
        <PanelHeader
          title={[
            `${members.length} bot${members.length === 1 ? "" : "s"}`,
            lead ? `led by ${lead.name}` : "no team lead",
            attention > 0
              ? `${attention} need${attention === 1 ? "s" : ""} attention`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          className="py-3"
          actions={actions}
        />
        {lead ? (
          <ListRow
            className={row}
            title={lead.name}
            control={
              <span className="flex items-center gap-3">
                <Caption>Lead</Caption>
                <StatusDot status={team.statusOf(lead.id)} muted={muted} />
              </span>
            }
          />
        ) : null}
        {members.map((bot) => (
          <ListRow
            key={bot.id}
            className={row}
            title={bot.name}
            meta={<Caption>{triggerSummary(bot)}</Caption>}
            control={<StatusDot status={team.statusOf(bot.id)} muted={muted} />}
          />
        ))}
      </Card>
      {dialogs}
    </>
  );
};
