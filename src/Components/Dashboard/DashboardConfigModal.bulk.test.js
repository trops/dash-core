/**
 * Behaviour pins that used to be source regexes (DASH-289 review):
 * - Connections' "Default for this dashboard" (DASH-335, replacing "Every
 *   widget") sets one account; a widget that picked another keeps it;
 * - Notifications lists each widget once on a legacy dashboard whose
 *   pages[0].layout is its layout, alphabetised by title.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardConfigModal } from "./DashboardConfigModal";
import { NotificationsPage } from "./SettingsPages/NotificationsPage";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn((component) =>
      /Slack/.test(component)
        ? {
            name: component.endsWith("B") ? "Beta" : "Alpha",
            notifications: [{ key: "msg", displayName: "New message" }],
          }
        : null,
    ),
  },
}));

const slack = (id, chosen) => ({
  id,
  uuidString: `w-${id}`,
  component: "trops.slack.Slack",
  dashboardId: 1,
  selectedProviders: chosen ? { slack: chosen } : {},
});

afterEach(() => {
  delete window.mainApi;
});

it("Default for this dashboard replaces Every widget: one account, widgets that picked another keep it (34)", () => {
  const onSaveAll = jest.fn();
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={() => {}}
      workspace={{
        id: 1,
        name: "D",
        layout: [slack(1, "Slack"), slack(2, null)],
      }}
      appProviders={{
        Slack: { type: "slack" },
        "Slack Dash Comms": { type: "slack" },
      }}
      providersLoaded
      getWidgetRequirements={() => [{ type: "slack", required: true }]}
      getWidgetConfig={() => null}
      onSaveBindings={() => {}}
      onSaveListeners={() => {}}
      onSaveAll={onSaveAll}
    />,
  );
  expect(screen.queryByLabelText("Provider for every slack widget")).toBeNull();
  fireEvent.change(screen.getByLabelText("Slack account for this dashboard"), {
    target: { value: "Slack Dash Comms" },
  });
  const rows = screen.getAllByTestId("provider-row");
  // The widget that picked Slack keeps it; the other follows the dashboard.
  expect(within(rows[0]).getByRole("combobox")).toHaveValue("Slack");
  expect(within(rows[1]).getByRole("combobox")).toHaveValue("");
  expect(
    within(rows[1]).getByText("Dashboard default (Slack Dash Comms)"),
  ).toBeInTheDocument();
  expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
    "1 unsaved change",
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSaveAll.mock.calls[0][0]).toMatchObject({
    accounts: { slack: "Slack Dash Comms" },
    bindings: [],
  });
});

it("Notifications: each widget once on a legacy dashboard, by title", async () => {
  window.mainApi = {
    notifications: {
      getPreferences: jest.fn().mockResolvedValue({ instances: {} }),
      setPreferences: jest.fn(),
    },
  };
  const layout = [
    { id: 2, uuid: "u-2", component: "trops.slack.SlackB" },
    { id: 1, uuid: "u-1", component: "trops.slack.SlackA" },
  ];
  render(
    <NotificationsPage
      workspace={{ id: 1, layout, pages: [{ id: "p", layout }] }}
    />,
  );
  const page = await screen.findByTestId("notifications-page");
  const titles = within(page)
    .getAllByRole("switch")
    .map((s) => s.getAttribute("aria-label"));
  expect(titles).toEqual(["Alpha: New message", "Beta: New message"]);
});
