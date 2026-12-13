/**
 * DiscoverWidgetsDetail — Browse registry in Settings › Widgets (DASH-345,
 * 44): one back at a time, named for where it goes. The list has none of
 * its own (the page's "← Widgets" is it); a package has "← Browse
 * registry". An installed package is labelled Installed, not faded.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";

jest.mock("@trops/dash-react", () => {
  const actual = jest.requireActual("@trops/dash-react");
  // Sidebar.Item with its className, to see that nothing is faded.
  const Sidebar = ({ children }) => <div>{children}</div>;
  Sidebar.Item = ({ children, onClick, className }) => (
    <button
      type="button"
      data-testid="registry-row"
      className={className}
      onClick={onClick}
    >
      {children}
    </button>
  );
  return { ...actual, Sidebar };
});
jest.mock("../../../ComponentManager", () => ({
  ComponentManager: { componentMap: () => ({}) },
}));
jest.mock("../../../hooks/useWidgetRegistryVersion", () => ({
  useWidgetRegistryVersion: () => 0,
}));
jest.mock("../../Registry/RegistryAuthModal", () => ({
  RegistryAuthModal: () => null,
}));
jest.mock("../../Registry/RegistrySignInBanner", () => ({
  RegistrySignInBanner: () => null,
}));
jest.mock("./InstallProgressModal", () => ({
  InstallProgressModal: () => null,
}));
jest.mock("./RegistryPackageDetail", () => ({
  RegistryPackageDetail: ({ widget, isInstalled }) => (
    <div data-testid="registry-package">
      {widget.packageName}
      {isInstalled ? " · Installed" : ""}
    </div>
  ),
}));
const PACKAGES = [
  { name: "jira", displayName: "Jira", widgets: [{ name: "Tickets" }] },
  { name: "slack", displayName: "Slack", widgets: [{ name: "Channels" }] },
];
jest.mock("../../../hooks/useRegistrySearch", () => ({
  useRegistrySearch: () => ({
    packages: PACKAGES,
    flatWidgets: PACKAGES.map((p) => ({ packageName: p.name })),
    isLoading: false,
    error: null,
    searchQuery: "",
    setSearchQuery: jest.fn(),
    isInstalling: false,
    installError: null,
    needsAuth: false,
    clearNeedsAuth: jest.fn(),
    installPackage: jest.fn(),
    retry: jest.fn(),
    showAllPackages: false,
    setShowAllPackages: jest.fn(),
  }),
}));

import { DiscoverWidgetsDetail } from "./DiscoverWidgetsDetail";

beforeEach(() => {
  window.mainApi = {
    // jira is installed.
    widgets: { list: jest.fn().mockResolvedValue([{ name: "jira" }]) },
    registryAuth: {
      getStatus: jest.fn().mockResolvedValue({ authenticated: true }),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

const backs = () =>
  screen
    .queryAllByRole("button")
    .filter((b) => /^(←|Back$)/.test(b.textContent));

describe("DiscoverWidgetsDetail — one back at a time (DASH-345)", () => {
  it("the package list has no back of its own", () => {
    render(<DiscoverWidgetsDetail />);
    expect(screen.getAllByTestId("registry-row")).toHaveLength(2);
    expect(backs()).toHaveLength(0);
  });

  it("a package has one back, ← Browse registry, and tells the page it's open", () => {
    const onPackageOpenChange = jest.fn();
    render(<DiscoverWidgetsDetail onPackageOpenChange={onPackageOpenChange} />);
    expect(onPackageOpenChange).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByText("Slack"));
    expect(screen.getByTestId("registry-package")).toHaveTextContent("slack");
    expect(backs().map((b) => b.textContent)).toEqual(["← Browse registry"]);
    expect(onPackageOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "← Browse registry" }));
    expect(screen.queryByTestId("registry-package")).toBeNull();
    expect(screen.getAllByTestId("registry-row")).toHaveLength(2);
    expect(onPackageOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("an installed package shows Installed and isn't faded", async () => {
    render(<DiscoverWidgetsDetail />);
    const jira = await screen.findByText("Installed");
    const row = jira.closest("[data-testid='registry-row']");
    expect(row).toHaveTextContent("Jira");
    expect(row.className || "").not.toMatch(/opacity/);
  });
});
