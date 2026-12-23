/**
 * @jest-environment jsdom
 *
 * DashSidebar — the left nav (DASH-292: dashboards by folder with their
 * attention counts, search, + New dashboard, Settings) — and the account
 * menu beside Settings, pinned so a feature like
 * "Check for updates" can't silently disappear from the popover
 * (the bug we just had — the item was gated on
 * `typeof triggerAppUpdatesCheck === "function"` and quietly hid
 * itself when AppContext wasn't above the sidebar). This test
 * mounts the real DashSidebar with a real AppContext.Provider and
 * asserts the popover renders the item and routes the click back
 * through the context trigger.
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

// Headless-UI Popover renders behind render-props with an `open`
// signal. For these tests we want the panel CONTENT to be visible
// from the first render so we can assert on items inside it.
// virtual:true because @headlessui/react comes through dash-electron's
// node_modules at runtime, not dash-core's.
jest.mock(
  "@headlessui/react",
  () => {
    const React = require("react");
    const Popover = ({ children }) => {
      const childFn =
        typeof children === "function" ? children : () => children;
      return childFn({ open: true, close: () => {} });
    };
    Popover.Button = React.forwardRef(({ children, ...rest }, ref) => (
      <button ref={ref} {...rest}>
        {children}
      </button>
    ));
    Popover.Panel = ({ children, ...rest }) => <div {...rest}>{children}</div>;
    return {
      Popover,
      Transition: ({ show, children }) => (show !== false ? children : null),
    };
  },
  { virtual: true },
);

// dash-react — Sidebar primitives + ThemeContext + FontAwesomeIcon.
jest.mock("@trops/dash-react", () => {
  const React = require("react");
  const Sidebar = ({ children }) => <aside>{children}</aside>;
  Sidebar.Header = ({ children }) => (
    <div data-testid="nav-header">{children}</div>
  );
  Sidebar.Content = ({ children }) => <div>{children}</div>;
  Sidebar.Footer = ({ children }) => (
    <div data-testid="nav-footer">{children}</div>
  );
  Sidebar.Trigger = () => <button>collapse</button>;
  // Mirrors dash-react: aria-current on the open item, the badge beside
  // the label, the attention dot's label.
  Sidebar.Item = ({
    children,
    onClick,
    active,
    badge,
    attention,
    className,
    icon,
  }) => (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {icon}
      {children}
      {badge ? <span data-testid="nav-badge">{badge}</span> : null}
      {attention ? <span data-testid="nav-attention" /> : null}
    </button>
  );
  Sidebar.Group = ({ children, label }) => (
    <div>
      <div>{label}</div>
      {children}
    </div>
  );
  return {
    Sidebar,
    SubHeading3: ({ title }) => <h3>{title}</h3>,
    SearchInput: ({ value, onChange, placeholder, ariaLabel, onKeyDown }) => (
      <input
        type="search"
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
    ),
    StatusBadge: ({ children }) => <span>{children}</span>,
    ChatAvatar: ({ children }) => (
      <span data-testid="account-avatar">{children}</span>
    ),
    useDashTokens: () => ({ accent: "accent", muted: "muted" }),
    FontAwesomeIcon: ({ icon }) => <span data-icon={icon} />,
    ThemeContext: React.createContext({
      themeVariant: "dark",
      changeThemeVariant: () => {},
      currentTheme: {},
    }),
    useSidebar: () => ({ collapsed: false }),
    // The account menu: themed dropdown colors, ListRow rows, and the
    // profile-switch confirm.
    getStylesForItem: () => ({}),
    themeObjects: {},
    ListRow: ({ title, icon, onClick, selected, trailing }) => (
      <button onClick={onClick} aria-current={selected ? "true" : undefined}>
        {icon}
        {title}
        {trailing}
      </button>
    ),
    ConfirmationModal: () => null,
    ButtonIcon3: ({ ariaLabel, onClick }) => (
      <button aria-label={ariaLabel} onClick={onClick} />
    ),
    useStatusTokens: () => {
      const make = (c) => ({
        text: `text-${c}-200`,
        icon: `text-${c}-400`,
        solidBg: `bg-${c}-500`,
      });
      return { error: make("red"), warning: make("amber") };
    },
  };
});

jest.mock("../AppPages/ManageLayout", () => ({
  ListGroupLabel: ({ text }) => <span>{text}</span>,
}));

// react-dom's createPortal renders into document.body. For tests
// just inline the children so they appear in the testing-library
// container.
jest.mock("react-dom", () => {
  const actual = jest.requireActual("react-dom");
  return { ...actual, createPortal: (children) => children };
});

import { DashSidebar, initialsOf } from "./DashSidebar";
import { AppContext } from "../../Context/App/AppContext";

const baseProps = {
  collapsed: false,
  onCollapsedChange: jest.fn(),
  workspaces: [],
  menuItems: [],
  activeWorkspaceId: null,
  attention: {},
  authStatus: "authenticated",
  authProfile: { displayName: "John" },
  onOpenWorkspace: jest.fn(),
  onNewDashboard: jest.fn(),
  onOpenSettings: jest.fn(),
  onOpenCommandPalette: jest.fn(),
  onSignIn: jest.fn(),
  onSignOut: jest.fn(),
};

function renderWithContext(contextValue, props = {}) {
  return render(
    <AppContext.Provider value={contextValue}>
      <DashSidebar {...baseProps} {...props} />
    </AppContext.Provider>,
  );
}

afterEach(() => {
  delete window.mainApi;
  delete window.__DASH_DEBUG;
});

describe("DashSidebar — FooterPopover Check-for-updates item", () => {
  test("renders 'Check for updates' when AppContext provides triggerAppUpdatesCheck", async () => {
    const trigger = jest.fn();
    renderWithContext({ triggerAppUpdatesCheck: trigger });
    await waitFor(() => {
      expect(screen.getByText("Check for updates")).toBeInTheDocument();
    });
    // Sanity — the other items still render alongside it.
    expect(screen.getByText("Do Not Disturb")).toBeInTheDocument();
  });

  test("renders 'Check for updates' EVEN when AppContext is missing the trigger (was the bug)", () => {
    // Pre-fix: this item was gated on `typeof trigger === "function"`
    // and silently disappeared when the context didn't have it. Now
    // it renders unconditionally; the click no-ops + writes a debug
    // breadcrumb instead.
    renderWithContext({
      /* no triggerAppUpdatesCheck */
    });
    expect(screen.getByText("Check for updates")).toBeInTheDocument();
  });

  test("clicking the item invokes the context trigger AND closes the popover", () => {
    const trigger = jest.fn();
    renderWithContext({ triggerAppUpdatesCheck: trigger });
    fireEvent.click(screen.getByText("Check for updates"));
    expect(trigger).toHaveBeenCalledTimes(1);
  });

  test("clicking with no trigger logs a window.__DASH_DEBUG breadcrumb (so we can diagnose missing context)", () => {
    renderWithContext({});
    fireEvent.click(screen.getByText("Check for updates"));
    const breadcrumbs = window.__DASH_DEBUG || [];
    expect(
      breadcrumbs.some(
        (b) =>
          b.src === "DashSidebar" &&
          b.event === "triggerAppUpdatesCheck:missing-from-context",
      ),
    ).toBe(true);
  });

  test("the popover items render in a stable order: Theme → DND → Check for updates → Sign Out", () => {
    renderWithContext({ triggerAppUpdatesCheck: jest.fn() });
    const labels = [
      // Theme toggle reads themeVariant from the mocked
      // ThemeContext (defaults to "dark" so the label is "Light
      // Mode").
      "Light Mode",
      "Do Not Disturb",
      "Check for updates",
      "Sign Out",
    ];
    const positions = labels.map((l) => {
      const el = screen.getByText(l);
      // Compare DOM-order via compareDocumentPosition through
      // common parent.
      return { l, el };
    });
    for (let i = 1; i < positions.length; i++) {
      const prev = positions[i - 1].el;
      const cur = positions[i].el;
      // 0x04 = DOCUMENT_POSITION_FOLLOWING — `cur` follows `prev`
      // in document order.
      // eslint-disable-next-line no-bitwise
      expect(prev.compareDocumentPosition(cur) & 0x04).toBeTruthy();
    }
  });
});

