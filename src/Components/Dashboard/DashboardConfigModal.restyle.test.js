/**
 * Dashboard settings on the mockup layout (DASH-289; supersedes the
 * TEAM-011 restyle slices): a SettingsModal window titled with the
 * dashboard, a menu of pages with a search, one page at a time with its
 * heading, and a footer "N unsaved changes · Discard · Save". Staged edits
 * wait across pages; closing with some asks first.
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

describe("Dashboard settings — window", () => {
  it("is titled with the dashboard and says what still needs a provider", () => {
    renderModal();
    expect(screen.getByText("Kitchen Sink settings")).toBeInTheDocument();
    expect(screen.getByTestId("config-unresolved")).toHaveTextContent(
      "1 widget needs a provider",
    );
  });

  it("has the mockup's menu, Providers open first", () => {
    renderModal();
    const items = within(menu())
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(items).toEqual([
      "Providers",
      "Listeners",
      "Notifications",
      "Widgets",
      "Permissions",
      "Bots",
      "Dependencies",
    ]);
    expect(menuItem("Providers")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Providers" })).toBeVisible();
  });

  it("marks a page that needs a look (a missing provider)", () => {
    renderModal();
    expect(menuItem("Providers")).toHaveAttribute("data-attention", "true");
    expect(menuItem("Listeners")).not.toHaveAttribute("data-attention");
  });

  it("opens on the page asked for", () => {
    renderModal({ initialTab: "dependencies" });
    expect(menuItem("Dependencies")).toHaveAttribute("aria-current", "page");
  });

  it("the menu search finds a page by its words, or says nothing matches", () => {
    renderModal();
    const search = screen.getByRole("searchbox", {
      name: "Find a setting, e.g. events",
    });
    fireEvent.change(search, { target: { value: "mcp" } });
    expect(
      within(menu())
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Permissions"]);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No setting matches.")).toBeInTheDocument();
  });
});

describe("Dashboard settings — footer", () => {
  it("counts staged changes, keeps them across pages, and Discard drops them", () => {
    renderModal();
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    fireEvent.change(screen.getByLabelText("SlackWidget provider"), {
      target: { value: "Slack Work" },
    });
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "1 unsaved change",
    );
    fireEvent.click(menuItem("Dependencies"));
    fireEvent.click(menuItem("Providers"));
    expect(screen.getByLabelText("SlackWidget provider")).toHaveValue(
      "Slack Work",
    );
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "1 unsaved change",
    );
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByTestId("dashboard-settings-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    expect(screen.getByLabelText("SlackWidget provider")).toHaveValue("");
  });

  it("Save sends the staged provider choices and closes", () => {
    const onSaveBindings = jest.fn();
    const { setIsOpen } = renderModal({ onSaveBindings });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("SlackWidget provider"), {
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
    fireEvent.change(screen.getByLabelText("SlackWidget provider"), {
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

describe("Dashboard settings — Providers page", () => {
  it("lists provider types; a missing required provider says Required", () => {
    renderModal();
    expect(screen.getByTestId("provider-type-slack")).toBeInTheDocument();
    expect(screen.getByTestId("provider-type-gmail")).toBeInTheDocument();
    const row = screen.getByTestId("provider-row");
    expect(within(row).getByText("Required")).toBeInTheDocument();
  });

  it("an optional provider's row has no Required label", () => {
    renderModal();
    fireEvent.click(
      within(screen.getByTestId("provider-type-gmail")).getByText("gmail"),
    );
    const row = screen.getByTestId("provider-row");
    expect(within(row).queryByText("Required")).toBeNull();
  });

  it("Every widget sets the provider on each widget of the type", () => {
    const onSaveBindings = jest.fn();
    renderModal({ onSaveBindings });
    fireEvent.change(screen.getByLabelText("Provider for every slack widget"), {
      target: { value: "Slack Work" },
    });
    expect(screen.getByLabelText("SlackWidget provider")).toHaveValue(
      "Slack Work",
    );
  });
});

describe("Dashboard settings — theme tokens", () => {
  const read = (rel) => fs.readFileSync(path.join(__dirname, rel), "utf8");
  const files = {
    window: read("DashboardConfigModal.js"),
    Providers: read("SettingsPages/ProvidersPage.js"),
    Listeners: read("SettingsPages/ListenersPage.js"),
    Notifications: read("SettingsPages/NotificationsPage.js"),
    Dependencies: read("SettingsPages/DependenciesPage.js"),
    Widgets: read("WidgetsTab.js"),
    Permissions: read("PermissionsTab.js"),
    Bots: read("BotsTab.js"),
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
      "Providers",
      "Listeners",
      "Notifications",
      "Dependencies",
      "Widgets",
      "Permissions",
      "Bots",
    ]) {
      expect([name, /text-xs/.test(files[name])]).toEqual([name, false]);
    }
  });
});
