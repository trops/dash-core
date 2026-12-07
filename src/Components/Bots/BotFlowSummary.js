import React from "react";
import { Button, Button3, SectionLabel } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { BotAvatar } from "./BotAvatar";
import { STATUS_DOT, triggerSummary } from "./teamUtils";
import { eventText, runsAfter, thenTriggers } from "./teamDiagram";

/**
 * BotFlowSummary — the side panel beside the team diagram (bot-teams PRD
 * TEAM-014 AC4): the selected bot, what it runs after, its own checks
 * (bot-checks CHK-002), what it triggers, and the way into its
 * Conversation / Activity / Settings.
 *
 * @param {object[]} team  the dashboard's bots, lead included
 */
export const BotFlowSummary = ({
  bot,
  team = [],
  nameOf = () => null,
  status = "Idle",
  onOpen,
  onRunNow,
  onOpenChecks = null,
  // In place of Run now: the bot's run controls (BotRunControls), for a
  // view that runs it itself (the Bots view's list, DASH-287).
  runControls = null,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  if (!bot) return null;
  const isLead = bot.role === "lead";
  const after = isLead ? [] : runsAfter(bot, team, nameOf);
  const triggers = isLead ? [] : thenTriggers(bot.id, team);
  const providers = isLead ? [] : bot.mcpServers || [];
  const checks = isLead ? [] : (bot.checks && bot.checks.steps) || [];
  const dot = STATUS_DOT[status] || STATUS_DOT.Idle;

  const item = (key, text) => (
    <div
      key={key}
      className={`text-sm rounded-lg border px-3 py-2 ${hairline}`}
    >
      {text}
    </div>
  );

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-row items-center gap-3">
        <BotAvatar bot={bot} large />
        <div className="min-w-0">
          <div className={`text-base font-semibold ${strong}`}>{bot.name}</div>
          <div
            className={`flex flex-row items-center gap-1.5 text-xs ${muted}`}
          >
            <span className={`h-2 w-2 rounded-full ${dot}`} />
            {status}
            {isLead ? " · Team lead" : ` · ${triggerSummary(bot)}`}
          </div>
        </div>
      </div>

      {providers.length ? (
        <div className="flex flex-col gap-1">
          <SectionLabel text="Providers" />
          <span className="text-sm">{providers.join(", ")}</span>
        </div>
      ) : null}

      {isLead ? (
        <span className={`text-sm ${muted}`}>
          The lead answers questions and drafts bots; other bots don't trigger
          it.
        </span>
      ) : (
        <>
          <div data-testid="runs-after" className="flex flex-col gap-2">
            <SectionLabel text="Runs after" />
            {after.length ? (
              after.map((a, i) =>
                item(
                  `a${i}`,
                  `${a.name}${a.offTeam ? " (other dashboard)" : ""} · ${eventText(a.event)}`,
                ),
              )
            ) : (
              <span className={`text-sm ${muted}`}>
                Nothing — runs manually or on its schedule.
              </span>
            )}
          </div>
          <div data-testid="checks" className="flex flex-col gap-2">
            <div className="flex flex-row items-center gap-2">
              <span className="flex-1">
                <SectionLabel text="Checks" />
              </span>
              {onOpenChecks ? (
                <Button3
                  title={checks.length ? "Edit" : "Add checks"}
                  size="sm"
                  onClick={onOpenChecks}
                />
              ) : null}
            </div>
            {checks.length ? (
              checks.map((s, i) => item(`c${i}`, s.name))
            ) : (
              <span className={`text-sm ${muted}`}>
                None — its work goes straight on.
              </span>
            )}
          </div>
          <div data-testid="then-triggers" className="flex flex-col gap-2">
            <SectionLabel text="Then triggers" />
            {triggers.length ? (
              triggers.map((t, i) =>
                item(`t${i}`, `${t.name} · ${eventText(t.event)}`),
              )
            ) : (
              <span className={`text-sm ${muted}`}>
                Nothing yet — no bot runs after this one.
              </span>
            )}
          </div>
        </>
      )}

      <div className="flex flex-row flex-wrap gap-2">
        {/* Run now first, so it's the one that never wraps away (DASH-182). */}
        {!isLead
          ? runControls || (
              <Button title="Run now" size="sm" onClick={onRunNow} />
            )
          : null}
        {/* Only the lead is asked — in its conversation (release 6b). */}
        {isLead ? (
          <Button3
            title="Ask the lead"
            size="sm"
            onClick={() => onOpen && onOpen("conversation")}
          />
        ) : null}
        <Button3
          title="Activity"
          size="sm"
          onClick={() => onOpen && onOpen("activity")}
        />
        <Button3
          title="Settings"
          size="sm"
          onClick={() => onOpen && onOpen("settings")}
        />
      </div>
    </div>
  );
};

export default BotFlowSummary;