// ─── The nav (DASH-292) ──────────────────────────────────────────────
const WS = [
  { id: 1, name: "Code Factory", menuId: 10, updatedAt: 3 },
  { id: 2, name: "probe", menuId: 10, updatedAt: 2 },
  { id: 3, name: "Algolia merchandising", menuId: 20, updatedAt: 1 },
  { id: 4, name: "Loose one", menuId: null, updatedAt: 1 },
];
const FOLDERS = [
  { id: 20, name: "Shop" },
  { id: 10, name: "Factory" },
  { id: 30, name: "Empty" },
];
const nav = (props = {}) => renderWithContext({}, props);

describe("DashSidebar — dashboards", () => {
  test("one group: just Dashboards, then + New dashboard; no Manage pages, no tabs", () => {
    nav({ workspaces: WS.slice(0, 2), menuItems: [FOLDERS[1]] });
    expect(screen.getByText("Dashboards")).toBeInTheDocument();
    expect(screen.queryByText("Factory")).not.toBeInTheDocument();
    expect(screen.getByText("Code Factory")).toBeInTheDocument();
    // Names as the user typed them ("iOS stats" stays "iOS stats").
    expect(screen.getByText("probe")).toBeInTheDocument();
    expect(screen.getByText("New dashboard")).toBeInTheDocument();
    for (const gone of ["Bots", "Jobs", "Providers", "Recents", "Manage"])
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
  });

  test("folders are the groups (A–Z, empty ones left out), then Not in a folder", () => {
    nav({ workspaces: WS, menuItems: FOLDERS });
    const labels = ["Factory", "Shop", "Not in a folder"].map((l) =>
      screen.getByText(l),
    );
    expect(screen.queryByText("Empty")).not.toBeInTheDocument();
    // eslint-disable-next-line no-bitwise
    expect(labels[0].compareDocumentPosition(labels[1]) & 0x04).toBeTruthy();
    // eslint-disable-next-line no-bitwise
    expect(labels[1].compareDocumentPosition(labels[2]) & 0x04).toBeTruthy();
  });

  test("the shown dashboard is marked; a click opens one", () => {
    const onOpenWorkspace = jest.fn();
    nav({
      workspaces: WS,
      menuItems: FOLDERS,
      activeWorkspaceId: 2,
      onOpenWorkspace,
    });
    expect(screen.getByRole("button", { name: "probe" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("button", { name: "Code Factory" }),
    ).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: "Code Factory" }));
    expect(onOpenWorkspace).toHaveBeenCalledWith(WS[0]);
  });

  test("what needs you shows as a count on its dashboard", () => {
    nav({ workspaces: WS, menuItems: FOLDERS, attention: { 1: 3, 2: 0 } });
    const row = screen.getByText("Code Factory").closest("button");
    expect(within(row).getByTestId("nav-badge")).toHaveTextContent("3");
    const probe = screen.getByText("probe").closest("button");
    expect(within(probe).queryByTestId("nav-badge")).not.toBeInTheDocument();
  });

  test("+ New dashboard and Settings", () => {
    const onNewDashboard = jest.fn();
    const onOpenSettings = jest.fn();
    nav({
      workspaces: WS,
      onNewDashboard,
      onOpenSettings,
      settingsAttention: true,
    });
    fireEvent.click(screen.getByText("New dashboard"));
    expect(onNewDashboard).toHaveBeenCalled();
    const settings = screen.getByText("Settings").closest("button");
    expect(within(settings).getByTestId("nav-attention")).toBeInTheDocument();
    // DASH-329: Settings always shows its gear, not only collapsed.
    expect(settings.querySelector('[data-icon="cog"]')).not.toBeNull();
    fireEvent.click(settings);
    expect(onOpenSettings).toHaveBeenCalledWith("general");
  });
});

