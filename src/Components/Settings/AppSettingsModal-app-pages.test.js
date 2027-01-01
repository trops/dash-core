/**
 * @jest-environment jsdom
 *
 * The App pages in the Settings window (DASH-305): each draws its own
 * title (no second header), a page's Save / Discard sits in the window's
 * footer, and leaving with unsaved changes asks first. General is part of
 * Account & app (the Library board, DASH-317).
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
import { AppSettingsModal } from "./AppSettingsModal";
import { AppContext } from "../../Context/App/AppContext";

// The other App pages have their own tests.
jest.mock("./sections/AccountSection", () => ({
  AccountSection: () => <h1>Account</h1>,
}));
jest.mock("./sections/NotificationsSection", () => ({
  NotificationsSection: () => null,
}));
jest.mock("./sections/McpServerSection", () => ({
  McpServerSection: ({ workspaces }) => (
    <h1>MCP Server for {workspaces.length} dashboards</h1>
  ),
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

beforeEach(() => {
  window.mainApi = {
    bots: {
      getSettings: jest.fn().mockResolvedValue({ background: true }),
      setSettings: jest.fn().mockResolvedValue({}),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

function open(setIsOpen = jest.fn(), section = "general") {
  render(
    <AppContext.Provider
      value={{ settings: {}, credentials: { appId: "a" }, debugMode: false }}
    >
      <AppSettingsModal
        isOpen
        setIsOpen={setIsOpen}
        initialSection={section}
        workspaces={[{ id: 1 }, { id: 2 }]}
      />
    </AppContext.Provider>,
  );
  return setIsOpen;
}

test("Account & app: one title, with Account and General in it, not MCP Server", () => {
  open();
  expect(
    screen.getAllByRole("heading", { name: "Account & app" }),
  ).toHaveLength(1);
  expect(screen.getByRole("group", { name: "General" })).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 2, name: "General" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: /^MCP Server/ })).toBeNull();
});

test("MCP Server is its own page: from the menu, and from a link to it (DASH-372)", () => {
  const page = () =>
    screen.queryByRole("heading", { name: "MCP Server for 2 dashboards" });
  open(undefined, "mcp-server");
  expect(page()).toBeInTheDocument();
  expect(screen.queryByTestId("account-app-page")).toBeNull();
  const item = (name) => screen.getByRole("button", { name });
  expect(item("MCP Server")).toHaveAttribute("aria-current", "page");
  fireEvent.click(item("Account & app"));
  expect(page()).toBeNull();
  fireEvent.click(item("MCP Server"));
  expect(page()).toBeInTheDocument();
});

test("General's Save / Discard show in the window's footer once it has changes", async () => {
  open();
  const footer = await screen.findByTestId("settings-footer-actions");
  // Nothing changed: no footer bar (the Library board has none, DASH-317).
  expect(within(footer).queryByRole("button", { name: "Save" })).toBeNull();
  fireEvent.click(
    await screen.findByRole("switch", { name: "Start Dash at login" }),
  );
  await waitFor(() =>
    expect(
      within(footer).getByRole("button", { name: "Save" }),
    ).toBeInTheDocument(),
  );
  expect(within(footer).getByRole("button", { name: "Discard" })).toBeEnabled();
});

test("leaving General with unsaved changes asks first", async () => {
  const setIsOpen = open();
  const sw = await screen.findByRole("switch", { name: "Start Dash at login" });
  fireEvent.click(sw);
  fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
  expect(await screen.findByTestId("confirmation-modal")).toHaveTextContent(
    "Discard unsaved changes?",
  );
  fireEvent.click(
    within(screen.getByTestId("confirmation-modal")).getByRole("button", {
      name: "Discard",
    }),
  );
  expect(screen.queryByRole("group", { name: "General" })).toBeNull();
  expect(setIsOpen).not.toHaveBeenCalledWith(false);
});
