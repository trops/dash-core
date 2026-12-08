import React from "react";
import {
  Button,
  Caption,
  Card,
  EmptyState,
  FontAwesomeIcon,
  ListRow,
  PanelHeader,
} from "@trops/dash-react";
import { useTeamBots } from "../Bots/useTeamBots";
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
 */
export const BotsTab = ({ workspace, onOpenBotsView = null }) => {
  const team = useTeamBots(workspace ? workspace.id : null);
  const { lead, members, attention, loading } = team;
  const { muted, hairline } = useConfigTokens();
  const row = `rounded-none px-3.5 border-t ${hairline}`;
  const open = onOpenBotsView ? (
    <Button title="Open in Bots view" size="sm" onClick={onOpenBotsView} />
  ) : null;

  if (!loading && !members.length && !lead) {
    return (
      <div className="flex flex-col gap-3 items-start">
        <EmptyState
          icon={<FontAwesomeIcon icon="robot" className="h-8 w-8 opacity-50" />}
          title="No bots on this dashboard yet"
          description="Add bots, talk to them and change their settings in the Bots view."
        />
        {open}
      </div>
    );
  }

  return (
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
        actions={open}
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
  );
};
