import React, { useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  Card,
  FontAwesomeIcon,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { BotsCard } from "../Dashboard/SettingsPages/TeamBotsCard";
import { initialsOf } from "./botSummary";
import { McpRoutingLog } from "../Bots/McpTasksPanel";

/**
 * DashTeamTeamPage — the Dash team's Team page in Settings › Bots & teams
 * (DASH-340, C5; story "Bots And Teams Dash Team"). John, 2026-12-19: "why
 * should the Dash team be any different from teams users make?" So it's
 * laid out like a dashboard's Dashboard settings › Team:
 *
 *   Header          Dash team, Built into Dash · view only, Open
 *                   conversation (the Dash Lead's; kept)
 *   Bots            the Dash Lead, then Planner, Scout, Builder, Checker as
 *                   profile tiles (a tile shows its view-only summary), each
 *                   with Pause / Resume under it; Pause team / Resume team
 *                   in the card's header
 *   Routed via MCP  the tasks the Dash Lead routed (TEAM-016)
 *
 * Its approvals are in the lead's Inbox, like any team's. Its models are
 * set by Dash: no model picker (approved removal, DASH-340).
 *
 * @param {object} team  the botsTree() Dash team (unfiltered)
 * @param {object} all   useAllBots()
 * @param {(botId) => void} onPickBot  show that role's summary
 * @param {() => void} onOpenConversation  the Dash Lead's conversation
 */

// What each role does, under its name (the board's words).
const ROLE_WORDS = {
  dashlead: "Lead",
  planner: "plans",
  scout: "looks around",
  builder: "builds",
  checker: "checks",
};

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

export function dashTeamRoles(team) {
  const members = [team && team.lead, ...((team && team.allMembers) || [])]
    .filter(Boolean)
    .filter((b, i, a) => a.findIndex((x) => x.id === b.id) === i);
  // The board's order: the Dash Lead, then as they work.
  const order = ["dashlead", "planner", "scout", "builder", "checker"];
  return [
    ...order.map((r) => members.find((b) => b.role === r)),
    ...members.filter((b) => !order.includes(b.role)),
  ].filter(Boolean);
}

export const DashTeamTeamPage = ({
  team,
  all,
  onPickBot = () => {},
  onOpenConversation = null,
  onBack = null,
}) => {
  const [error, setError] = useState(null);
  // The board's initials: a word's first letter each ("DL", "Pl").
  const roles = dashTeamRoles(team).map((b) => ({
    ...b,
    initials: initialsOf(b.name),
  }));
  const allPaused = roles.length > 0 && roles.every((b) => !!b.paused);
  const statusOf = (id) => (all && all.statusOf ? all.statusOf(id) : "");

  const setPaused = async (bots, pause) => {
    const api = botsApi();
    if (!api) return;
    setError(null);
    try {
      for (const b of bots) {
        if (pause && api.pauseBot) await api.pauseBot(b.id);
        if (!pause && api.resumeBot) await api.resumeBot(b.id);
      }
    } catch (err) {
      setError((err && err.message) || "Couldn't change it. Try again.");
    }
    if (all && all.refresh) all.refresh();
  };

  return (
    <div
      className="flex flex-col gap-4 min-w-0 pt-2"
      data-testid="dash-team-team-page"
    >
      {/* The page's heading row, as the board: ← Bots & teams, the
          team's name, and Built into Dash · view only at the right. */}
      <div className="flex flex-row items-center gap-3 min-w-0">
        {onBack ? (
          <Button3 title={"\u2190 Bots & teams"} size="sm" onClick={onBack} />
        ) : null}
        <SubHeading as="h1" title="Dash team" padding={false} />
        <span className="flex-1" />
        {/* Kept from today's page (no spot on the board): the Dash Lead's
            conversation. */}
        {onOpenConversation && team && team.lead ? (
          <Button2
            size="sm"
            title="Open conversation"
            onClick={onOpenConversation}
          />
        ) : null}
        <StatusBadge dot={false} state="neutral" size="xs">
          Built into Dash · view only
        </StatusBadge>
      </div>
      <BotsCard
        bots={roles}
        loading={!!(all && all.loading)}
        roles={Object.fromEntries(
          roles.map((b) => [b.id, ROLE_WORDS[b.role] || null]),
        )}
        needsOf={() => null}
        statusOf={statusOf}
        onOpen={(id) => onPickBot(id)}
        headerActions={
          <Button2
            size="sm"
            ariaLabel={allPaused ? "Resume team" : "Pause team"}
            disabled={!roles.length}
            onClick={() =>
              setPaused(
                allPaused ? roles : roles.filter((b) => !b.paused),
                !allPaused,
              )
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <FontAwesomeIcon
                icon={allPaused ? "play" : "pause"}
                className="h-3 w-3"
              />
              {allPaused ? "Resume team" : "Pause team"}
            </span>
          </Button2>
        }
        under={(b) => (
          <Button3
            size="sm"
            title={b.paused ? "Resume" : "Pause"}
            ariaLabel={`${b.paused ? "Resume" : "Pause"} ${b.name}`}
            onClick={() => setPaused([b], !b.paused)}
          />
        )}
      />
      {error ? (
        <AlertBanner variant="error" size="compact" message={error} />
      ) : null}
      <Card
        variant="outline"
        title="Routed via MCP"
        padding="px-4 py-3"
        testId="dash-team-routed"
      >
        <McpRoutingLog
          bare
          empty={
            <span className="text-sm opacity-70">
              Nothing routed via MCP yet.
            </span>
          }
        />
      </Card>
    </div>
  );
};

export default DashTeamTeamPage;
