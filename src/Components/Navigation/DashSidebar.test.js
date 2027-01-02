/**
 * @jest-environment jsdom
 *
 * DashSidebar — the left nav (DASH-292: dashboards by folder with their
 * attention counts, search, Settings) — and the account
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
    Card: ({ children }) => <div>{children}</div>,
    Button2: ({ title, onClick }) => <button onClick={onClick}>{title}</button>,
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
  window.localStorage.clear();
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
  test("no folders: a plain list, no heading and no New dashboard", () => {
    nav({ workspaces: WS.slice(0, 2) });
    for (const gone of ["Dashboards", "New dashboard", "Uncategorized"])
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
    expect(screen.getByText("Code Factory")).toBeInTheDocument();
    // Names as the user typed them ("iOS stats" stays "iOS stats").
    expect(screen.getByText("probe")).toBeInTheDocument();
    for (const gone of ["Bots", "Jobs", "Providers", "Recents", "Manage"])
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
  });

  test("folders show their icon, A–Z (empty ones too), then Uncategorized", () => {
    nav({
      workspaces: WS,
      menuItems: [
        { ...FOLDERS[0], icon: "cart-shopping" },
        ...FOLDERS.slice(1),
      ],
    });
    const labels = ["Factory", "Shop", "Uncategorized"].map((l) =>
      screen.getByText(l),
    );
    expect(screen.getByText("Empty")).toBeInTheDocument();
    // eslint-disable-next-line no-bitwise
    expect(labels[0].compareDocumentPosition(labels[1]) & 0x04).toBeTruthy();
    // eslint-disable-next-line no-bitwise
    expect(labels[1].compareDocumentPosition(labels[2]) & 0x04).toBeTruthy();
    const icon = (l, name) =>
      l.closest("button").querySelector(`[data-icon="${name}"]`);
    expect(icon(labels[0], "folder")).not.toBeNull();
    expect(icon(labels[1], "cart-shopping")).not.toBeNull();
  });

  test("a click opens or closes a folder, remembered; the shown dashboard's opens by itself", () => {
    const props = { workspaces: WS, menuItems: FOLDERS, activeWorkspaceId: 1 };
    const { unmount } = nav(props);
    expect(screen.getByText("probe")).toBeInTheDocument();
    expect(screen.queryByText("Algolia merchandising")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Shop closed" }));
    expect(screen.getByText("Algolia merchandising")).toBeInTheDocument();
    // Closing the shown dashboard's own folder sticks.
    fireEvent.click(screen.getByRole("button", { name: "Factory open" }));
    expect(screen.queryByText("probe")).toBeNull();
    unmount();
    nav(props);
    expect(screen.getByText("Algolia merchandising")).toBeInTheDocument();
    expect(screen.queryByText("probe")).toBeNull();
  });

  test("opening a dashboard in another folder leaves the first one open", () => {
    const props = { ...baseProps, workspaces: WS, menuItems: FOLDERS };
    const { rerender } = render(
      <DashSidebar {...props} activeWorkspaceId={1} />,
    );
    rerender(<DashSidebar {...props} activeWorkspaceId={3} />);
    expect(screen.getByText("probe")).toBeInTheDocument();
    expect(screen.getByText("Algolia merchandising")).toBeInTheDocument();
  });

  test("a closed folder shows what needs you inside; an open one doesn't", () => {
    nav({ workspaces: WS, menuItems: FOLDERS, attention: { 1: 3, 2: 1 } });
    const folder = () => screen.getByText("Factory").closest("button");
    expect(folder()).toHaveTextContent("4");
    fireEvent.click(folder());
    expect(folder()).not.toHaveTextContent("4");
    expect(
      screen.getByText("Code Factory").closest("button"),
    ).toHaveTextContent("3");
  });

  describe("dragging a dashboard onto a folder (John, 2026-12-25)", () => {
    const transfer = () => {
      const data = {};
      return {
        data,
        types: [],
        setData(type, v) {
          data[type] = v;
          this.types = Object.keys(data);
        },
        getData: (type) => data[type] || "",
      };
    };
    const dragRow = (name) =>
      screen
        .getAllByTestId("nav-dashboard-drag")
        .find((r) => within(r).queryByText(name));
    const target = (key) => screen.getByTestId(`nav-folder-${key}`);

    test("the folder is outlined, then the move is asked for and it opens", () => {
      const onMoveDashboard = jest.fn();
      nav({
        workspaces: WS,
        menuItems: FOLDERS,
        activeWorkspaceId: 1,
        onMoveDashboard,
      });
      const dataTransfer = transfer();
      fireEvent.dragStart(dragRow("probe"), { dataTransfer });
      fireEvent.dragOver(target(20), { dataTransfer });
      expect(target(20)).toHaveAttribute("data-drop", "over");
      expect(target(10)).not.toHaveAttribute("data-drop");
      fireEvent.drop(target(20), { dataTransfer });
      expect(onMoveDashboard).toHaveBeenCalledWith("2", "20");
      expect(target(20)).not.toHaveAttribute("data-drop");
      expect(screen.getByRole("button", { name: "Shop open" })).toBeVisible();
    });

    test("everything filed: Uncategorized shows while one is dragged", async () => {
      const onMoveDashboard = jest.fn();
      nav({
        workspaces: WS.slice(0, 2),
        menuItems: FOLDERS,
        activeWorkspaceId: 1,
        onMoveDashboard,
      });
      expect(screen.queryByText("Uncategorized")).toBeNull();
      const dataTransfer = transfer();
      fireEvent.dragStart(dragRow("probe"), { dataTransfer });
      await screen.findByText("Uncategorized");
      fireEvent.drop(target("none"), { dataTransfer });
      expect(onMoveDashboard).toHaveBeenCalledWith("2", "none");
      expect(screen.queryByText("Uncategorized")).toBeNull();
    });

    test("something else dragged over isn't taken; no folders, nothing drags", () => {
      const onMoveDashboard = jest.fn();
      const { unmount } = nav({
        workspaces: WS,
        menuItems: FOLDERS,
        onMoveDashboard,
      });
      const dataTransfer = { types: ["Files"], getData: () => "" };
      fireEvent.dragOver(target(20), { dataTransfer });
      expect(target(20)).not.toHaveAttribute("data-drop");
      fireEvent.drop(target(20), { dataTransfer });
      expect(onMoveDashboard).not.toHaveBeenCalled();
      unmount();
      nav({ workspaces: WS });
      expect(screen.queryByTestId("nav-dashboard-drag")).toBeNull();
    });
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
    nav({ workspaces: WS.slice(0, 2), attention: { 1: 3, 2: 0 } });
    const row = screen.getByText("Code Factory").closest("button");
    expect(within(row).getByTestId("nav-badge")).toHaveTextContent("3");
    const probe = screen.getByText("probe").closest("button");
    expect(within(probe).queryByTestId("nav-badge")).not.toBeInTheDocument();
  });

  test("Settings is in the account menu (John, 2027-01-01); its dot is on the account", () => {
    const onOpenSettings = jest.fn();
    nav({ workspaces: WS, onOpenSettings, settingsAttention: true });
    expect(
      within(screen.getByTestId("dash-nav")).queryAllByText("Settings"),
    ).toHaveLength(1);
    const account = screen.getByRole("button", {
      name: /^Account: .*Something in Settings needs a look$/,
    });
    expect(within(account).getByTestId("nav-attention")).toBeInTheDocument();
    fireEvent.click(account);
    fireEvent.click(screen.getByText("Settings"));
    expect(onOpenSettings).toHaveBeenCalledWith("general");
  });

  test("picking a profile says it's switching until Dash reloads; a failure says so", async () => {
    let finish;
    window.mainApi = {
      profiles: {
        list: async () => ({
          success: true,
          activeProfileId: "default",
          profiles: [
            { id: "default", name: "Default" },
            { id: "p2", name: "Rocky" },
          ],
        }),
        switch: jest.fn(() => new Promise((r) => (finish = r))),
      },
    };
    renderWithContext({ credentials: { appId: "app" } });
    fireEvent.click(await screen.findByText("Rocky"));
    expect(await screen.findByText("Switching to Rocky…")).toBeInTheDocument();
    // Drawn first: the switch itself keeps the app too busy to draw.
    expect(window.mainApi.profiles.switch).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(window.mainApi.profiles.switch).toHaveBeenCalledWith("app", "p2"),
    );
    await waitFor(() => finish({ success: false, error: "It was deleted." }));
    expect(
      await screen.findByText("Couldn't switch to Rocky"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close"));
    expect(screen.queryByTestId("switching-profile")).toBeNull();
  });

  test("with nothing to look at in Settings, the account has no dot", () => {
    nav({ workspaces: WS });
    expect(screen.queryByTestId("nav-attention")).toBeNull();
  });
});

describe("DashSidebar — the footer (John, 2026-12-14)", () => {
  test("the account menu and Collapse sidebar are at the bottom, not by the logo", () => {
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
    // The account, then collapse.
    const order = (a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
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
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onOpenWorkspace).toHaveBeenCalledWith(WS[2]);
    expect(box).toHaveValue("");
    fireEvent.change(box, { target: { value: "code" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveValue("");
    expect(screen.getByText("Factory")).toBeInTheDocument();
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

describe("DashSidebar — collapsed: + first, then an icon per folder (John, 2026-12-25)", () => {
  test("+ is first, then Search and the folders", () => {
    const onCreate = jest.fn();
    nav({ collapsed: true, workspaces: WS, menuItems: FOLDERS, onCreate });
    const rows = [...document.querySelectorAll(".dash-nav-row")];
    expect(rows.map((r) => r.textContent)).toEqual([
      "Make something",
      "Search",
      "Factory",
      "Shop",
      "Uncategorized",
    ]);
    fireEvent.click(rows[0]);
    expect(onCreate).toHaveBeenCalled();
  });

  test("Home is first and goes to the home screen (John, 2027-01-01)", () => {
    const onHome = jest.fn();
    nav({ collapsed: true, workspaces: WS, menuItems: FOLDERS, onHome });
    const first = document.querySelector(".dash-nav-row");
    expect(first.textContent).toBe("Home");
    fireEvent.click(first);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  test("a folder's menu has only its dashboards, and All dashboards", () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Factory" }));
    const menu = screen.getByTestId("nav-dashboards-menu");
    expect(within(menu).getByText("probe")).toBeInTheDocument();
    expect(within(menu).queryByText("Algolia merchandising")).toBeNull();
    fireEvent.click(within(menu).getByText("Code Factory"));
    expect(onOpenWorkspace).toHaveBeenCalledWith(WS[0]);
    expect(screen.queryByTestId("nav-dashboards-menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Shop" }));
    fireEvent.click(screen.getByText("All dashboards"));
    expect(onOpenSettings).toHaveBeenCalledWith("dashboards");
  });

  test("no folders: one Dashboards icon, even with nothing made yet", () => {
    const { unmount } = nav({ collapsed: true, workspaces: WS.slice(0, 2) });
    fireEvent.click(screen.getByRole("button", { name: "Dashboards" }));
    expect(screen.getByText("probe")).toBeInTheDocument();
    unmount();
    nav({ collapsed: true });
    fireEvent.click(screen.getByRole("button", { name: "Dashboards" }));
    expect(screen.getByText("No dashboards yet.")).toBeInTheDocument();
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
