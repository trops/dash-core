/**
 * AppPage — the full-screen host for a Manage page (app-navigation NAV-003).
 * Slice 1 reuses the Settings section components; these are mocked so the
 * test pins the wiring: which section renders, its props, the page's
 * primary action and provider deep links.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";

// A function declaration (hoisted) — jest.mock factories run before consts.
function mockSection(name) {
  return function MockSection(props) {
    return renderMock(name, props);
  };
}
const renderMock = (name, props) => (
  <div data-testid={`section-${name}`}>
    <span data-testid="create">{String(!!props.createRequested)}</span>
    <button
      onClick={() => props.onCreateAcknowledged && props.onCreateAcknowledged()}
    >
      ack
    </button>
    {props.initialProviderName ? (
      <span data-testid="provider">{props.initialProviderName}</span>
    ) : null}
    {props.initialCreateRequested ? (
      <span data-testid="provider-create" />
    ) : null}
    {props.initialProviderType ? (
      <span data-testid="provider-type">{props.initialProviderType}</span>
    ) : null}
    {props.folderLink ? (
      <span data-testid="folder-link">{JSON.stringify(props.folderLink)}</span>
    ) : null}
    {props.onReloadMenuItems ? <span data-testid="reload-folders" /> : null}
    {props.onOpenThemeEditor ? (
      <button onClick={() => props.onOpenThemeEditor("theme-b")}>
        edit theme
      </button>
    ) : null}
    {props.onOpenWorkspace ? (
      <button onClick={() => props.onOpenWorkspace({ id: 1 })}>open ws</button>
    ) : null}
    {props.onOpenBotsView ? (
      <button onClick={() => props.onOpenBotsView({ id: 1 })}>bots view</button>
    ) : null}
    {props.onOpenBotInBotsView ? (
      <button onClick={() => props.onOpenBotInBotsView({ id: 1 }, "b1")}>
        bot in bots view
      </button>
    ) : null}
    {props.onOpenAppSettings ? <span data-testid="open-app-settings" /> : null}
    {props.onNewBot ? (
      <button onClick={props.onNewBot}>+ New bot</button>
    ) : null}
    {props.onNewDashboard ? (
      <button onClick={props.onNewDashboard}>+ New dashboard</button>
    ) : null}
    {props.onOpenPrivacySettings ? (
      <button onClick={props.onOpenPrivacySettings}>privacy</button>
    ) : null}
    {props.onOpenDashboardConfig ? (
      <button onClick={() => props.onOpenDashboardConfig({ id: 1 })}>
        dashboard config
      </button>
    ) : null}
  </div>
);

// Slice 2: the Dashboards page (list + detail) replaced DashboardsSection.
jest.mock("./DashboardsPage", () => ({
  DashboardsPage: mockSection("dashboards"),
}));
// Slice 3a: the Bots page (list + detail) replaced BotsSection.
jest.mock("./BotsPage", () => ({
  BotsPage: mockSection("bots"),
}));
jest.mock("../Settings/sections/ProvidersSection", () => ({
  ProvidersSection: mockSection("providers"),
}));
// Slice 3b: the Widgets page (org → package → widgets) replaced WidgetsSection.
jest.mock("./WidgetsPage", () => ({
  WidgetsPage: mockSection("widgets"),
}));
// Slice 3c: the Themes page (list + preview) replaced ThemesSection.
jest.mock("./ThemesPage", () => ({
  ThemesPage: mockSection("themes"),
}));

import { AppPage } from "./AppPage";
import { ThemeContext } from "@trops/dash-react";

describe("AppPage", () => {
  it("shows the page header and its section", () => {
    render(<AppPage pageKey="themes" />);
    expect(screen.getByText("Manage")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Themes" })).toBeInTheDocument();
    expect(screen.getByTestId("section-themes")).toBeInTheDocument();
  });

  it("Widgets has its own heading row and + Add widget ▾ (DASH-300)", () => {
    render(<AppPage pageKey="widgets" onOpenAppSettings={() => {}} />);
    expect(screen.getByTestId("section-widgets")).toBeInTheDocument();
    expect(screen.queryByText("Manage")).toBeNull();
    expect(screen.queryByText("New Widget")).toBeNull();
    expect(screen.getByTestId("open-app-settings")).toBeInTheDocument();
  });

  it("Bots has its own heading row: no Manage band or description (DASH-297)", () => {
    render(<AppPage pageKey="bots" />);
    expect(screen.getByTestId("section-bots")).toBeInTheDocument();
    expect(screen.queryByText("Manage")).toBeNull();
    expect(
      screen.queryByText(
        "Your teams and their bots. Open a team to see its lead and bots.",
      ),
    ).toBeNull();
    expect(screen.queryByText("New Bot")).toBeNull();
  });

  it.each([
    ["bots", "+ New bot", "bot"],
    ["dashboards", "+ New dashboard", "dashboard"],
  ])(
    "%s: the primary action opens a Dash Lead conversation about making one (release 6c)",
    (key, label, type) => {
      const onOpen = jest.fn();
      const onCreate = jest.fn();
      window.addEventListener("dash:open-workspace", onOpen);
      window.addEventListener("dash:open-create", onCreate);
      render(<AppPage pageKey={key} />);
      fireEvent.click(screen.getByText(label));
      window.removeEventListener("dash:open-workspace", onOpen);
      window.removeEventListener("dash:open-create", onCreate);
      expect(onCreate).not.toHaveBeenCalled();
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen.mock.calls[0][0].detail).toEqual({
        key: "role:dashlead",
        making: { kind: type, from: key },
      });
      expect(screen.getByTestId("create")).toHaveTextContent("false");
    },
  );

  it("Dashboards has its own heading row: no Manage band (DASH-301)", () => {
    render(<AppPage pageKey="dashboards" />);
    expect(screen.getByTestId("section-dashboards")).toBeInTheDocument();
    expect(screen.queryByText("Manage")).toBeNull();
    expect(screen.queryByText("New Dashboard")).toBeNull();
  });

  it("Providers has its own heading row and New provider (DASH-298)", () => {
    render(<AppPage pageKey="providers" />);
    expect(screen.getByTestId("section-providers")).toBeInTheDocument();
    expect(screen.queryByText("Manage")).toBeNull();
    expect(screen.queryByText("New Provider")).toBeNull();
  });

  it.each([["themes", "New Theme"]])(
    "%s: the primary action asks the section to create",
    (key, label) => {
      render(<AppPage pageKey={key} />);
      expect(screen.getByTestId("create")).toHaveTextContent("false");
      fireEvent.click(screen.getByText(label));
      expect(screen.getByTestId("create")).toHaveTextContent("true");
      fireEvent.click(screen.getByText("ack"));
      expect(screen.getByTestId("create")).toHaveTextContent("false");
    },
  );

  it("Dashboards always shows the dashboards — no Dashboards / Folders switch (NAV-017)", () => {
    render(<AppPage pageKey="dashboards" onReloadMenuItems={() => {}} />);
    expect(screen.getByTestId("section-dashboards")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Folders" })).toBeNull();
    expect(screen.queryByText("New Folder")).toBeNull();
    // Folders are saved from the page itself.
    expect(screen.getByTestId("reload-folders")).toBeInTheDocument();
  });

  it("passes a folder link (left nav, Settings › Folders, New folder) to the Dashboards page", () => {
    render(
      <AppPage
        pageKey="dashboards"
        folderLink={{ folder: "42", nonce: 7 }}
        onReloadMenuItems={() => {}}
      />,
    );
    expect(screen.getByTestId("folder-link")).toHaveTextContent(
      '{"folder":"42","nonce":7}',
    );
  });

  it("passes provider deep links to Providers", () => {
    render(
      <AppPage
        pageKey="providers"
        providerLink={{
          name: "Gmail 3",
          create: true,
          type: "gmail",
          providerClass: null,
          nonce: 1,
        }}
      />,
    );
    expect(screen.getByTestId("provider")).toHaveTextContent("Gmail 3");
    expect(screen.getByTestId("provider-create")).toBeInTheDocument();
    expect(screen.getByTestId("provider-type")).toHaveTextContent("gmail");
  });

  it("passes the theme editor and open-dashboard callbacks through", () => {
    const onOpenThemeEditor = jest.fn();
    const onOpenWorkspace = jest.fn();
    const { unmount } = render(
      <AppPage pageKey="themes" onOpenThemeEditor={onOpenThemeEditor} />,
    );
    fireEvent.click(screen.getByText("edit theme"));
    // The Themes page opens the editor on the selected theme.
    expect(onOpenThemeEditor).toHaveBeenCalledWith("theme-b");
    unmount();
    const onOpenBotsView = jest.fn();
    const onOpenDashboardConfig = jest.fn();
    render(
      <AppPage
        pageKey="dashboards"
        onOpenWorkspace={onOpenWorkspace}
        onOpenBotsView={onOpenBotsView}
        onOpenDashboardConfig={onOpenDashboardConfig}
      />,
    );
    fireEvent.click(screen.getByText("open ws"));
    expect(onOpenWorkspace).toHaveBeenCalledWith({ id: 1 });
    fireEvent.click(screen.getByText("bots view"));
    expect(onOpenBotsView).toHaveBeenCalledWith({ id: 1 });
    fireEvent.click(screen.getByText("dashboard config"));
    expect(onOpenDashboardConfig).toHaveBeenCalledWith({ id: 1 });
  });

  it("Bots: opens a bot in its team's Bots view", () => {
    const onOpenBotInBotsView = jest.fn();
    render(
      <AppPage pageKey="bots" onOpenBotInBotsView={onOpenBotInBotsView} />,
    );
    fireEvent.click(screen.getByText("bot in bots view"));
    expect(onOpenBotInBotsView).toHaveBeenCalledWith({ id: 1 }, "b1");
  });

  it("Widgets: opens dashboards and Privacy & Security", () => {
    const onOpenWorkspace = jest.fn();
    const onOpenPrivacySettings = jest.fn();
    render(
      <AppPage
        pageKey="widgets"
        onOpenWorkspace={onOpenWorkspace}
        onOpenPrivacySettings={onOpenPrivacySettings}
      />,
    );
    fireEvent.click(screen.getByText("open ws"));
    expect(onOpenWorkspace).toHaveBeenCalledWith({ id: 1 });
    fireEvent.click(screen.getByText("privacy"));
    expect(onOpenPrivacySettings).toHaveBeenCalled();
  });

  it("Themes: opens the dashboards using a theme", () => {
    const onOpenWorkspace = jest.fn();
    render(<AppPage pageKey="themes" onOpenWorkspace={onOpenWorkspace} />);
    fireEvent.click(screen.getByText("open ws"));
    expect(onOpenWorkspace).toHaveBeenCalledWith({ id: 1 });
  });

  it("Providers: Used by opens dashboards and bots", () => {
    const onOpenWorkspace = jest.fn();
    const onOpenBotInBotsView = jest.fn();
    render(
      <AppPage
        pageKey="providers"
        onOpenWorkspace={onOpenWorkspace}
        onOpenBotInBotsView={onOpenBotInBotsView}
      />,
    );
    fireEvent.click(screen.getByText("open ws"));
    expect(onOpenWorkspace).toHaveBeenCalledWith({ id: 1 });
    fireEvent.click(screen.getByText("bot in bots view"));
    expect(onOpenBotInBotsView).toHaveBeenCalledWith({ id: 1 }, "b1");
  });

  it("renders nothing for an unknown page", () => {
    const { container } = render(<AppPage pageKey="nope" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("the title uses the theme's strong text colour (readable on the app theme)", () => {
    render(
      <ThemeContext.Provider
        value={{ currentTheme: { "text-neutral-light": "tok-strong" } }}
      >
        <AppPage pageKey="themes" />
      </ThemeContext.Provider>,
    );
    expect(screen.getByRole("heading", { name: "Themes" })).toHaveClass(
      "tok-strong",
    );
  });
});
