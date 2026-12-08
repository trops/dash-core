/**
 * Settings › General (DASH-305): flat sections, the switches wait for the
 * one Save / Discard, and the unsaved guard knows about them.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { GeneralSection } from "./GeneralSection";
import { AppContext } from "../../../Context/App/AppContext";
import { SettingsLeaveGuard } from "../settingsLeaveGuard";

beforeEach(() => {
  window.mainApi = {
    bots: {
      getSettings: jest.fn().mockResolvedValue({
        autoLeads: true,
        background: true,
        startAtLogin: true,
        keepAwake: false,
      }),
      setSettings: jest.fn().mockResolvedValue({}),
    },
    profiles: {
      list: jest.fn().mockResolvedValue({
        success: true,
        activeProfileId: "default",
        profiles: [{ id: "default", name: "Default" }],
      }),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

const sw = (name) => screen.getByRole("switch", { name });

function renderPage(ctx = {}, setDirty = null) {
  const value = {
    credentials: { appId: "@trops/dash-electron" },
    settings: { checkForUpdatesOnLaunch: true },
    debugMode: false,
    changeSettings: jest.fn(),
    changeDebugMode: jest.fn(),
    openDataDirectory: jest.fn(),
    dashApi: {
      getDataDirectory: (ok) => ok(null, { dataDirectory: "/data/Dash" }),
    },
    ...ctx,
  };
  render(
    <SettingsLeaveGuard.Provider value={{ setDirty }}>
      <AppContext.Provider value={value}>
        <GeneralSection />
      </AppContext.Provider>
    </SettingsLeaveGuard.Provider>,
  );
  return value;
}

test("the page title and its four flat sections", async () => {
  renderPage();
  expect(
    screen.getByRole("heading", { level: 1, name: "General" }),
  ).toBeInTheDocument();
  for (const name of [
    "Starting up",
    "Bots in the background",
    "Application data",
    "App info",
  ]) {
    expect(await screen.findByRole("region", { name })).toBeInTheDocument();
  }
});

test("shows the saved settings", async () => {
  renderPage();
  await waitFor(() =>
    expect(sw("Keep bots running when the window is closed")).toBeChecked(),
  );
  expect(sw("Start Dash at login")).toBeChecked();
  expect(sw("Keep the computer awake for scheduled bots")).not.toBeChecked();
  expect(sw("Delete finished jobs after 90 days")).not.toBeChecked();
  expect(sw("Check for updates on launch")).toBeChecked();
  expect(sw("Debug mode")).not.toBeChecked();
});

test("a switch waits for Save, then saves only what changed", async () => {
  const setDirty = jest.fn();
  const ctx = renderPage({}, setDirty);
  await waitFor(() => expect(sw("Start Dash at login")).toBeChecked());
  expect(screen.getByText("No unsaved changes")).toBeInTheDocument();

  fireEvent.click(sw("Keep the computer awake for scheduled bots"));
  fireEvent.click(sw("Check for updates on launch"));
  fireEvent.click(sw("Debug mode"));
  expect(sw("Keep the computer awake for scheduled bots")).toBeChecked();
  expect(window.mainApi.bots.setSettings).not.toHaveBeenCalled();
  expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  expect(setDirty).toHaveBeenLastCalledWith(true);

  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(window.mainApi.bots.setSettings).toHaveBeenCalledWith({
      keepAwake: true,
    }),
  );
  expect(ctx.changeSettings).toHaveBeenCalledWith({
    checkForUpdatesOnLaunch: false,
  });
  expect(ctx.changeDebugMode).toHaveBeenCalledWith(true);
  await waitFor(() =>
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument(),
  );
  expect(setDirty).toHaveBeenLastCalledWith(false);
});

test("Discard puts the switches back", async () => {
  renderPage();
  await waitFor(() => expect(sw("Start Dash at login")).toBeChecked());
  fireEvent.click(sw("Start Dash at login"));
  expect(sw("Start Dash at login")).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(sw("Start Dash at login")).toBeChecked();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("turning a switch back to what's saved isn't a change", async () => {
  renderPage();
  await waitFor(() => expect(sw("Start Dash at login")).toBeChecked());
  fireEvent.click(sw("Debug mode"));
  fireEvent.click(sw("Debug mode"));
  expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
});

test("a save that fails says so and keeps the change", async () => {
  window.mainApi.bots.setSettings.mockRejectedValue(new Error("Disk full"));
  renderPage();
  await waitFor(() => expect(sw("Start Dash at login")).toBeChecked());
  fireEvent.click(sw("Start Dash at login"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
  expect(sw("Start Dash at login")).not.toBeChecked();
  expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
});

test("with background off, login and keep-awake don't apply and are hidden", async () => {
  window.mainApi.bots.getSettings.mockResolvedValue({
    background: false,
    startAtLogin: true,
    keepAwake: true,
  });
  renderPage();
  await waitFor(() =>
    expect(sw("Keep bots running when the window is closed")).not.toBeChecked(),
  );
  expect(
    screen.queryByRole("switch", { name: "Start Dash at login" }),
  ).toBeNull();
  expect(
    screen.queryByRole("switch", {
      name: "Keep the computer awake for scheduled bots",
    }),
  ).toBeNull();
});

test("without the bots API the bot rows are hidden", () => {
  delete window.mainApi;
  renderPage();
  expect(screen.queryByText("Bots in the background")).toBeNull();
  expect(
    screen.queryByRole("switch", { name: "Start Dash at login" }),
  ).toBeNull();
});

test("Application data: the folder's path and Open Folder", async () => {
  const ctx = renderPage();
  expect(await screen.findByText("/data/Dash")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open Folder" }));
  expect(ctx.openDataDirectory).toHaveBeenCalled();
});

test("Backup: Save to file… saves the active profile", async () => {
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: "Save to file…" }));
  await waitFor(() =>
    expect(window.mainApi.profiles.list).toHaveBeenCalledWith(
      "@trops/dash-electron",
    ),
  );
});

test("App info shows the version the app reports and the app ID", async () => {
  window.mainApi.app = { getVersion: jest.fn().mockResolvedValue("0.0.1027") };
  renderPage();
  expect(await screen.findByText("0.0.1027")).toBeInTheDocument();
  expect(screen.getByText("Version")).toBeInTheDocument();
  expect(screen.getByText("@trops/dash-electron")).toBeInTheDocument();
});

test("a version passed in is shown without asking", async () => {
  window.mainApi.app = { getVersion: jest.fn() };
  renderPage({ credentials: { appId: "a", version: "9.9.9" } });
  expect(await screen.findByText("9.9.9")).toBeInTheDocument();
  expect(window.mainApi.app.getVersion).not.toHaveBeenCalled();
});

test("no version handler: no Version row", async () => {
  renderPage();
  await screen.findByText("App info");
  expect(screen.queryByText("Version")).toBeNull();
});
