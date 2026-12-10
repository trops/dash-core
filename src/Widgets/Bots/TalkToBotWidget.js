import React from "react";
import { EmptyState, FontAwesomeIcon, Panel } from "@trops/dash-react";
import { Widget } from "../../Widget";
import { useTeamBots } from "../../Components/Bots/useTeamBots";
import { BotChat } from "../../Components/Bots/BotChat";
import { WidgetHead } from "./dashWidgetParts";

/** The bot it talks to: the one picked in its settings, else the lead. */
export function talkTarget(team, botId) {
  const bots = (team && team.bots) || [];
  const picked = botId
    ? bots.find((b) => String(b.id) === String(botId))
    : null;
  return picked || (team && team.lead) || null;
}

/**
 * TalkToBotContent — Talk to a bot (DASH-314, the DashWidgets board): a
 * conversation with one of this dashboard's bots (its lead unless one is
 * picked in the widget's settings), on the dashboard. It's the Bots view's
 * conversation (BotChat): the history, the run streaming in, approvals,
 * and its box ("Message Planner", Send).
 */
export const TalkToBotContent = ({ team, botId = "" }) => {
  const bot = talkTarget(team, botId);
  const isLead = !!bot && !!team && !!team.lead && bot.id === team.lead.id;
  return (
    <div className="flex flex-col gap-2.5 h-full min-h-0 min-w-0">
      <WidgetHead title={bot ? `Talk to ${bot.name}` : "Talk to a bot"} />
      {bot ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <BotChat
            key={bot.id}
            bot={bot}
            isLead={isLead}
            approvals={team.approvalsFor ? team.approvalsFor(bot.id) : []}
            onApprove={team.approve || null}
            paused={team.pausedIds ? team.pausedIds.has(bot.id) : false}
            placeholder={`Message ${bot.name}`}
            sendLabel="Send"
            compact
          />
        </div>
      ) : (
        <EmptyState
          icon={<FontAwesomeIcon icon="comments" className="h-5 w-5" />}
          title="No bot to talk to"
          description="This dashboard has no team yet."
        />
      )}
    </div>
  );
};

/** The widget: talk to this dashboard's lead, or a bot picked for it. */
export const TalkToBotWidget = (props) => {
  const team = useTeamBots(props.dashboardId ?? null);
  return (
    <Widget {...props} width="w-full" height="h-full">
      <Panel>
        <TalkToBotContent team={team} botId={props.botId || ""} />
      </Panel>
    </Widget>
  );
};

export default TalkToBotWidget;
