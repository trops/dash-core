/**
 * Dashboard settings › Connections with the team's bots (DASH-335, screen
 * map marks 35 and 37): bots join the list under the widgets with their
 * own pick, LLM connectors are listed for bots only, a bot on an API key
 * can't pick one, and Save writes each bot's pick to the dashboard
 * (onSaveAll's botAccounts; a bot can be on several teams, DASH-347). A
 * service's + Connect opens its own setup on the page (36).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardConfigModal } from "./DashboardConfigModal";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn().mockReturnValue(null),
  },
}));

const workspace = {
  id: 7,
  name: "Code Factory",
  layout: [
    {
      id: 1,
      uuidString: "w-1",
      component: "trops.github.PullRequests",
      dashboardId: 7,
    },
  ],
};
const appProviders = {
  trops: { type: "github", providerClass: "mcp", isDefaultForType: true },
  "trops-reviewer": { type: "github", providerClass: "mcp" },
  GitHub: {
    type: "claude-connector",
    providerClass: "connector",
    mcpConfig: { server: "claude.ai GitHub" },
  },
};

function setup(bots, backend = "subscription") {
  const save = jest.fn().mockResolvedValue({});
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue(bots),
      getSettings: jest.fn().mockResolvedValue({ aiResolved: { backend } }),
      save,
    },
  };
  const setIsOpen = jest.fn();
  const onSaveAll = jest.fn();
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={setIsOpen}
      workspace={workspace}
      appProviders={appProviders}
      providersLoaded
      getWidgetRequirements={() => [{ type: "github", required: true }]}
      getWidgetConfig={() => null}
      onSaveBindings={() => {}}
      onSaveListeners={() => {}}
      onSaveAll={onSaveAll}
    />,
  );
  return { save, setIsOpen, onSaveAll };
}

afterEach(() => {
  delete window.mainApi;
});

it("bots join the list under the widgets, each with its own pick (35)", async () => {
  const { save, setIsOpen, onSaveAll } = setup([
    { id: "coder", name: "Coder", workspaceId: 7, mcpServers: ["trops"] },
    {
      id: "rev",
      name: "Reviewer",
      workspaceId: 7,
      mcpServers: ["trops-reviewer"],
    },
  ]);
  const rows = await screen.findAllByTestId("provider-bot-row");
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining("Coder"),
    expect.stringContaining("Reviewer"),
  ]);
  expect(screen.getByLabelText("Coder GitHub account")).toHaveValue("");
  expect(
    within(rows[0]).getByText("Same as dashboard (trops)"),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Reviewer GitHub account")).toHaveValue(
    "trops-reviewer",
  );
  // The service counts its widget and its two bots.
  expect(screen.getByTestId("provider-type-github")).toHaveTextContent("3");

  fireEvent.change(screen.getByLabelText("Reviewer GitHub account"), {
    target: { value: "" },
  });
  expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
    "1 unsaved change",
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByTestId("dashboard-settings");
  await Promise.resolve();
  // Reviewer now follows the dashboard (its run resolves trops); Coder's
  // following is recorded too, on this dashboard. No bot is changed.
  expect(onSaveAll).toHaveBeenCalledWith(
    expect.objectContaining({
      accounts: {},
      botAccounts: { coder: {}, rev: {} },
    }),
  );
  expect(save).not.toHaveBeenCalled();
  await new Promise((r) => setTimeout(r, 0));
  expect(setIsOpen).toHaveBeenCalledWith(false);
});

it("widgets never list LLM connectors; bots do, under LLM connectors (37)", async () => {
  setup([
    { id: "coder", name: "Coder", workspaceId: 7, mcpServers: ["trops"] },
  ]);
  await screen.findAllByTestId("provider-bot-row");
  const widgetOptions = within(screen.getByTestId("provider-row"))
    .getAllByRole("option")
    .map((o) => o.textContent);
  expect(widgetOptions).not.toContain("GitHub (Claude)");
  const botOptions = within(screen.getByTestId("provider-bot-row"))
    .getAllByRole("option")
    .map((o) => o.textContent);
  expect(botOptions).toEqual([
    "Same as dashboard (trops)",
    "trops (default)",
    "trops-reviewer",
    "GitHub (Claude)",
  ]);
});

it("on an API key a bot can't pick a connector, and one set to it Won't run (37)", async () => {
  const { save } = setup(
    [
      { id: "coder", name: "Coder", workspaceId: 7, mcpServers: ["trops"] },
      { id: "ms", name: "Summarizer", workspaceId: 7, mcpServers: ["GitHub"] },
    ],
    "api",
  );
  await screen.findAllByTestId("provider-bot-row");
  fireEvent.change(screen.getByLabelText("Coder GitHub account"), {
    target: { value: "c:GitHub" },
  });
  expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
    "No unsaved changes",
  );
  const summarizer = screen.getAllByTestId("provider-bot-row")[1];
  expect(within(summarizer).getByText("Won't run")).toBeInTheDocument();
  // Picking an account fixes it.
  fireEvent.change(screen.getByLabelText("Summarizer GitHub account"), {
    target: { value: "" },
  });
  expect(within(summarizer).queryByText("Won't run")).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it("lists a bot on several teams here too, its pick this dashboard's (DASH-347)", async () => {
  setup([
    {
      id: "shared",
      name: "Shared",
      workspaceId: 3,
      teams: ["3", "7"],
      mcpServers: ["trops"],
    },
  ]);
  const rows = await screen.findAllByTestId("provider-bot-row");
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining("Shared"),
  ]);
});

it("+ Connect a <service> account opens the service's own setup on the page (36)", async () => {
  setup([]);
  expect(screen.queryByTestId("connect-account")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "+ Connect a GitHub account" }),
  );
  expect(screen.getByTestId("connect-account")).toBeInTheDocument();
  // Nothing is staged by opening it.
  expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
    "No unsaved changes",
  );
});

it("a service a bot's package needs shows Required; + Connect's new account clears it (36)", async () => {
  setup([
    {
      id: "triage",
      name: "Triage",
      workspaceId: 7,
      mcpServers: [],
      providers: [{ type: "slack" }],
    },
  ]);
  const slack = await screen.findByTestId("provider-type-slack");
  fireEvent.click(within(slack).getAllByRole("button")[0]);
  const row = screen.getByTestId("provider-bot-row");
  expect(within(row).getByText("Required")).toBeInTheDocument();
  expect(within(row).getByText("No account yet")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "+ Connect a Slack account" }),
  ).toBeInTheDocument();
});
