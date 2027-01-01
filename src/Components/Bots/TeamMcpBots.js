import React, { useEffect, useRef, useState } from "react";
import { Switch, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/**
 * TeamMcpBots — "MCP clients can manage this team's bots" on a team's page
 * (DASH-244). Letting an MCP client (Claude Code, another app) list,
 * create and change a team's bots took three settings in two places: the
 * MCP server on, its Bots tools on, and the team's own choice. This row is
 * that choice, for this team only (DASH-373), and says plainly which
 * of the other two still stand in the way, with the way there. The Bots
 * tools stay a Settings switch: they're for every team.
 */

function api(name) {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi[name]
    : null;
}

export const MCP_BOTS_TITLE = "MCP clients can manage this team's bots";

/**
 * Is it on for this team? On for all teams (Settings › MCP Server) it is,
 * unless it was turned off here.
 * @param {{ allTeams?: boolean, teams?: string[], teamsOff?: string[] }|null} s
 *   bots.getMcpBotSettings()
 */
export function teamTakesMcpBots(s, workspaceId) {
  const has = (ids) => (ids || []).map(String).includes(String(workspaceId));
  if (!s) return false;
  return s.allTeams ? !has(s.teamsOff) : has(s.teams);
}

/**
 * What the row says under its switch.
 * @param {{ on: boolean, running: boolean|null, botToolsOn: boolean|null,
 *   asksPassphrase: boolean }} s
 * @returns {{ text: string, blocked: boolean }}
 */
export function mcpBotsLine({ on, running, botToolsOn, asksPassphrase }) {
  if (!on) {
    return {
      text: "Off: MCP clients like Claude Code can't see or change this team's bots.",
      blocked: false,
    };
  }
  const missing = [];
  if (running === false) missing.push("Dash's MCP server is off");
  if (botToolsOn === false) missing.push("its Bots tools are off");
  if (missing.length) {
    return {
      text: `On for this team, but ${missing.join(" and ")}: turn ${missing.length === 1 ? "it" : "them"} on in Settings › MCP Server.`,
      blocked: true,
    };
  }
  return {
    text: `MCP clients can list, create and change this team's bots${asksPassphrase ? ", each change asking for your passphrase" : ""}.`,
    blocked: false,
  };
}

export const TeamMcpBots = ({
  workspaceId,
  onOpenMcpSettings = null,
  flat = false,
}) => {
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const current = useRef(workspaceId);
  current.current = workspaceId;

  const load = async () => {
    const bots = api("bots");
    const server = api("mcpDashServer");
    if (!bots || !bots.getMcpBotSettings || workspaceId == null) return;
    try {
      const [s, st, tools] = await Promise.all([
        bots.getMcpBotSettings(),
        server && server.getStatus ? server.getStatus() : null,
        server && server.listTools ? server.listTools() : null,
      ]);
      const list = Array.isArray(tools)
        ? tools
        : (tools && tools.tools) || null;
      const botTools = Array.isArray(list)
        ? list.filter((t) => t && t.group === "bots")
        : [];
      if (current.current !== workspaceId) return;
      setState({
        on: teamTakesMcpBots(s, workspaceId),
        asksPassphrase: !!(s && s.asksPassphrase),
        running: st ? !!st.running : null,
        botToolsOn: botTools.length ? botTools.some((t) => t.on) : null,
      });
    } catch (_e) {
      // The row stays hidden when Dash can't say.
    }
  };

  useEffect(() => {
    setError(null);
    setState(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const change = async (next) => {
    const bots = api("bots");
    if (!bots || !bots.setTakesMcpBots) return;
    setError(null);
    setState((s) => ({ ...s, on: next }));
    try {
      await bots.setTakesMcpBots(workspaceId, next);
      load();
    } catch (err) {
      setState((s) => ({ ...s, on: !next }));
      setError((err && err.message) || "Couldn't change it. Try again.");
    }
  };

  if (!state) return null;
  const line = mcpBotsLine(state);
  return (
    <div
      className={`flex flex-row items-center gap-4 ${flat ? "py-2" : `px-4 py-3 border-t ${hairline}`}`}
      data-testid="team-mcp-bots"
    >
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{MCP_BOTS_TITLE}</span>
        <span
          className={`text-xs ${line.blocked ? status.warning.text : muted}`}
          data-testid="team-mcp-bots-line"
        >
          {line.text}
        </span>
        {line.blocked && onOpenMcpSettings ? (
          <button
            type="button"
            className={`self-start text-xs underline ${muted}`}
            onClick={onOpenMcpSettings}
          >
            Open Settings › MCP Server
          </button>
        ) : null}
        {error ? (
          <span className={`text-xs ${status.error.text}`}>{error}</span>
        ) : null}
      </span>
      <Switch checked={state.on} onChange={change} ariaLabel={MCP_BOTS_TITLE} />
    </div>
  );
};

export default TeamMcpBots;
