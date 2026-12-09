import React, { useEffect, useState } from "react";
import { Button2, Card, useDashTokens } from "@trops/dash-react";
import { lineBots } from "../Workflow/workflowModel";
import { bold } from "./parts";

/**
 * The workflows a bot is a step in (the Bot settings board's Used in,
 * DASH-313). A dashboard's workflow is its team's line of bots
 * (workflowModel): a bot on it is step N of "<workflow name>". Pure.
 *
 * @param {object} bot
 * @param {object[]} bots  every bot
 * @param {object[]} workspaces  dashboards ({ id, name })
 * @param {object} [names]  { [workspaceId]: its workflow's name } (team
 *   settings' workflowName); the dashboard's name otherwise
 * @returns {Array<{ key, name, dash, step, ws }>}
 */
export function usedIn(bot, bots = [], workspaces = [], names = {}) {
  if (!bot || bot.role === "lead") return [];
  const wsId = bot.workspaceId;
  if (wsId === null || wsId === undefined || wsId === "") return [];
  const team = (bots || []).filter(
    (b) => b && String(b.workspaceId) === String(wsId),
  );
  const step = lineBots(team).findIndex((b) => b.id === bot.id);
  if (step < 0) return [];
  const ws = (workspaces || []).find((w) => String(w.id) === String(wsId)) || {
    id: wsId,
    name: "Its dashboard",
  };
  return [
    {
      key: String(wsId),
      name: (names && names[String(wsId)]) || ws.name,
      dash: ws.name,
      step: step + 1,
      ws,
    },
  ];
}

/** Its dashboard's workflow name (team settings), read once. */
function useWorkflowNames(bot) {
  const [names, setNames] = useState({});
  const wsId = bot ? bot.workspaceId : null;
  useEffect(() => {
    let alive = true;
    const b = typeof window !== "undefined" && window.mainApi?.bots;
    if (!b || !b.getTeamSettings || wsId === null || wsId === undefined)
      return undefined;
    Promise.resolve(b.getTeamSettings(wsId))
      .then((s) => {
        if (alive && s && s.workflowName)
          setNames({ [String(wsId)]: s.workflowName });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [wsId]);
  return names;
}

/**
 * Used in: one row per workflow it's a step in — its name, the dashboard
 * and the step — with Open (that workflow). Read-only.
 */
export const UsedInPage = ({
  bot,
  bots = [],
  workspaces = [],
  onOpenInBotsView = null,
}) => {
  const t = useDashTokens();
  const names = useWorkflowNames(bot);
  const rows = usedIn(bot, bots, workspaces, names);
  const name = bot.name || "This bot";
  const empty =
    bot.role === "lead"
      ? `${name} is its dashboard's lead: it answers you and drafts bots, and is a step in no workflow.`
      : bot.workspaceId === null ||
          bot.workspaceId === undefined ||
          bot.workspaceId === ""
        ? `${name} is on no dashboard: you talk to it directly.`
        : `${name} isn't a step in its dashboard's workflow yet.`;
  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-hidden"
      testId="bot-used-in"
    >
      {rows.length === 0 ? (
        <div className={`px-3 py-2.5 text-sm ${t.muted}`}>{empty}</div>
      ) : null}
      {rows.map((r, i) => (
        <div key={r.key} className={i ? `border-t ${t.hairline}` : ""}>
          {/* The board's row: name, where and which step, then Open. */}
          <div
            className="flex flex-row items-center gap-2.5 min-h-9 px-3 py-1.5 text-sm"
            data-testid="used-in-row"
          >
            <span className={`flex-1 min-w-0 truncate ${t.text}`}>
              {bold(r.name)}
              <span className={t.muted}>{` · ${r.dash}, step ${r.step}`}</span>
            </span>
            {onOpenInBotsView ? (
              <Button2
                size="sm"
                title="Open"
                ariaLabel={`Open ${r.name}`}
                onClick={() => onOpenInBotsView(r.ws, bot.id)}
              />
            ) : null}
          </div>
        </div>
      ))}
    </Card>
  );
};

export default UsedInPage;
