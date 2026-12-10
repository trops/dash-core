import React from "react";
import { EmptyState, FontAwesomeIcon, Panel } from "@trops/dash-react";
import { Widget } from "../../Widget";
import { useTeamBots } from "../../Components/Bots/useTeamBots";
import {
  BotChip,
  WidgetHead,
  faceLetters,
  useWidgetTokens,
} from "./dashWidgetParts";

/**
 * TeamContent — Team (DASH-314, the DashWidgets board): this dashboard's
 * bots, one row each — face, name, and what it's doing (Idle, Busy, You:
 * it waits on you, Paused, Failed), live from useTeamBots.
 */
export const TeamContent = ({ team }) => {
  const { strong, hairline, accentSoft } = useWidgetTokens();
  const bots = (team && team.bots) || [];
  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      <WidgetHead title="Team" />
      {bots.length ? (
        <div className="flex flex-col" data-testid="team-widget-rows">
          {bots.map((b, i) => (
            <div
              key={b.id}
              className={`flex flex-row items-center gap-2.5 py-1.5 text-sm ${
                i ? `border-t ${hairline}` : ""
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex flex-shrink-0 items-center justify-center h-6 w-6 rounded-full text-xs font-bold ${accentSoft}`}
              >
                {faceLetters(b.name)}
              </span>
              <span className={`flex-1 min-w-0 truncate ${strong}`}>
                {b.name}
              </span>
              <BotChip status={team.statusOf ? team.statusOf(b.id) : "Idle"} />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<FontAwesomeIcon icon="users" className="h-5 w-5" />}
          title="No bots yet"
          description="This dashboard's bots show here."
        />
      )}
    </div>
  );
};

/** The widget: this dashboard's team at a glance. */
export const TeamWidget = (props) => {
  const team = useTeamBots(props.dashboardId ?? null);
  return (
    <Widget {...props} width="w-full" height="h-full">
      <Panel>
        <TeamContent team={team} />
      </Panel>
    </Widget>
  );
};

export default TeamWidget;
