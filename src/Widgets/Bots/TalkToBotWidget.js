import React from "react";
import { EmptyState, FontAwesomeIcon, Panel } from "@trops/dash-react";
import { Widget } from "../../Widget";
import { useTeamBots } from "../../Components/Bots/useTeamBots";
import { BotChat } from "../../Components/Bots/BotChat";
import { WidgetHead } from "./dashWidgetParts";

/**
 * The bot it talks to: the dashboard's lead. You talk only to leads
 * (DASH-341, John 2026-12-11): a "Bot" picked by an older widget's
 * settings is ignored.
 */
export function talkTarget(team) {
  return (team && team.lead) || null;
}

/**
 * TalkToBotContent — Talk to a bot (DASH-314, the DashWidgets board): a
 * conversation with this dashboard's lead, on the dashboard (DASH-341: the
 * bot picker went; you talk only to leads). It's the Bots view's
 * conversation (BotChat): the history, the run streaming in, approvals,
 * and its box ("Message Planner", Send).
 */
export const TalkToBotContent = ({ team }) => {
  const bot = talkTarget(team);
  const isLead = !!bot;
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

/** The widget: talk to this dashboard's lead. */
export const TalkToBotWidget = (props) => {
  const team = useTeamBots(props.dashboardId ?? null);
  return (
    <Widget {...props} width="w-full" height="h-full">
      <Panel>
        <TalkToBotContent team={team} />
      </Panel>
    </Widget>
  );
};

export default TalkToBotWidget;