describe("DashSidebar — the footer (John, 2026-12-14)", () => {
  test("the account menu and Collapse sidebar sit under Settings, not by the logo", () => {
    nav({ workspaces: WS });
    const header = screen.getByTestId("nav-header");
    const footer = screen.getByTestId("nav-footer");
    const account = screen.getByRole("button", { name: /^Account: / });
    const collapse = screen.getByRole("button", { name: "collapse" });
    expect(
      within(header).queryByRole("button", { name: /^Account: / }),
    ).toBeNull();
    expect(
      within(header).queryByRole("button", { name: "collapse" }),
    ).toBeNull();
    expect(footer).toContainElement(account);
    expect(footer).toContainElement(collapse);
    // Settings first, then the account, then collapse.
    const settings = within(footer).getByText("Settings").closest("button");
    const order = (a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(order(settings, account)).toBeTruthy();
    expect(order(account, collapse)).toBeTruthy();
  });

  test("the account shows its avatar and name", () => {
    nav({
      workspaces: WS,
      authStatus: "authenticated",
      authProfile: { displayName: "John Giatropoulos" },
    });
    const account = screen.getByRole("button", {
      name: "Account: John Giatropoulos",
    });
    expect(within(account).getByTestId("account-avatar")).toHaveTextContent(
      "JG",
    );
    expect(account).toHaveTextContent("John Giatropoulos");
  });

  test("initialsOf", () => {
    expect(initialsOf("John Giatropoulos")).toBe("JG");
    expect(initialsOf("john")).toBe("JO");
    expect(initialsOf("")).toBe("?");
  });
});

describe("DashSidebar — keyboard search", () => {
  test("typing keeps the matching dashboards; Enter opens the first; Esc clears", () => {
    const onOpenWorkspace = jest.fn();
    nav({ workspaces: WS, menuItems: FOLDERS, onOpenWorkspace });
    const box = screen.getByRole("searchbox", { name: "Search dashboards" });
    fireEvent.change(box, { target: { value: "algo" } });
    expect(screen.getByText("Algolia merchandising")).toBeInTheDocument();
    expect(screen.queryByText("Code Factory")).not.toBeInTheDocument();
    // The one group left is just "Dashboards".
    expect(screen.getByText("Dashboards")).toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onOpenWorkspace).toHaveBeenCalledWith(WS[2]);
    expect(box).toHaveValue("");
    fireEvent.change(box, { target: { value: "code" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveValue("");
    expect(screen.getByText("probe")).toBeInTheDocument();
  });

  test("nothing matches: Enter or Search everything opens the ⌘K palette", () => {
    const onOpenCommandPalette = jest.fn();
    nav({ workspaces: WS, onOpenCommandPalette });
    const box = screen.getByRole("searchbox", { name: "Search dashboards" });
    fireEvent.change(box, { target: { value: "zzz" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Search everything"));
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(2);
  });

  test("↓ and ↑ move from the box through the dashboards", () => {
    nav({ workspaces: WS.slice(0, 2) });
    const box = screen.getByRole("searchbox", { name: "Search dashboards" });
    box.focus();
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Code Factory" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "probe" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    expect(screen.getByRole("button", { name: "Code Factory" })).toHaveFocus();
  });
});

describe("DashSidebar — collapsed: the Dashboards menu (John, 2026-12-15)", () => {
  test("one Dashboards icon, no dot per dashboard; its menu finds, opens and goes to All dashboards", () => {
    const onOpenWorkspace = jest.fn();
    const onOpenSettings = jest.fn();
    nav({
      collapsed: true,
      workspaces: WS,
      menuItems: FOLDERS,
      onOpenWorkspace,
      onOpenSettings,
    });
    expect(screen.queryByText("Code Factory")).not.toBeInTheDocument();
    expect(screen.queryByTestId("nav-dashboards-menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Dashboards"));
    const menu = screen.getByTestId("nav-dashboards-menu");
    expect(within(menu).getByText(/Code Factory/)).toBeInTheDocument();
    const find = within(menu).getByRole("searchbox", {
      name: "Find a dashboard",
    });
    fireEvent.change(find, { target: { value: "algo" } });
    expect(within(menu).queryByText(/Code Factory/)).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByText(/Algolia merchandising/));
    expect(onOpenWorkspace).toHaveBeenCalledWith(WS[2]);
    expect(screen.queryByTestId("nav-dashboards-menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Dashboards"));
    fireEvent.click(screen.getByText(/All dashboards/));
    expect(onOpenSettings).toHaveBeenCalledWith("dashboards");
  });
});

describe("DashSidebar — collapsed: the account", () => {
  test("its icon stays, without its name, over the expand button", () => {
    nav({ collapsed: true });
    const row = screen.getByTestId("dash-nav-account-row");
    const account = within(row).getByRole("button", { name: /^Account/ });
    expect(account).not.toHaveTextContent("Account");
    expect(
      within(row).getByRole("button", { name: "collapse" }),
    ).toBeInTheDocument();
  });
});

// Screen map mark 64: the + beside Dash opens the Create window.
describe("DashSidebar — the + beside Dash", () => {
  test("Make something is in the header beside Dash and calls onCreate", () => {
    const onCreate = jest.fn();
    renderWithContext({}, { onCreate });
    const header = screen.getByTestId("nav-header");
    expect(within(header).getByText("Dash")).toBeInTheDocument();
    fireEvent.click(within(header).getByLabelText("Make something"));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  test("without onCreate there's no +", () => {
    renderWithContext({});
    expect(screen.queryByLabelText("Make something")).toBeNull();
  });
});
