/**
 * Dashboard settings on the mockup layout (DASH-289; supersedes the
 * TEAM-011 restyle slices): a SettingsModal window titled with the
 * dashboard, a menu of pages with a search, one page at a time with its
 * heading, and a footer "N unsaved changes · Discard · Save". Staged edits
 * wait across pages; closing with some asks first.
 */
import React from "react";
import "@testing-library/jest-dom";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardConfigModal } from "./DashboardConfigModal";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn().mockReturnValue(null),
  },
}));

// The Team page (DASH-334) as a stand-in: what it stages (a count), its
// save (ok or not) and discard, so the window's footer can be checked here
// (TeamPage.test.js has the page itself).
const mockTeam = { save: jest.fn(async () => true), discard: jest.fn() };
jest.mock("./SettingsPages/TeamPage", () => {
  const React = require("react");
  return {
    TeamPage: ({ saveRef, onChangeCount, workspace }) => {
      saveRef.current = mockTeam;
      return React.createElement(
        "div",
        { "data-testid": "team-page-standin" },
        `team:${workspace.id}`,
        React.createElement(
          "button",
          { type: "button", onClick: () => onChangeCount(2) },
          "Stage two team changes",
        ),
      );
    },
  };
});

const fs = require("fs");
const path = require("path");

const workspace = {
  id: 42,
  name: "Kitchen Sink",
  layout: [
    {
      id: 1,
      uuidString: "w-slack-1",
      component: "SlackWidget",
      dashboardId: 42,
    },
    {
      id: 2,
      uuidString: "w-gmail-1",
      component: "GmailWidget",
      dashboardId: 42,
    },
  ],
};

const requirements = {
  SlackWidget: [{ type: "slack", required: true }],
  GmailWidget: [{ type: "gmail", required: false }],
};

function renderModal(props = {}) {
  const setIsOpen = jest.fn();
  const utils = render(
    <DashboardConfigModal
      isOpen
      setIsOpen={setIsOpen}
      workspace={workspace}
      appProviders={{ "Slack Work": { type: "slack" } }}
      getWidgetRequirements={(c) => requirements[c] || []}
      getWidgetConfig={() => ({})}
      onSaveBindings={() => {}}
      onSaveListeners={() => {}}
      {...props}
    />,
  );
  return { ...utils, setIsOpen };
}
const menu = () => screen.getAllByRole("navigation")[0];
const menuItem = (name) =>
  within(menu()).getByRole("button", { name: new RegExp(`^${name}`) });

afterEach(() => {
  delete window.mainApi;
});

// Services are listed by name (Gmail, then Slack): open Slack first.
function openSlack() {
  const row = screen.queryByTestId("provider-type-slack");
  if (row) fireEvent.click(within(row).getAllByRole("button")[0]);
}
function slackPick() {
  if (!screen.queryByLabelText("SlackWidget Slack account")) openSlack();
  return screen.getByLabelText("SlackWidget Slack account");
}

describe("Dashboard settings — window", () => {
  it("is titled with the dashboard and says what still needs a provider", () => {
    renderModal();
    expect(screen.getByText("Kitchen Sink settings")).toBeInTheDocument();
    expect(screen.getByTestId("config-unresolved")).toHaveTextContent(
      "1 widget needs a connection",
    );
  });

  // The screen map's menu (DASH-333, marks 13–16).
  it("has the screen map's menu, Connections open when asked", () => {
    renderModal();
    const items = within(menu())
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(items).toEqual([
      "General",
      "Widgets",
      "Connections",
      "Wiring",
      "Notifications",
      "Permissions",
      "Dependencies",
      "Team",
    ]);
    expect(menuItem("Connections")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Connections" })).toBeVisible();
  });

  it("marks a page that needs a look (a missing provider)", () => {
    renderModal();
    expect(menuItem("Connections")).toHaveAttribute("data-attention", "true");
    expect(menuItem("Wiring")).not.toHaveAttribute("data-attention");
  });

  it("opens on the page asked for", () => {
    renderModal({ initialTab: "dependencies" });
    expect(menuItem("Dependencies")).toHaveAttribute("aria-current", "page");
  });

  it("has the Wiring board's chrome: no menu search, the page's title alone (DASH-316)", () => {
    renderModal();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByText("What this is")).toBeNull();
    expect(screen.queryByText("When you'd change it")).toBeNull();
  });
});

