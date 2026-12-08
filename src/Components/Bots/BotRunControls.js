import React, { useMemo, useState } from "react";
import { Button3, ButtonIcon3 } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useBotContacts } from "./useBotContacts";
import { useTeamSetup } from "./useTeamSetup";
import { cantStartText } from "../../utils/teamSetupStatus";

/**
 * A bot's primary controls (DASH-182): Run now, Turn on / Pause, and Stop
 * while it runs. They show at every width of every view of a bot (the
 * panel beside the team diagram, BotPage, BotPageModal): their group never
 * shrinks or wraps apart, and comes first so secondary actions are the
 * ones that wrap.
 */

const EMPTY = [];

/**
 * useBotRun — what the controls need for one bot, from useBotContacts()'s
 * `c`: whether it runs / is paused / is over budget, and Run now (a paused
 * bot's is a test run; a team that isn't set up says why, DASH-119),
 * Pause / Turn on and Stop. Safe with no bot (call it before an early
 * return).
 *
 * @param {object|null} bot
 * @param {object} c  useBotContacts()
 * @param {() => void} [onChanged]  after Turn on / Pause (the host's list)
 */
export function useBotRun(bot, c, onChanged = null) {
  const [runStatus, setRunStatus] = useState(null);
  // Run now refused: the team isn't set up (DASH-119), { botId } to fix.
  const [runFix, setRunFix] = useState(null);
  const bots = (c && c.bots) || EMPTY;
  const teamWs =
    bot && bot.role !== "lead" && bot.system !== "dash-team"
      ? bot.workspaceId
      : null;
  const teamBots = useMemo(
    () =>
      teamWs === null || teamWs === undefined || teamWs === ""
        ? EMPTY
        : bots.filter((b) => b && String(b.workspaceId) === String(teamWs)),
    [bots, teamWs],
  );
  const teamSetup = useTeamSetup(teamWs, teamBots);

  const id = bot ? bot.id : null;
  const running = ((c && c.running) || EMPTY).map((r) => (r && r.id) || r);
  const isRunning = id !== null && running.includes(id);
  const isPaused = !!(id !== null && c && c.paused && c.paused.has(id));
  const budget = ((c && c.budgets) || {})[id] || null;
  const isOver = !!(budget && budget.over);
  const isLead = !!(bot && bot.role === "lead");

  async function setPaused(pause) {
    await c.setBotPaused(id, pause);
    if (onChanged) onChanged();
  }
  async function togglePause() {
    await setPaused(!isPaused);
    setRunStatus(null);
  }

  async function runNow() {
    const b = window.mainApi && window.mainApi.bots;
    if (!bot || !b || !b.run) return;
    const wasPaused = isPaused;
    // A team that isn't set up can't take work: say why, and where.
    const cant = cantStartText(teamSetup);
    if (cant) {
      setRunStatus(cant);
      setRunFix(teamSetup.first || null);
      return;
    }
    setRunFix(null);
    setRunStatus("Running…");
    try {
      const res = await b.run(id);
      if (res && res.skipped) {
        setRunStatus(`It didn't run: ${res.reason || "it was skipped"}.`);
      } else if (
        res &&
        (res.status === "stopped" || res.status === "interrupted")
      ) {
        // Stopped by you (or Dash quitting) before it finished.
        setRunStatus("It was stopped before it finished.");
      } else if (res && res.status === "failed") {
        setRunStatus(`The run failed: ${res.error || "no details"}.`);
      } else {
        setRunStatus(
          wasPaused
            ? `It worked. ${bot.name} is still paused — turn it on?`
            : "It worked.",
        );
      }
    } catch (err) {
      setRunStatus((err && err.message) || "Couldn't start the bot.");
    }
  }

  return {
    isRunning,
    isPaused,
    isOver,
    // The lead is talked to, not run (lead-workspace release 6b); Dash
    // hands a Dash team role its work (DASH-297).
    canRun: !!bot && !isLead && bot.system !== "dash-team",
    canPause: !!bot && !isLead && !!(c && c.setBotPaused),
    canStop: isRunning && !!(c && c.stop),
    runNow,
    togglePause,
    setPaused,
    stop: () => c && c.stop && c.stop(id),
    runStatus,
    setRunStatus,
    runFix,
    setRunFix,
  };
}

