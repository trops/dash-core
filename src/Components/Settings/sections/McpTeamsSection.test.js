/**
 * @jest-environment jsdom
 *
 * Settings › MCP Server › Bots and teams (DASH-373): All teams and Ask me
 * first wait for the page's Save; one team's own choice isn't here.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { McpTeamsSection } from "./McpTeamsSection";
import { PageDrafts } from "../AppSettingsPage";

jest.mock("../../Dashboard/ConfigListRow", () => ({
  useConfigTokens: () => ({ muted: "", strong: "", hairline: "", fieldBg: "" }),
}));

let settings;
let bots;
beforeEach(() => {
  settings = { asksPassphrase: true, allTeams: false, teams: [], teamsOff: [] };
  const set = (patch) =>
    Promise.resolve((settings = { ...settings, ...patch }));
  bots = {
    getMcpBotSettings: jest.fn(async () => settings),
    setAsksBotPassphrase: jest.fn((on) => set({ asksPassphrase: on })),
    setTakesMcpBots: jest.fn((_id, on) => set({ allTeams: on })),
  };
  window.mainApi = { bots };
});
afterEach(() => {
  delete window.mainApi;
});

const show = () =>
  render(
    <PageDrafts>
      <McpTeamsSection />
    </PageDrafts>,
  );
const all = () =>
  screen.findByRole("switch", { name: "All teams, including new ones" });
const ask = () =>
  screen.findByRole("switch", {
    name: "Ask me before an app creates or changes a bot",
  });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

test("both wait for Save, then are set", async () => {
  show();
  expect(await all()).not.toBeChecked();
  expect(await ask()).toBeChecked();
  fireEvent.click(await all());
  fireEvent.click(await ask());
  expect(bots.setTakesMcpBots).not.toHaveBeenCalled();
  save();
  await waitFor(() =>
    expect(bots.setTakesMcpBots).toHaveBeenCalledWith("*", true),
  );
  expect(bots.setAsksBotPassphrase).toHaveBeenCalledWith(false);
  expect(await all()).toBeChecked();
  expect(screen.queryByRole("checkbox")).toBeNull();
});

test("says what could go wrong only for the risky choice", async () => {
  show();
  await all();
  expect(screen.queryByText(/tricked or misused/)).toBeNull();
  expect(screen.queryByText(/without you seeing it first/)).toBeNull();
  expect(screen.queryByText("Risky")).toBeNull();
  expect(
    screen.getByText(/^Off: apps reach only the teams you turn on/),
  ).toBeInTheDocument();
  fireEvent.click(await all());
  fireEvent.click(await ask());
  expect(screen.getByText(/tricked or misused/)).toBeInTheDocument();
  expect(screen.getByText(/without you seeing it first/)).toBeInTheDocument();
  expect(screen.getAllByText("Risky")).toHaveLength(2);
});

test("one that fails says so and stays to try again", async () => {
  bots.setTakesMcpBots.mockRejectedValueOnce(new Error("No."));
  show();
  fireEvent.click(await all());
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("No. Try again.");
  expect(await all()).toBeChecked();
});

test("settings that can't be loaded say so", async () => {
  bots.getMcpBotSettings.mockRejectedValueOnce(new Error("nope"));
  show();
  expect(
    await screen.findByTestId("mcp-bot-settings-failed"),
  ).toHaveTextContent("Couldn't load the passphrase and team settings");
  expect(screen.queryByRole("switch")).toBeNull();
});