describe("Dashboard settings — footer", () => {
  it("counts staged changes, keeps them across pages, and Discard drops them", () => {
    renderModal();
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    fireEvent.change(slackPick(), {
      target: { value: "Slack Work" },
    });
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "1 unsaved change",
    );
    fireEvent.click(menuItem("Dependencies"));
    fireEvent.click(menuItem("Connections"));
    expect(slackPick()).toHaveValue("Slack Work");
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "1 unsaved change",
    );
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    expect(slackPick()).toHaveValue("");
  });

  it("Save sends the staged provider choices and closes", () => {
    const onSaveBindings = jest.fn();
    const { setIsOpen } = renderModal({ onSaveBindings });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(slackPick(), {
      target: { value: "Slack Work" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveBindings).toHaveBeenCalledWith([
      {
        widgetId: expect.anything(),
        providerType: "slack",
        providerName: "Slack Work",
      },
    ]);
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("✕ with nothing unsaved closes; with changes it asks first", () => {
    const { setIsOpen } = renderModal();
    fireEvent.change(slackPick(), {
      target: { value: "Slack Work" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(setIsOpen).not.toHaveBeenCalled();
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("Skip for now shows while a provider is missing, and hides the banner", () => {
    const onSkip = jest.fn();
    const { setIsOpen } = renderModal({ onSkip });
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onSkip).toHaveBeenCalled();
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("no Skip for now when nothing is missing", () => {
    renderModal({
      onSkip: () => {},
      getWidgetRequirements: () => [],
    });
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
  });

  it("says when a page's changes apply right away", () => {
    renderModal({ initialTab: "notifications" });
    expect(
      screen.getByText("Changes on this page apply right away."),
    ).toBeInTheDocument();
  });
});

describe("Dashboard settings — Team page (DASH-334)", () => {
  beforeEach(() => {
    mockTeam.save.mockClear();
    mockTeam.save.mockImplementation(async () => true);
    mockTeam.discard.mockClear();
  });

  it('is the menu\'s Team; an old "bots" link opens it', () => {
    renderModal({ initialTab: "bots" });
    expect(menuItem("Team")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Team" })).toBeVisible();
    expect(screen.getByTestId("team-page-standin")).toHaveTextContent(
      "team:42",
    );
  });

  it("its staged changes are counted, kept across pages and saved by Save", async () => {
    const { setIsOpen } = renderModal({ initialTab: "team" });
    fireEvent.click(screen.getByText("Stage two team changes"));
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "2 unsaved changes",
    );
    // Another page: Team stays mounted (hidden), its changes still count.
    fireEvent.click(menuItem("Dependencies"));
    expect(screen.getByTestId("team-page-standin")).not.toBeVisible();
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "2 unsaved changes",
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(mockTeam.save).toHaveBeenCalledTimes(1);
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("a Team save that fails keeps the window open on Team", async () => {
    mockTeam.save.mockImplementation(async () => false);
    const { setIsOpen } = renderModal({ initialTab: "team" });
    fireEvent.click(screen.getByText("Stage two team changes"));
    fireEvent.click(menuItem("Dependencies"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(setIsOpen).not.toHaveBeenCalled();
    expect(menuItem("Team")).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("team-page-standin")).toBeVisible();
  });

  it("Discard hands Discard to the Team page", () => {
    renderModal({ initialTab: "team" });
    fireEvent.click(screen.getByText("Stage two team changes"));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(mockTeam.discard).toHaveBeenCalled();
  });
});

describe("Dashboard settings — Connections page", () => {
  it("lists services; a missing required provider says Required", () => {
    renderModal();
    expect(screen.getByTestId("provider-type-slack")).toBeInTheDocument();
    expect(screen.getByTestId("provider-type-gmail")).toBeInTheDocument();
    openSlack();
    const row = screen.getByTestId("provider-row");
    expect(within(row).getByText("Required")).toBeInTheDocument();
  });

  it("an optional provider's row has no Required label", () => {
    renderModal();
    fireEvent.click(
      within(screen.getByTestId("provider-type-gmail")).getByText("Gmail"),
    );
    const row = screen.getByTestId("provider-row");
    expect(within(row).queryByText("Required")).toBeNull();
  });

  it("Default for this dashboard sets one account that every widget on Dashboard default follows (34)", () => {
    renderModal();
    openSlack();
    const row = screen.getByTestId("provider-row");
    expect(within(row).getByText("Required")).toBeInTheDocument();
    fireEvent.change(
      screen.getByLabelText("Slack account for this dashboard"),
      {
        target: { value: "Slack Work" },
      },
    );
    expect(slackPick()).toHaveValue("");
    expect(
      within(screen.getByTestId("provider-row")).getByText(
        "Dashboard default (Slack Work)",
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("provider-row")).queryByText("Required"),
    ).toBeNull();
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "1 unsaved change",
    );
  });

  it("the headers are Services and the service's name (33), with + Connect in it (36)", () => {
    const seen = [];
    const on = (e) => seen.push(e.detail);
    window.addEventListener("dash:open-settings-create-provider", on);
    renderModal();
    expect(screen.getByText("Services")).toBeInTheDocument();
    expect(screen.queryByText("Connection types")).toBeNull();
    openSlack();
    fireEvent.click(
      screen.getByRole("button", { name: "+ Connect a Slack account" }),
    );
    window.removeEventListener("dash:open-settings-create-provider", on);
    // The service's own setup opens here; nothing sends the user away.
    expect(screen.getByTestId("connect-account")).toBeInTheDocument();
    expect(seen).toEqual([]);
  });
});

describe("Dashboard settings — theme tokens", () => {
  const read = (rel) => fs.readFileSync(path.join(__dirname, rel), "utf8");
  const files = {
    window: read("DashboardConfigModal.js"),
    Providers: read("SettingsPages/ProvidersPage.js"),
    Listeners: read("SettingsPages/ListenersPage.js"),
    General: read("SettingsPages/GeneralPage.js"),
    Notifications: read("SettingsPages/NotificationsPage.js"),
    Dependencies: read("SettingsPages/DependenciesPage.js"),
    Widgets: read("WidgetsTab.js"),
    Permissions: read("PermissionsTab.js"),
    Team: read("SettingsPages/TeamPage.js"),
    WidgetGrantRow: read("../Settings/sections/WidgetGrantRow.js"),
  };
  // Greys / indigo, solid green or red fills, white tints, opacity-modifier
  // colours, `bg-opacity-*`. Semantic text colours stay. A bare class is
  // fine only as a `currentTheme[...] || "…"` fallback; the window's size
  // and the scrollbar thumbs are the BotPage's.
  const BANNED =
    /(?:bg|text|border)-gray-\d+|(?:bg|text)-indigo-\d+|bg-(?:green|red)-\d+|(?:bg|border|text)-[a-z]+-\d+\/\d+|(?:bg|border)-white\/\d+|bg-opacity-\d+/;
  for (const [name, src] of Object.entries(files)) {
    it(`${name}: no bare theme-blind colours`, () => {
      const offenders = src
        .split("\n")
        .filter(
          (line) =>
            BANNED.test(line) &&
            !/\|\|\s*"/.test(line) &&
            !/scrollbar-thumb-gray/.test(line),
        )
        .map((line) => line.trim());
      expect(offenders).toEqual([]);
    });
  }

  it("page text is at least 14px (no text-xs)", () => {
    for (const name of [
      "General",
      "Connections",
      "Listeners",
      "Notifications",
      "Dependencies",
      "Widgets",
      "Permissions",
      "Team",
    ]) {
      expect([name, /text-xs/.test(files[name])]).toEqual([name, false]);
    }
  });
});
