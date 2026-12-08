/**
 * One Save carries every kind of change (DASH-289 review): provider choices,
 * listener changes and widget settings staged on three pages reach the host
 * in one onSaveAll call, and applyDashboardSettings puts all three on the
 * same workspace (each handler starting from the same workspace used to
 * keep only the last).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardConfigModal } from "./DashboardConfigModal";
import { applyDashboardSettings } from "../../utils/applyDashboardSettings";
import { forEachWidget } from "../../utils/providerResolution";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn().mockReturnValue(null),
  },
}));

const folder = { folder: { type: "text", displayName: "Folder" } };
const configs = {
  "trops.jira.OpenTickets": {
    name: "Open tickets",
    events: ["ticketSelected"],
    eventHandlers: ["onSprintSelected"],
    userConfig: folder,
  },
  "trops.github.PullRequests": {
    name: "Pull requests",
    events: ["prSelected"],
    eventHandlers: ["onTicketSelected"],
    userConfig: folder,
  },
};
const workspace = {
  id: 7,
  name: "Code Factory",
  layout: [
    {
      id: 1,
      uuidString: "w-1",
      component: "trops.jira.OpenTickets",
      dashboardId: 7,
      userPrefs: { folder: "a" },
    },
    {
      id: 2,
      uuidString: "w-2",
      component: "trops.github.PullRequests",
      dashboardId: 7,
      userPrefs: { folder: "b" },
    },
  ],
};
const menuItem = (name) =>
  within(screen.getAllByRole("navigation")[0]).getByRole("button", {
    name: new RegExp(`^${name}`),
  });

afterEach(() => {
  delete window.mainApi;
});

it("stages a provider, a listener and a widget setting, saves them in one call, all applied", async () => {
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue([]),
      listToolSources: jest.fn().mockResolvedValue([]),
    },
  };
  const onSaveAll = jest.fn();
  const onSaveBindings = jest.fn();
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={() => {}}
      workspace={workspace}
      appProviders={{ "Jira Work": { type: "jira" } }}
      providersLoaded
      getWidgetRequirements={(c) =>
        c === "trops.jira.OpenTickets" ? [{ type: "jira", required: true }] : []
      }
      getWidgetConfig={(c) => configs[c] || null}
      onSaveBindings={onSaveBindings}
      onSaveListeners={() => {}}
      onSaveAll={onSaveAll}
    />,
  );
  // Providers
  fireEvent.change(screen.getByLabelText("Provider for every jira widget"), {
    target: { value: "Jira Work" },
  });
  // Listeners
  fireEvent.click(menuItem("Listeners"));
  fireEvent.click(
    within(await screen.findByTestId("listeners-events")).getByText(
      "ticketSelected",
    ),
  );
  fireEvent.click(
    screen.getByLabelText(
      "Pull requests onTicketSelected listens to ticketSelected",
    ),
  );
  // Widgets: the shared Folder field, applied to all
  fireEvent.click(menuItem("Widgets"));
  const detail = screen.getByTestId("widgets-detail");
  fireEvent.change(within(detail).getByRole("textbox"), {
    target: { value: "/shared" },
  });
  fireEvent.click(within(detail).getByText("Apply to all"));
  expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
    "4 unsaved changes",
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSaveAll).toHaveBeenCalledTimes(1);
  expect(onSaveBindings).not.toHaveBeenCalled();
  const changes = onSaveAll.mock.calls[0][0];
  expect(changes.bindings).toHaveLength(1);
  expect(changes.listeners.adds).toHaveLength(1);
  expect(changes.prefs).toHaveLength(2);

  const next = applyDashboardSettings(workspace, changes);
  const items = {};
  forEachWidget(next, (i) => {
    items[i.id] = i;
  });
  expect(items[1].selectedProviders).toEqual({ jira: "Jira Work" });
  expect(items[2].listeners).toEqual({
    onTicketSelected: ["trops.jira.OpenTickets[1].ticketSelected"],
  });
  expect(items[1].userPrefs.folder).toBe("/shared");
  expect(items[2].userPrefs.folder).toBe("/shared");
});

it("Every widget counts only the rows it really changes", () => {
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={() => {}}
      workspace={{
        ...workspace,
        layout: workspace.layout.map((i) =>
          i.id === 2 ? { ...i, selectedProviders: { jira: "Jira Work" } } : i,
        ),
      }}
      appProviders={{ "Jira Work": { type: "jira" } }}
      providersLoaded
      getWidgetRequirements={() => [{ type: "jira", required: true }]}
      getWidgetConfig={(c) => configs[c] || null}
      onSaveBindings={() => {}}
      onSaveListeners={() => {}}
    />,
  );
  fireEvent.change(screen.getByLabelText("Provider for every jira widget"), {
    target: { value: "Jira Work" },
  });
  expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
    "1 unsaved change",
  );
});
