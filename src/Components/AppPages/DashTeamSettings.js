import React, { useState } from "react";
import { Button2, ChatAvatar, ListRow, StatusBadge } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { ROLE_ORDER, roleLine } from "../Bots/DashTeamPage";
import { McpRoutingLog } from "../Bots/McpTasksPanel";
import { TeamNeedsYouCards } from "../Jobs/NeedsYouCards";
import { DashTeamPanel } from "./DashTeamPanel";
import { DetailSection } from "./ManageLayout";
import { NothingWaiting, TeamSettingsHeader } from "./TeamOverview";
import { avatarFamily, initialsOf } from "./botSummary";

/**
 * DashTeamSettings — the Dash team's Team settings on Settings › Bots
 * (DASH-297): what DashTeamPage's Settings tab had, as flat sections.
 *
 *   Header     Dash team, Open conversation (the Dash Lead's)
 *   Needs you  the team's waiting approvals, answered here
 *   Roles      each role, On or Paused, its model and last run; a row
 *              opens its settings window, its arrow shows its panel here
 *              (pause, the model it runs on, its last run; Edit opens the
 *              window on its settings)
 *   Routed via MCP  tasks the Dash Lead routed (TEAM-016), when there are
 *
 * @param {object} team  the botsTree() Dash team (unfiltered)
 * @param {object} all   useAllBots()
 * @param {(botId, tab?) => void} onPickBot  the role's settings window
 * @param {() => void} onOpenConversation
 */
export const DashTeamSettings = ({
  team,
  all,
  onPickBot = () => {},
  onOpenConversation = () => {},
}) => {
  const { strong, muted, hairline } = useConfigTokens();
  const [openRole, setOpenRole] = useState(null);
  const members = [team.lead, ...(team.allMembers || [])].filter(Boolean);
  const roles = [
    ...ROLE_ORDER.map((r) => members.find((b) => b.role === r)),
    ...members.filter((b) => !ROLE_ORDER.includes(b.role)),
  ].filter(Boolean);
  const lastRunOf = (id) => (all.lastRunOf ? all.lastRunOf(id) : null);
  return (
    <div className={`flex flex-col ${strong}`} data-testid="dash-team-settings">
      <TeamSettingsHeader
        name="Dash team"
        actions={
          team.lead ? (
            <Button2 title="Open conversation" onClick={onOpenConversation} />
          ) : null
        }
      />
      <DetailSection title="Needs you" testId="team-needs-section">
        <TeamNeedsYouCards
          bots={members}
          approvals={all.approvals}
          testId="team-needs"
          empty={<NothingWaiting />}
        />
      </DetailSection>
      <DetailSection
        title="Roles"
        help="Dash hands these their work. Pick one for its settings window; the arrow shows its model and last run here."
        testId="dash-team-roles"
      >
        {roles.length ? (
          <div className="flex flex-col gap-0.5">
            {roles.map((b) => {
              const line = roleLine(b, lastRunOf(b.id));
              return (
                <ListRow
                  key={b.id}
                  testId="dash-team-role"
                  icon={
                    <ChatAvatar
                      color={avatarFamily(b)}
                      className="h-6 w-6 rounded-md text-xs"
                    >
                      {initialsOf(b.name)}
                    </ChatAvatar>
                  }
                  title={b.name}
                  meta={line}
                  ariaLabel={`${b.name}: open bot settings`}
                  control={
                    <StatusBadge
                      state={b.paused ? "warning" : "neutral"}
                      label={b.paused ? "Paused" : "On"}
                      size="xs"
                    />
                  }
                  onClick={() => onPickBot(b.id)}
                  onToggle={(next) => setOpenRole(next ? b.id : null)}
                  expanded={openRole === b.id}
                  expandLabel={`${b.name}: model and last run`}
                  details={
                    <DashTeamPanel
                      bot={b}
                      status={all.statusOf ? all.statusOf(b.id) : ""}
                      lastRun={lastRunOf(b.id)}
                      onChanged={all.refresh}
                      onEdit={() => onPickBot(b.id, "settings")}
                    />
                  }
                />
              );
            })}
          </div>
        ) : (
          <span className={`text-sm ${muted}`}>
            {all.loading ? "Loading the team…" : "The Dash team isn't set up."}
          </span>
        )}
      </DetailSection>
      {/* Routed via MCP (TEAM-016): nothing, and no line, until there is. */}
      <div className={`empty:hidden border-t pt-4 ${hairline}`}>
        <McpRoutingLog />
      </div>
    </div>
  );
};

export default DashTeamSettings;
