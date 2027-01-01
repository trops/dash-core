/**
 * @jest-environment jsdom
 *
 * Settings holds the Manage pages (DASH-292): the left nav is the
 * dashboards list, so Bots, Jobs, Providers, Skills, Widgets, Issues and
 * Themes (and Dashboards, for its folders) are reached from Settings' menu,
 * with their counts, beside the app's own settings — in the Library
 * board's groups (DASH-317), with Search at the top of the menu (DASH-343)
 * and a close X on top.
 */
import React from "react";
import {
  render,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom";

// The app's own sections aren't what's tested here (and pull in the app).
jest.mock("./sections/AccountAppSection", () => ({
  AccountAppSection: () => null,
}));
jest.mock("./sections/NotificationsSection", () => ({
  NotificationsSection: () => null,
}));
jest.mock("./sections/McpServerSection", () => ({
  McpServerSection: () => null,
}));
jest.mock("./sections/AiAssistantSection", () => ({
  AiAssistantSection: () => null,
}));
jest.mock("./sections/PrivacySecuritySection", () => ({
  PrivacySecuritySection: () => null,
}));
jest.mock("./sections/ProfilesSection", () => ({
  ProfilesSection: () => null,
}));

import { AppSettingsModal } from "./AppSettingsModal";

const renderPage = (key, { viewLink, onPageView } = {}) => (
  <div data-testid="page">
    {`page:${key}`}
    {viewLink && viewLink.view ? ` view:${viewLink.view}` : ""}
    {onPageView ? (
      <button type="button" onClick={() => onPageView("log")}>
        page shows log
      </button>
    ) : null}
  </div>
);

function open(props = {}) {
  return render(
    <AppSettingsModal
      isOpen
      setIsOpen={jest.fn()}
      initialSection="bots"
      renderPage={renderPage}
      {...props}
    />,
  );
}

describe("AppSettingsModal — the Manage pages (DASH-292)", () => {
  it("every Manage page is in the menu and opens in the window", () => {
    open();
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const pages = {
      Connections: "providers",
      Skills: "skills",
      "Bots & teams": "bots",
      Widgets: "widgets",
      Themes: "themes",
      Dashboards: "dashboards",
      Jobs: "jobs",
      Issues: "issues",
    };
    for (const [label, key] of Object.entries(pages)) {
      fireEvent.click(within(nav).getByRole("button", { name: label }));
      expect(within(nav).getByRole("button", { name: label })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getByTestId("page")).toHaveTextContent(`page:${key}`);
    }
  });

  it("the board's groups, then More (DASH-317)", () => {
    open();
    const groups = {
      Capabilities: ["AI models", "Connections", "MCP Server", "Skills"],
      "What you build": ["Dashboards", "Bots & teams", "Widgets", "Themes"],
      "How Dash behaves": ["Permissions & approvals", "Notifications"],
      "What's happening": ["Jobs", "Issues", "Spending", "Activity log"],
    };
    for (const [group, labels] of Object.entries(groups)) {
      const g = screen.getByRole("group", { name: group });
      for (const label of labels) {
        expect(within(g).getByRole("button", { name: label })).toBeTruthy();
      }
    }
  });

  it("opens on the menu's first item, Account & app, with Profiles after it (John, 2027-01-01)", () => {
    open({ initialSection: undefined });
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const items = within(nav).getAllByRole("button");
    expect(items[0]).toHaveTextContent("Account & app");
    expect(items[0]).toHaveAttribute("aria-current", "page");
    expect(items[1]).toHaveTextContent("Profiles");
  });

  it("the X at the top right closes Settings; no Back to a dashboard (John, 2026-12-15)", () => {
    const setIsOpen = jest.fn();
    open({ setIsOpen });
    expect(screen.queryByText(/Back to/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("Search narrows the menu; Enter opens the first match", () => {
    open();
    const search = screen.getByRole("searchbox", { name: "Search settings" });
    fireEvent.change(search, { target: { value: "theme" } });
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(
      within(nav)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Themes"]);
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.getByTestId("page")).toHaveTextContent("page:themes");
  });

  it("Spending and Activity log open Bots & teams on that view (DASH-343)", () => {
    open({ initialSection: "account" });
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    fireEvent.click(within(nav).getByRole("button", { name: "Spending" }));
    expect(screen.getByTestId("page")).toHaveTextContent(
      "page:bots view:spending",
    );
    fireEvent.click(within(nav).getByRole("button", { name: "Bots & teams" }));
    expect(screen.getByTestId("page").textContent).toMatch(
      /^page:bots(?! view)/,
    );
    // The page moving to a view itself marks that view's item.
    fireEvent.click(screen.getByText("page shows log"));
    expect(
      within(nav).getByRole("button", { name: "Activity log" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("opens on the page asked for, and moves when asked again while open", () => {
    const { rerender } = open({ initialSection: "issues", openSeq: 1 });
    expect(screen.getByTestId("page")).toHaveTextContent("page:issues");
    fireEvent.click(screen.getByRole("button", { name: "Themes" }));
    expect(screen.getByTestId("page")).toHaveTextContent("page:themes");
    // The same section asked for again (a page's link): it goes back there.
    rerender(
      <AppSettingsModal
        isOpen
        setIsOpen={jest.fn()}
        initialSection="issues"
        openSeq={2}
        renderPage={renderPage}
      />,
    );
    expect(screen.getByTestId("page")).toHaveTextContent("page:issues");
  });

  it("shows each page's count", () => {
    open({ pageAttention: { bots: 2, issues: 0 } });
    expect(
      screen.getByRole("button", { name: /Bots & teams/ }),
    ).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "Issues" })).toHaveTextContent(
      /^Issues$/,
    );
  });

  it("without a page host it shows the app's settings only", () => {
    open({ renderPage: null, initialSection: "bots" });
    expect(screen.queryByRole("group", { name: "What you build" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Account & app" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("page")).toBeNull();
  });
});

describe("AppSettingsModal — a page's unsaved changes (DASH-297)", () => {
  // A page with edits waiting for its own Save (Settings › Bots' team).
  const { useSettingsDirty } = require("./settingsLeaveGuard");
  const DirtyPage = ({ dirty }) => {
    useSettingsDirty(dirty);
    return <div data-testid="page">dirty page</div>;
  };
  const dirtyPage = (dirty) => () => <DirtyPage dirty={dirty} />;

  it("The X with unsaved changes asks first; Cancel keeps Settings open, Discard closes it", () => {
    const setIsOpen = jest.fn();
    open({ setIsOpen, renderPage: dirtyPage(true) });
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    expect(setIsOpen).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(setIsOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("another section with unsaved changes asks first", () => {
    open({ renderPage: dirtyPage(true) });
    fireEvent.click(screen.getByRole("button", { name: "Account & app" }));
    expect(screen.getByTestId("confirmation-modal")).toBeInTheDocument();
    expect(screen.getByTestId("page")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(screen.queryByTestId("page")).toBeNull();
  });

  it("nothing unsaved: the X closes at once", () => {
    const setIsOpen = jest.fn();
    open({ setIsOpen, renderPage: dirtyPage(false) });
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });
});

describe("AppSettingsModal — one footer (DASH-298)", () => {
  const { SettingsSaveBar } = require("./SettingsSaveBar");
  it("a page's Save / Discard and note go in the window's footer", async () => {
    const onSave = jest.fn();
    open({
      renderPage: () => (
        <div data-testid="page">
          <SettingsSaveBar
            note="Edit any field in place."
            dirty
            onSave={onSave}
            onDiscard={jest.fn()}
          />
        </div>
      ),
    });
    const footer = screen
      .getByTestId("settings-footer-actions")
      .closest("footer");
    // Shown once the page has put its bar in it (the board has no footer).
    await waitFor(() => expect(footer).not.toHaveClass("hidden"));
    expect(within(footer).queryByRole("button", { name: "Done" })).toBeNull();
    // Nothing of the bar is left in the page itself.
    expect(within(screen.getByTestId("page")).queryByRole("button")).toBeNull();
    expect(
      within(footer).getByTestId("settings-footer-note"),
    ).toHaveTextContent("Edit any field in place.");
    const actions = within(footer).getByTestId("settings-footer-actions");
    expect(actions).toHaveTextContent("Unsaved changes");
    fireEvent.click(within(actions).getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalled();
    // One footer: no second bar.
    expect(document.querySelectorAll("footer")).toHaveLength(1);
  });

  it("no bar: the footer is hidden", () => {
    open();
    expect(
      screen.getByTestId("settings-footer-actions").closest("footer"),
    ).toHaveClass("hidden");
  });

  it("outside Settings the bar is its own footer", () => {
    render(
      <SettingsSaveBar
        note="n"
        dirty={false}
        onSave={jest.fn()}
        onDiscard={jest.fn()}
      />,
    );
    const footer = document.querySelector("footer");
    expect(footer).toHaveTextContent("No unsaved changes");
    expect(within(footer).getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
