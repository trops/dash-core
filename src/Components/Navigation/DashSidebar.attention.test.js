/**
 * @jest-environment jsdom
 *
 * The left nav's counts from real needs-you items (DASH-292): the stage
 * feeds `needsByDashboard(useNeedsYou().needs)` to DashSidebar's
 * `attention`. Here the real useNeedsYou reads bots, approvals, failed runs
 * and the Dash team's plans (window.mainApi), and each dashboard shows how
 * many of them are its own; the Dash team's items count on none.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import { useNeedsYou } from "../Bots/BotNotifications/useNeedsYou";
import { needsByDashboard } from "./shownDashboard";
import { DashSidebar } from "./DashSidebar";

// The account menu's headlessui comes through dash-electron at runtime.
jest.mock(
  "@headlessui/react",
  () => {
    const React = require("react");
    const Popover = ({ children }) =>
      (typeof children === "function" ? children : () => children)({
        open: false,
        close: () => {},
      });
    Popover.Button = React.forwardRef(({ children, ...rest }, ref) => (
      <button ref={ref} {...rest}>
        {children}
      </button>
    ));
    Popover.Panel = () => null;
    return { Popover, Transition: () => null };
  },
  { virtual: true },
);

const NOW = Date.now();
const iso = (minsAgo) => new Date(NOW - minsAgo * 60000).toISOString();

const WORKSPACES = [
  { id: 7, name: "Kitchen Sink", menuId: null },
  { id: 9, name: "Algolia Search", menuId: null },
  { id: 11, name: "Quiet one", menuId: null },
];
const BOTS = [
  { id: "inbox", name: "Inbox Watch", workspaceId: 7, mcpServers: ["Gmail"] },
  { id: "index", name: "Index Watch", workspaceId: 9 },
  { id: "lead_7", name: "Kitchen Sink Lead", role: "lead", workspaceId: 7 },
];
const ask = (id, botId) => ({
  id,
  createdAt: iso(5),
  request: {
    botId,
    serverName: "Gmail",
    toolName: "search_messages",
    input: { query: "newer_than:1d" },
  },
});

beforeEach(() => {
  window.localStorage.clear();
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue(BOTS),
      // Two asks from Kitchen Sink's Inbox Watch.
      listApprovals: jest
        .fn()
        .mockResolvedValue([ask("a1", "inbox"), ask("a2", "inbox")]),
      listRunning: jest.fn().mockResolvedValue([]),
      listRecentRuns: jest.fn().mockResolvedValue([]),
      // Algolia Search's Index Watch failed.
      lastRuns: jest.fn().mockResolvedValue({
        index: { at: iso(20), status: "failed", error: "It timed out." },
      }),
      getPauseState: jest.fn().mockResolvedValue({ bots: [] }),
      budgetStatus: jest.fn().mockResolvedValue({}),
      listDashTeam: jest
        .fn()
        .mockResolvedValue([
          { id: "b_planner", role: "planner", name: "Planner" },
        ]),
      listLeads: jest.fn().mockResolvedValue([
        {
          botId: "lead_7",
          leadName: "Kitchen Sink Lead",
          dashboardId: 7,
          dashboardName: "Kitchen Sink",
        },
      ]),
      listCreateRecent: jest.fn().mockResolvedValue([]),
      removeListener: jest.fn(),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

// What DashboardStage does: every need, counted by its dashboard.
function Nav() {
  const { needs } = useNeedsYou({ current: 7 });
  return (
    <DashSidebar
      collapsed={false}
      workspaces={WORKSPACES}
      menuItems={[]}
      activeWorkspaceId={7}
      attention={needsByDashboard(needs)}
      onOpenWorkspace={jest.fn()}
      onNewDashboard={jest.fn()}
      onOpenSettings={jest.fn()}
      onOpenCommandPalette={jest.fn()}
    />
  );
}

const row = (name) => screen.getByText(name).closest("button");

test("each dashboard shows what needs you on it", async () => {
  render(<Nav />);
  await waitFor(() => expect(row("Kitchen Sink")).toHaveTextContent("2"));
  expect(row("Algolia Search")).toHaveTextContent(/^Algolia Search1$/);
  expect(row("Quiet one")).toHaveTextContent(/^Quiet one$/);
  expect(within(row("Kitchen Sink")).getByText("2")).toBeInTheDocument();
});
