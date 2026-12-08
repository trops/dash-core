/**
 * @jest-environment jsdom
 *
 * Settings holds the Manage pages (DASH-292): the left nav is the
 * dashboards list, so Bots, Jobs, Providers, Skills, Widgets, Issues and
 * Themes (and Dashboards, for its folders) are reached from Settings' menu,
 * with their counts, beside the app's own settings.
 */
import React from "react";
import { render, fireEvent, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";

// The app's own sections aren't what's tested here (and pull in the app).
jest.mock("./sections/GeneralSection", () => ({ GeneralSection: () => null }));
jest.mock("./sections/AccountSection", () => ({ AccountSection: () => null }));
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

const renderPage = (key) => <div data-testid="page">{`page:${key}`}</div>;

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
    const manage = screen.getByRole("group", { name: "Manage" });
    const labels = [
      "Dashboards",
      "Bots",
      "Providers",
      "Skills",
      "Widgets",
      "Jobs",
      "Issues",
      "Themes",
    ];
    for (const label of labels) {
      fireEvent.click(within(manage).getByRole("button", { name: label }));
      expect(
        within(manage).getByRole("button", { name: label }),
      ).toHaveAttribute("aria-current", "page");
      expect(screen.getByTestId("page")).toHaveTextContent(
        `page:${label.toLowerCase()}`,
      );
    }
  });

  it("the app's settings are their own group", () => {
    open();
    const app = screen.getByRole("group", { name: "App" });
    for (const label of ["General", "Account", "Privacy & Security"]) {
      expect(within(app).getByRole("button", { name: label })).toBeTruthy();
    }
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
    expect(screen.getByRole("button", { name: /Bots/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "Issues" })).toHaveTextContent(
      /^Issues$/,
    );
  });

  it("without a page host it shows the app's settings only", () => {
    open({ renderPage: null, initialSection: "bots" });
    expect(screen.queryByRole("group", { name: "Manage" })).toBeNull();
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

  it("Done with unsaved changes asks first; Cancel keeps Settings open, Discard closes it", () => {
    const setIsOpen = jest.fn();
    open({ setIsOpen, renderPage: dirtyPage(true) });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    expect(setIsOpen).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(setIsOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("another section with unsaved changes asks first", () => {
    open({ renderPage: dirtyPage(true) });
    fireEvent.click(screen.getByRole("button", { name: "General" }));
    expect(screen.getByTestId("confirmation-modal")).toBeInTheDocument();
    expect(screen.getByTestId("page")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(screen.queryByTestId("page")).toBeNull();
  });

  it("nothing unsaved: Done closes at once", () => {
    const setIsOpen = jest.fn();
    open({ setIsOpen, renderPage: dirtyPage(false) });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });
});

describe("AppSettingsModal — one footer (DASH-298)", () => {
  const { SettingsSaveBar } = require("./SettingsSaveBar");
  it("a page's Save / Discard and note go in the window's footer, beside Done", () => {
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
      .getByRole("button", { name: "Done" })
      .closest("footer");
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
