/**
 * TeamMcpBots (DASH-244): a team's own "MCP clients can manage this team's
 * bots" switch, saying which of Dash's other MCP settings still block it.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TeamMcpBots, mcpBotsLine, MCP_BOTS_TITLE } from "./TeamMcpBots";

describe("mcpBotsLine", () => {
  it("says what off means", () => {
    expect(mcpBotsLine({ on: false }).text).toMatch(/^Off: MCP clients/);
  });
  it("names what still blocks it, and where to fix it", () => {
    expect(
      mcpBotsLine({ on: true, running: false, botToolsOn: false }),
    ).toEqual({
      text: "On for this team, but Dash's MCP server is off and its Bots tools are off: turn them on in Settings › MCP Server.",
      blocked: true,
    });
    expect(
      mcpBotsLine({ on: true, running: true, botToolsOn: false }).text,
    ).toBe(
      "On for this team, but its Bots tools are off: turn it on in Settings › MCP Server.",
    );
  });
  it("says what a client may do once nothing blocks it", () => {
    expect(
      mcpBotsLine({
        on: true,
        running: true,
        botToolsOn: true,
        asksPassphrase: true,
      }),
    ).toEqual({
      text: "MCP clients can list, create and change this team's bots, each change asking for your passphrase.",
      blocked: false,
    });
  });
});

describe("TeamMcpBots", () => {
  let teams;
  let tools;
  beforeEach(() => {
    teams = [];
    tools = [{ name: "create_bot", group: "bots", on: false }];
    window.mainApi = {
      bots: {
        getMcpBotSettings: jest.fn(async () => ({
          asksPassphrase: true,
          teams,
        })),
        setTakesMcpBots: jest.fn(async (ws, on) => {
          teams = on
            ? [...teams, String(ws)]
            : teams.filter((t) => t !== String(ws));
        }),
      },
      mcpDashServer: {
        getStatus: jest.fn(async () => ({ running: true })),
        listTools: jest.fn(async () => tools),
      },
    };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  it("turns MCP on for this team and says the Bots tools still block it", async () => {
    const open = jest.fn();
    render(<TeamMcpBots workspaceId="ws1" onOpenMcpSettings={open} />);
    const sw = await screen.findByLabelText(MCP_BOTS_TITLE);
    expect(screen.getByTestId("team-mcp-bots-line")).toHaveTextContent(/^Off:/);
    fireEvent.click(sw);
    await waitFor(() =>
      expect(window.mainApi.bots.setTakesMcpBots).toHaveBeenCalledWith(
        "ws1",
        true,
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("team-mcp-bots-line")).toHaveTextContent(
        "its Bots tools are off",
      ),
    );
    fireEvent.click(screen.getByText("Open Settings › MCP Server"));
    expect(open).toHaveBeenCalled();
  });

  it("on for all teams: on, and this team can be turned off", async () => {
    let teamsOff = [];
    window.mainApi.bots.getMcpBotSettings = jest.fn(async () => ({
      asksPassphrase: false,
      allTeams: true,
      teams: [],
      teamsOff,
    }));
    window.mainApi.bots.setTakesMcpBots = jest.fn(async (ws, on) => {
      teamsOff = on ? [] : [String(ws)];
    });
    tools = [{ name: "create_bot", group: "bots", on: true }];
    render(<TeamMcpBots workspaceId="new" onOpenMcpSettings={jest.fn()} />);
    const sw = await screen.findByLabelText(MCP_BOTS_TITLE);
    expect(sw).toBeChecked();
    expect(screen.queryByText("Open Settings › MCP Server")).toBeNull();
    fireEvent.click(sw);
    await waitFor(() =>
      expect(window.mainApi.bots.setTakesMcpBots).toHaveBeenCalledWith(
        "new",
        false,
      ),
    );
    await waitFor(() => expect(sw).not.toBeChecked());
  });
});
