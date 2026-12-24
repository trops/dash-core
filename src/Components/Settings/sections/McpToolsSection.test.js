/**
 * @jest-environment jsdom
 *
 * Settings › MCP Server › Tools (DASH-37): the counts, a tool's switch,
 * a group's Choose, and the bot tools' passphrase switch and teams. The
 * switches wait for the page's Save (DASH-305).
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("../../Dashboard/ConfigListRow", () => ({
  useConfigTokens: () => ({
    muted: "muted",
    strong: "strong",
    hairline: "hairline",
    fieldBg: "field",
  }),
}));

import { McpToolsSection } from "./McpToolsSection";
import { PageDrafts } from "../AppSettingsPage";

const renderTools = () =>
  render(
    <PageDrafts>
      <McpToolsSection workspaces={workspaces} />
    </PageDrafts>,
  );
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

const TOOLS = [
  {
    name: "list_bots",
    description: "List the bots. More words.",
    group: "bots",
    groupLabel: "Bots",
    on: false,
    defaultOff: true,
  },
  {
    name: "create_bot",
    description: "Make a bot.",
    group: "bots",
    groupLabel: "Bots",
    on: false,
    defaultOff: true,
  },
  {
    name: "list_dashboards",
    description: "List dashboards.",
    group: "dashboards",
    groupLabel: "Dashboards",
    on: true,
    defaultOff: false,
  },
  {
    name: "get_dashboard",
    description: "One dashboard.",
    group: "dashboards",
    groupLabel: "Dashboards",
    on: true,
    defaultOff: false,
  },
];

function installApi() {
  const mcp = {
    listTools: jest.fn().mockResolvedValue(TOOLS),
    setToolOn: jest.fn((name, on) =>
      Promise.resolve(TOOLS.map((t) => (t.name === name ? { ...t, on } : t))),
    ),
  };
  const bots = {
    getMcpBotSettings: jest
      .fn()
      .mockResolvedValue({ asksPassphrase: true, teams: ["1"] }),
    setAsksBotPassphrase: jest.fn((on) =>
      Promise.resolve({ asksPassphrase: on, teams: ["1"] }),
    ),
    setTakesMcpBots: jest.fn((id, on) =>
      Promise.resolve({
        asksPassphrase: true,
        teams: on ? ["1", String(id)] : [],
      }),
    ),
  };
  window.mainApi = { mcpDashServer: mcp, bots };
  return { mcp, bots };
}

const workspaces = [
  { id: 1, name: "Sales" },
  { id: 2, name: "Ops" },
];

afterEach(() => {
  delete window.mainApi;
});

test("shows the counts and the bots group first", async () => {
  installApi();
  renderTools();
  expect(await screen.findByTestId("mcp-tools-count")).toHaveTextContent(
    "2 of 4 on",
  );
  expect(screen.getByTestId("mcp-tools-count-Bots")).toHaveTextContent(
    "0 of 2 on",
  );
  expect(screen.getByTestId("mcp-tools-count-Dashboards")).toHaveTextContent(
    "2 of 2 on",
  );
  expect(screen.getByText("New · off by default")).toBeInTheDocument();
  expect(
    screen.getByText(
      "What MCP clients connected to Dash can do. A tool that's off isn't offered to them at all.",
    ),
  ).toBeInTheDocument();
  // Only the first sentence of a description.
  expect(screen.getByText("List the bots.")).toBeInTheDocument();
});

test("a tool's switch waits for Save; the count follows at once", async () => {
  const { mcp } = installApi();
  renderTools();
  fireEvent.click(await screen.findByRole("switch", { name: "list_bots" }));
  expect(mcp.setToolOn).not.toHaveBeenCalled();
  expect(screen.getByTestId("mcp-tools-count-Bots")).toHaveTextContent(
    "1 of 2 on",
  );
  expect(screen.getByTestId("mcp-tools-count")).toHaveTextContent("3 of 4 on");
  save();
  await waitFor(() =>
    expect(mcp.setToolOn).toHaveBeenCalledWith("list_bots", true),
  );
  await waitFor(() =>
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument(),
  );
});

test("Discard puts a tool's switch back", async () => {
  installApi();
  renderTools();
  const sw = await screen.findByRole("switch", { name: "list_bots" });
  fireEvent.click(sw);
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(screen.getByRole("switch", { name: "list_bots" })).not.toBeChecked();
});

test("other groups open with Choose", async () => {
  const { mcp } = installApi();
  renderTools();
  await screen.findByTestId("mcp-tools-count");
  expect(screen.queryByRole("switch", { name: "get_dashboard" })).toBeNull();
  fireEvent.click(screen.getByText("Choose"));
  fireEvent.click(screen.getByRole("switch", { name: "get_dashboard" }));
  save();
  await waitFor(() =>
    expect(mcp.setToolOn).toHaveBeenCalledWith("get_dashboard", false),
  );
  expect(screen.getByText("Done")).toBeInTheDocument();
});

test("the passphrase switch and Which teams save with Save", async () => {
  const { bots } = installApi();
  renderTools();
  const ask = await screen.findByRole("switch", {
    name: "Ask me before an app creates or changes a bot",
  });
  expect(ask).toBeChecked();
  fireEvent.click(ask);

  const sales = screen.getByRole("checkbox", { name: "Sales" });
  const ops = screen.getByRole("checkbox", { name: "Ops" });
  expect(sales).toBeChecked();
  expect(ops).not.toBeChecked();
  fireEvent.click(ops);
  expect(screen.getByRole("checkbox", { name: "Ops" })).toBeChecked();
  save();
  await waitFor(() =>
    expect(bots.setTakesMcpBots).toHaveBeenCalledWith(2, true),
  );
  expect(bots.setAsksBotPassphrase).toHaveBeenCalledWith(false);
});

test("All teams, including new ones: ticks and locks every team, saved once", async () => {
  const { bots } = installApi();
  renderTools();
  const all = await screen.findByRole("switch", {
    name: "All teams, including new ones",
  });
  expect(all).not.toBeChecked();
  fireEvent.click(all);
  const ops = screen.getByRole("checkbox", { name: "Ops" });
  expect(ops).toBeChecked();
  expect(ops).toBeDisabled();
  save();
  await waitFor(() =>
    expect(bots.setTakesMcpBots).toHaveBeenCalledWith("*", true),
  );
  expect(bots.setTakesMcpBots).toHaveBeenCalledTimes(1);
});

test("a switch that fails says so", async () => {
  const { mcp } = installApi();
  mcp.setToolOn.mockRejectedValueOnce(new Error("nope"));
  renderTools();
  fireEvent.click(await screen.findByRole("switch", { name: "create_bot" }));
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't turn create_bot on. Try again.",
  );
});

test("bot settings that can't be loaded say so", async () => {
  const { bots } = installApi();
  bots.getMcpBotSettings.mockRejectedValueOnce(new Error("nope"));
  renderTools();
  expect(
    await screen.findByTestId("mcp-bot-settings-failed"),
  ).toHaveTextContent("Couldn't load the passphrase and team settings");
  expect(
    screen.queryByRole("switch", {
      name: "Ask me before an app creates or changes a bot",
    }),
  ).toBeNull();
});
