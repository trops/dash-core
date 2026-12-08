/**
 * Settings › Privacy & Security (DASH-305): a list page — Settings, Help,
 * bots and packages beside the picked one, flat. The security switches
 * wait for the page's one Save (turning one off asks first); grants act
 * at once.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { PrivacySecuritySection } from "./PrivacySecuritySection";
import { AppContext } from "../../../Context/App/AppContext";
import { SettingsLeaveGuard } from "../settingsLeaveGuard";

const rows = [
  {
    widgetId: "trops.notes.NotesWidget",
    hasManifest: true,
    grantOrigin: "declared",
    declared: { servers: { filesystem: { tools: ["read_file"] } } },
    granted: {
      grantOrigin: "declared",
      servers: { filesystem: { tools: ["read_file"] } },
    },
  },
  {
    widgetId: "trops.legacy.Legacy",
    hasManifest: false,
    grantOrigin: null,
    declared: null,
    granted: null,
  },
];

beforeEach(() => {
  window.mainApi = {
    widgetMcp: {
      listAll: jest.fn().mockResolvedValue(rows),
      revoke: jest.fn().mockResolvedValue(true),
      setGrant: jest.fn().mockResolvedValue(true),
    },
    mcp: { getCatalog: jest.fn().mockResolvedValue({ catalog: [] }) },
  };
});
afterEach(() => {
  delete window.mainApi;
});

function renderPage(setDirty = null) {
  const ctx = {
    providers: {},
    settings: { security: {} },
    changeSettings: jest.fn(),
  };
  render(
    <SettingsLeaveGuard.Provider value={{ setDirty }}>
      <AppContext.Provider value={ctx}>
        <PrivacySecuritySection workspaces={[]} />
      </AppContext.Provider>
    </SettingsLeaveGuard.Provider>,
  );
  return ctx;
}

const sw = (name) => screen.getByRole("switch", { name });

test("the list: Settings, Help, then the packages by whether they have grants", async () => {
  renderPage();
  const list = await screen.findByRole("list", { name: "Permissions" });
  expect(
    within(list).getByRole("button", { name: /Settings/ }),
  ).toHaveAttribute("aria-current", "true");
  expect(within(list).getByText("Has grants")).toBeInTheDocument();
  expect(within(list).getByText("No grants")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "A-Z" }));
  expect(within(list).getByText("Packages")).toBeInTheDocument();
});

test("Settings: the switches wait for Save; turning one off asks first", async () => {
  const setDirty = jest.fn();
  const ctx = renderPage(setDirty);
  await screen.findByRole("heading", { level: 1, name: "Settings" });
  expect(sw("Enforce widget MCP permissions")).toBeChecked();
  fireEvent.click(sw("Just-in-time consent prompts"));
  // Asked first: nothing changes until confirmed.
  expect(sw("Just-in-time consent prompts")).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Disable prompts" }));
  expect(sw("Just-in-time consent prompts")).not.toBeChecked();
  expect(ctx.changeSettings).not.toHaveBeenCalled();
  expect(setDirty).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(ctx.changeSettings).toHaveBeenCalledWith({
      security: { enableJitConsent: false },
    }),
  );
});

test("Settings: Test prompt is a row action", async () => {
  window.mainApi.mcp.callTool = jest
    .fn()
    .mockResolvedValue({ message: "Server not connected" });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Test prompt" }));
  expect(await screen.findByText(/Last test \(granted\)/)).toBeInTheDocument();
});

test("Help shows how grants work, with example rows", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Help/ }));
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "How widget MCP permissions work",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText("@example/code-search")).toBeInTheDocument();
});

test("a package: its widgets, Revoke all asks, and Grant manually opens", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /@trops\/notes/ }));
  expect(
    screen.getByRole("heading", { level: 1, name: "@trops/notes" }),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Revoke all in package" }),
  );
  fireEvent.click(
    within(screen.getByTestId("confirmation-modal")).getByRole("button", {
      name: "Revoke all",
    }),
  );
  await waitFor(() =>
    expect(window.mainApi.widgetMcp.revoke).toHaveBeenCalledWith(
      "trops.notes.NotesWidget",
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: /@trops\/legacy/ }));
  fireEvent.click(screen.getByRole("button", { name: "Grant manually" }));
  expect(
    await screen.findByText("Grant manually: trops.legacy.Legacy"),
  ).toBeInTheDocument();
});

test("unsaved switches outlive the view: picking another item asks first", async () => {
  const setDirty = jest.fn();
  renderPage(setDirty);
  await screen.findByRole("heading", { level: 1, name: "Settings" });
  fireEvent.click(sw("Enforce widget MCP permissions"));
  fireEvent.click(screen.getByRole("button", { name: "Disable enforcement" }));
  expect(setDirty).toHaveBeenLastCalledWith(true);

  // Cancel: stays on Settings with the edit.
  fireEvent.click(screen.getByRole("button", { name: /Help/ }));
  fireEvent.click(
    within(screen.getByTestId("confirmation-modal")).getByRole("button", {
      name: /Cancel/,
    }),
  );
  expect(sw("Enforce widget MCP permissions")).not.toBeChecked();

  // Discard: goes, and the edit is gone.
  fireEvent.click(screen.getByRole("button", { name: /Help/ }));
  fireEvent.click(
    within(screen.getByTestId("confirmation-modal")).getByRole("button", {
      name: "Discard",
    }),
  );
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "How widget MCP permissions work",
    }),
  ).toBeInTheDocument();
  await waitFor(() => expect(setDirty).toHaveBeenLastCalledWith(false));
});

test("a package view has no Save / Discard: its actions apply at once", async () => {
  renderPage();
  await screen.findByRole("heading", { level: 1, name: "Settings" });
  expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /trops\/notes/ }));
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByText("No unsaved changes")).toBeNull();
});
