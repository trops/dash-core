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
