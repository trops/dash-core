import React, { useEffect, useMemo, useState } from "react";
import {
  AlertBanner,
  Button2,
  Caption,
  Card,
  ChatAvatar,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SelectInput,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import { BotCharacter } from "../Bots/BotCharacter";
import { avatarFamily, initialsOf } from "./botSummary";
import { botSummary } from "../Bots/Workflow/WorkflowParts";
import { useProfileName } from "../Settings/aiProviders/useProfileName";
import { botRoles } from "../Dashboard/SettingsPages/TeamPage";
import { capOf, capText } from "../Bots/SettingsPages/SpendPage";
import { TeamSetupBadge } from "../Bots/TeamSetupBanner";
import {
  BUILT_IN_LABEL,
  BUILT_IN_REASON,
  dashTeamRow,
  isBuiltIn,
  isOnTeam,
  placeText,
  rowCaption,
  sharedFolderNote,
  teamAdds,
  teamFolder,
  teamsOf,
} from "./botsDirectoryModel";

/**
 * Settings › Bots & teams as the screen map draws it (DASH-340, marks 17,
 * 24, 26): the list of every bot once (search, the Team menu, your bots,
 * then "Built into Dash") and the picked bot's summary (Edit bot, and the
 * teams it's on with what each adds).
 */

const Icon = ({ icon }) => <FontAwesomeIcon icon={icon} className="h-3 w-3" />;

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/**
 * Each of these dashboards' shared values and workflow name (what a team
 * adds to a bot), read when the picked bot's teams change.
 * @returns {{ [wsId]: { team, workflowName } }}
 */
export function useTeamContexts(ids = []) {
  const key = ids.join("|");
  const [found, setFound] = useState({});
  useEffect(() => {
    let alive = true;
    const b = botsApi();
    if (!b || !ids.length) return undefined;
    Promise.all(
      ids.map(async (id) => {
        let team = null;
        let workflowName = "";
        try {
          if (b.getTeamValues) team = (await b.getTeamValues(id)) || null;
        } catch (_e) {
          team = null;
        }
        try {
          if (b.getTeamSettings) {
            const s = await b.getTeamSettings(id);
            workflowName = (s && s.workflowName) || "";
          }
        } catch (_e) {
          workflowName = "";
        }
        return [id, { team, workflowName }];
      }),
    ).then((rows) => {
      if (alive) setFound((prev) => ({ ...prev, ...Object.fromEntries(rows) }));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found;
}

/** One bot's row: its face, name, and "Lead" or the teams it's on. */
const DirectoryRow = ({ bot, workspaces, picked, onPick }) => (
  <ListRow
    testId="bots-directory-row"
    leading={
      <BotCharacter bot={bot} size={32}>
        <ChatAvatar
          size="md"
          color={isBuiltIn(bot) ? "amber" : avatarFamily(bot)}
        >
          {initialsOf(bot.name)}
        </ChatAvatar>
      </BotCharacter>
    }
    title={bot.name || "Untitled bot"}
    control={<Caption>{rowCaption(bot, workspaces)}</Caption>}
    chosen={picked}
    ariaCurrent={picked}
    ariaLabel={bot.name || "Untitled bot"}
    onClick={() => onPick(bot.id)}
  />
);

/**
 * The list column (17, 26): Search bots, the Team menu, your bots, then
 * "Built into Dash". Each card shows in every state; empty, it says so.
 */
export const BotsDirectoryList = ({
  yours = [],
  builtIn = [],
  workspaces = [],
  pickedId = null,
  onPick,
  query,
  onQuery,
  team,
  onTeam,
  teamOptions = [],
}) => (
  <div className="flex flex-col gap-2 min-w-0" data-testid="bots-directory">
    <SearchInput
      value={query}
      onChange={onQuery}
      placeholder="Search bots"
      ariaLabel="Search bots"
    />
    <SelectInput
      size="sm"
      ariaLabel="Team"
      value={team}
      onChange={onTeam}
      options={teamOptions}
    />
    <Card variant="outline" padding="p-2" testId="bots-directory-yours">
      <div role="list" aria-label="Your bots" className="flex flex-col">
        {yours.map((b) => (
          <div role="listitem" key={b.id}>
            <DirectoryRow
              bot={b}
              workspaces={workspaces}
              picked={String(b.id) === String(pickedId)}
              onPick={onPick}
            />
          </div>
        ))}
      </div>
      {yours.length ? null : <Caption block>No bots of yours here.</Caption>}
    </Card>
    <Card
      variant="outline"
      padding="p-2"
      title={BUILT_IN_LABEL}
      testId="bots-directory-built-in"
    >
      <div role="list" aria-label={BUILT_IN_LABEL} className="flex flex-col">
        {builtIn.map((b) => (
          <div role="listitem" key={b.id}>
            <DirectoryRow
              bot={b}
              workspaces={workspaces}
              picked={String(b.id) === String(pickedId)}
              onPick={onPick}
            />
          </div>
        ))}
      </div>
      {builtIn.length ? null : <Caption block>None with this filter.</Caption>}
    </Card>
  </div>
);

/**
 * The picked bot's summary (24, 26): its face and name, Edit bot (its one
 * window; greyed out with the reason for a bot built into Dash), SOUL.md,
 * Skills, Tools, Model and Spending cap; then "On these teams", each with
 * its place, what that team adds and Open (its workflow); then a warning
 * when two of its teams share a work folder (W2).
 *
 * Kept from today's page, with no spot on the board: each team's setup
 * badge, what needs you there and Setup (its settings in place).
 */
export const BotDirectorySummary = ({
  bot,
  bots = [],
  workspaces = [],
  spending = null,
  needsOf = () => 0,
  setupOf = () => null,
  onEdit,
  onOpenTeam,
  // C5 (John, 2026-12-19): the Dash team's Open opens its Team page.
  onOpenDashTeam = null,
}) => {
  const t = useDashTokens();
  const builtIn = isBuiltIn(bot);
  const teams = useMemo(
    () => (builtIn ? [] : teamsOf(bot, workspaces)),
    [bot, builtIn, workspaces],
  );
  const contexts = useTeamContexts(teams.map((x) => x.id));
  const row = ((spending && spending.bots) || []).find(
    (r) => r && r.id === bot.id,
  );
  const cap = capOf(row);
  const profile = useProfileName(bot);
  // A bot built into Dash: what it does, and that Dash sets the rest.
  const rows = builtIn
    ? [
        ["SOUL.md", bot.summary || botSummary(bot)[0][1]],
        ["Skills", "Built in"],
        ["Tools", "Dash"],
        ["Model", "Set by Dash"],
        ["Spending cap", "Set by Dash"],
      ]
    : [
        ...botSummary(bot, profile),
        ["Spending cap", cap ? capText(cap) : "No cap"],
      ];
  const teamRows = builtIn
    ? [dashTeamRow(bot)]
    : teams.map((tm) => {
        const ctx = contexts[tm.id] || {};
        const teamBots = (bots || []).filter((b) => isOnTeam(b, tm.id));
        const role = botRoles(teamBots, tm.ws)[bot.id] || "Not in the workflow";
        return {
          id: tm.id,
          name: tm.name,
          ws: tm.ws || { id: tm.id, name: tm.name },
          place: placeText(role, ctx.workflowName),
          adds: teamAdds(role, ctx.team),
          folder: teamFolder(ctx.team),
        };
      });
  const warn = builtIn ? null : sharedFolderNote(teamRows);
  const name = bot.name || "Untitled bot";
  return (
    <div className="flex flex-col gap-4 min-w-0" data-testid="bot-summary">
      <Card variant="outline" padding="px-4 py-3">
        <div className="flex flex-col gap-3">
          <div className="flex flex-row items-center justify-between gap-3 min-w-0">
            <span className="flex flex-row items-center gap-3 min-w-0">
              <BotCharacter bot={bot} size={32}>
                <ChatAvatar
                  size="md"
                  color={builtIn ? "amber" : avatarFamily(bot)}
                >
                  {initialsOf(bot.name)}
                </ChatAvatar>
              </BotCharacter>
              <h3
                className={`text-sm font-semibold truncate ${t.text}`}
                data-testid="bot-summary-name"
              >
                {name}
              </h3>
            </span>
            <span className="flex flex-row items-center gap-3 flex-shrink-0">
              {builtIn ? (
                <StatusBadge dot={false} state="neutral">
                  Built into Dash · view only
                </StatusBadge>
              ) : null}
              <Button2
                disabled={builtIn}
                tooltip={builtIn ? BUILT_IN_REASON : undefined}
                ariaLabel={`Edit bot ${name}`}
                onClick={builtIn ? undefined : () => onEdit(bot.id)}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon icon="pen" />
                  Edit bot
                </span>
              </Button2>
            </span>
          </div>
          <div
            className="grid gap-x-3 gap-y-2 text-sm"
            style={{ gridTemplateColumns: "96px minmax(0,1fr)" }}
            data-testid="bot-summary-rows"
          >
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <span className={`text-xs ${t.muted}`}>{k}</span>
                <span className={`min-w-0 truncate ${t.text}`}>{v}</span>
              </React.Fragment>
            ))}
          </div>
        </div>
      </Card>
      <Card
        variant="outline"
        title="On these teams"
        padding="px-4 py-3"
        testId="bot-summary-teams"
      >
        {teamRows.length ? (
          teamRows.map((tm) => (
            <ListRow
              key={tm.id}
              testId="bot-team-row"
              title={`${tm.name} · ${tm.place}`}
              meta={tm.adds || null}
              control={
                <span className="flex flex-row items-center gap-2">
                  {tm.id !== "dash" ? (
                    <>
                      <TeamSetupBadge status={setupOf(tm.id)} compact />
                      {needsOf(tm.id) ? (
                        <span
                          data-testid="team-needs-count"
                          title={`${needsOf(tm.id)} need${needsOf(tm.id) === 1 ? "s" : ""} you`}
                        >
                          <StatusBadge
                            state="warning"
                            size="xs"
                            dot={false}
                            label={String(needsOf(tm.id))}
                          />
                        </span>
                      ) : null}
                    </>
                  ) : null}
                  <Button2
                    size="sm"
                    title="Open"
                    ariaLabel={`Open ${name} on ${tm.name}`}
                    disabled={tm.id === "dash" && !onOpenDashTeam}
                    onClick={
                      tm.id === "dash"
                        ? onOpenDashTeam || undefined
                        : () => onOpenTeam(tm.ws, bot.id)
                    }
                  />
                </span>
              }
            />
          ))
        ) : (
          <Caption block>Not on a dashboard yet.</Caption>
        )}
      </Card>
      {warn ? (
        <AlertBanner
          variant="warning"
          size="compact"
          quiet
          animate={false}
          message={warn}
        />
      ) : null}
    </div>
  );
};