/**
 * BotRunButtons — Stop (while running), Run now, Turn on / Pause, as one
 * group that never shrinks, wraps apart or clips.
 *
 * @param {object} run  useBotRun()
 */
export const BotRunButtons = ({ run, icons = false }) => {
  if (!run || (!run.canRun && !run.canPause && !run.canStop)) return null;
  // The Bot settings window's title bar (DASH-287): the same controls as
  // icon buttons, Run now first and filled.
  if (icons) {
    return (
      <div
        className="flex flex-row flex-nowrap flex-shrink-0 items-center gap-2"
        data-testid="bot-run-controls"
      >
        {run.canRun ? (
          <ButtonIcon3
            icon="play"
            variant="primary"
            ariaLabel="Run now"
            tooltip="Run now"
            disabled={run.isRunning || run.isOver}
            onClick={run.runNow}
          />
        ) : null}
        {run.canStop ? (
          <ButtonIcon3
            icon="stop"
            variant="outline"
            ariaLabel="Stop"
            tooltip="Stop"
            onClick={run.stop}
          />
        ) : null}
        {run.canPause ? (
          <ButtonIcon3
            icon={run.isPaused ? "power-off" : "pause"}
            variant="outline"
            ariaLabel={run.isPaused ? "Turn on" : "Pause"}
            tooltip={run.isPaused ? "Turn on" : "Pause"}
            onClick={run.togglePause}
          />
        ) : null}
      </div>
    );
  }
  return (
    <div
      className="flex flex-row flex-nowrap flex-shrink-0 items-center gap-2"
      data-testid="bot-run-controls"
    >
      {run.canStop ? (
        <Button3 title="Stop" size="sm" onClick={run.stop} />
      ) : null}
      {run.canRun ? (
        <Button3
          title="Run now"
          size="sm"
          disabled={run.isRunning || run.isOver}
          onClick={run.runNow}
        />
      ) : null}
      {run.canPause ? (
        <Button3
          title={run.isPaused ? "Turn on" : "Pause"}
          size="sm"
          onClick={run.togglePause}
        />
      ) : null}
    </div>
  );
};

/**
 * BotRunControls — the controls with what Run now said, for a view that
 * isn't a BotPage (the panel beside the team diagram). "Finish setup ›"
 * opens the bot to fix in Settings (a dash:open-bot event, or onOpenBot).
 *
 * @param {object} bot
 * @param {(botId, tab) => void} [onOpenBot]
 */
export const BotRunControls = ({ bot, onOpenBot = null }) => {
  const { muted, strong } = useConfigTokens();
  const c = useBotContacts();
  const run = useBotRun(bot, c);
  if (!bot || bot.role === "lead") return null;
  return (
    <div className="flex flex-col gap-1.5">
      <BotRunButtons run={run} />
      {run.runStatus ? (
        <span className={`text-xs ${muted}`} data-testid="bot-run-status">
          {run.runStatus}
          {run.runFix ? (
            <>
              {" "}
              <button
                type="button"
                data-testid="bot-run-fix"
                className={`underline ${strong}`}
                onClick={() => {
                  const id = run.runFix.botId;
                  run.setRunFix(null);
                  run.setRunStatus(null);
                  if (onOpenBot) onOpenBot(id, "settings");
                  else
                    window.dispatchEvent(
                      new CustomEvent("dash:open-bot", {
                        detail: { botId: id, tab: "settings" },
                      }),
                    );
                }}
              >
                Finish setup ›
              </button>
            </>
          ) : null}
        </span>
      ) : null}
    </div>
  );
};

export default BotRunControls;
