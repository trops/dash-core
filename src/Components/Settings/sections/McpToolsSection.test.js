/**
 * @jest-environment jsdom
 *
 * Settings › MCP Server › Tools (DASH-37): the grid of checkboxes, its
 * counts, Safe only / Select all and each tool's ⓘ (DASH-373). They wait
 * for the page's Save (DASH-305).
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
      <McpToolsSection />
    </PageDrafts>,
  );
const box = (name) => screen.getByRole("checkbox", { name });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

const TOOLS = [
  {
    name: "list_bots",
    risk: "safe",
    description: "List the bots. More words.",
    group: "bots",
    groupLabel: "Bots",
    on: false,
    defaultOff: true,
  },
  {
    name: "create_bot",
    risk: "careful",
    description: "Make a bot.",
    group: "bots",
    groupLabel: "Bots",
    on: false,
    defaultOff: true,
  },
  {
    name: "list_dashboards",
    risk: "safe",
    description: "List dashboards.",
    group: "dashboards",
    groupLabel: "Dashboards",
    on: true,
    defaultOff: false,
  },
  {
    name: "get_dashboard",
    risk: "risky",
    riskWhy: "It shows everything.",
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
  window.mainApi = { mcpDashServer: mcp };
  return { mcp };
}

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
  expect(
    screen.getByText(
      "What MCP clients connected to Dash can do. A tool that's off isn't offered to them at all.",
    ),
  ).toBeInTheDocument();
  // A description shows from its ⓘ, its first sentence only.
  expect(screen.queryByText("List the bots.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "About list_bots" }));
  expect(screen.getByRole("note")).toHaveTextContent(/^List the bots\.$/);
});

test("a tool's box waits for Save; the count follows at once", async () => {
  const { mcp } = installApi();
  renderTools();
  fireEvent.click(await screen.findByRole("checkbox", { name: "list_bots" }));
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

test("Discard puts a tool's box back", async () => {
  installApi();
  renderTools();
  const sw = await screen.findByRole("checkbox", { name: "list_bots" });
  fireEvent.click(sw);
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(screen.getByRole("checkbox", { name: "list_bots" })).not.toBeChecked();
});

test("every group is open, and nothing is about teams", async () => {
  const { mcp } = installApi();
  renderTools();
  await screen.findByTestId("mcp-tools-count");
  expect(screen.getAllByRole("checkbox")).toHaveLength(4);
  expect(screen.queryByText("Choose")).toBeNull();
  expect(screen.queryByText("Which teams")).toBeNull();
  fireEvent.click(box("get_dashboard"));
  save();
  await waitFor(() =>
    expect(mcp.setToolOn).toHaveBeenCalledWith("get_dashboard", false),
  );
});

test("Safe only and Select all set every tool, and wait for Save", async () => {
  const { mcp } = installApi();
  renderTools();
  fireEvent.click(await screen.findByRole("button", { name: "Safe only" }));
  expect(box("list_bots")).toBeChecked();
  expect(box("create_bot")).not.toBeChecked();
  expect(box("get_dashboard")).not.toBeChecked();
  expect(screen.getByTestId("mcp-tools-count")).toHaveTextContent("2 of 4 on");
  fireEvent.click(screen.getByRole("button", { name: "Select all" }));
  expect(screen.getByTestId("mcp-tools-count")).toHaveTextContent("4 of 4 on");
  expect(mcp.setToolOn).not.toHaveBeenCalled();
  save();
  // Only what changed is saved.
  await waitFor(() => expect(mcp.setToolOn).toHaveBeenCalledTimes(2));
  expect(mcp.setToolOn).toHaveBeenCalledWith("list_bots", true);
  expect(mcp.setToolOn).toHaveBeenCalledWith("create_bot", true);
});

test("the ⓘ says what a tool does, and why a risky one is", async () => {
  installApi();
  renderTools();
  fireEvent.click(
    await screen.findByRole("button", { name: "About get_dashboard" }),
  );
  expect(screen.getByRole("note")).toHaveTextContent(
    "One dashboard.It shows everything.",
  );
});

test("a tool is marked only while it's on, and a safe one never", async () => {
  installApi();
  renderTools();
  await screen.findByTestId("mcp-tools-count");
  const tool = (name) => screen.getByTestId(`mcp-tool-${name}`);
  expect(tool("create_bot")).not.toHaveTextContent("Be careful");
  fireEvent.click(box("create_bot"));
  expect(tool("create_bot")).toHaveTextContent("Be careful");
  expect(tool("get_dashboard")).toHaveTextContent("Risky");
  fireEvent.click(box("get_dashboard"));
  expect(tool("get_dashboard")).not.toHaveTextContent("Risky");
  fireEvent.click(box("list_bots"));
  expect(tool("list_bots")).not.toHaveTextContent("Safe");
});

test("a tool that fails says so", async () => {
  const { mcp } = installApi();
  mcp.setToolOn.mockRejectedValueOnce(new Error("nope"));
  renderTools();
  fireEvent.click(await screen.findByRole("checkbox", { name: "create_bot" }));
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't turn create_bot on. Try again.",
  );
});
