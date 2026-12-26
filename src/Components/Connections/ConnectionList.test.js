/**
 * A widget's connections in its place, one test for each approved picture
 * (mcp-providers PRD, "Setting up a widget's connections").
 */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AppContext } from "../../Context/App/AppContext";
import { connectionRows } from "../../utils/connectionRows";
import { ConnectionGate } from "./ConnectionList";

const FILES = "@modelcontextprotocol/server-filesystem";
const OC = "@oomol-lab/open-connector/algolia";
const mockApps = [
  {
    service: "filesystem",
    name: "Filesystem",
    mcp: { id: "filesystem", mcpConfig: { args: ["-y", FILES] } },
  },
  {
    service: "algolia",
    name: "Algolia",
    api: { mcpConfig: { transport: "openconnector", service: "algolia" } },
    mcp: { id: "algolia", mcpConfig: { args: ["-y", "algolia-mcp"] } },
  },
];
jest.mock("../Settings/connections/useApps", () => ({
  useApps: () => mockApps,
}));
let mockWindow = null;
jest.mock("../Settings/connections/ConnectApp", () => ({
  ConnectApp: (props) => {
    mockWindow = props;
    return <div role="dialog">{`${props.app.name} by ${props.startWith}`}</div>;
  },
}));

const files = { type: "filesystem", connector: FILES, required: true };
const conn = (id, type) => ({
  type,
  providerClass: "mcp",
  connector: { id },
});

function show(declared, providers = {}, picks = {}, onChange = null) {
  const onPick = jest.fn();
  const ui = (has) => (
    <AppContext.Provider value={{ providers: has, credentials: {} }}>
      <ConnectionGate
        rows={connectionRows(declared, (type) => picks[type], has)}
        onPick={onPick}
        onChange={onChange}
      >
        <p>the widget</p>
      </ConnectionGate>
    </AppContext.Provider>
  );
  const r = render(ui(providers));
  return { onPick, again: (has) => r.rerender(ui(has)) };
}
const widget = () => screen.queryByText("the widget");

test("all there, or only an optional one missing: the widget", () => {
  show([files], { A: conn(FILES, "filesystem") }, { filesystem: "A" });
  expect(widget()).toBeTruthy();
});

test("an optional one never holds the widget back", () => {
  show([{ ...files, required: false }]);
  expect(widget()).toBeTruthy();
});

test("one missing: names it, with its ID, and sets it up in place", () => {
  const { onPick } = show([files]);
  expect(widget()).toBeNull();
  expect(screen.getByText("This widget uses Filesystem")).toBeTruthy();
  expect(screen.getByText(FILES)).toBeTruthy();
  fireEvent.click(screen.getByText("Set up Filesystem"));
  expect(screen.getByRole("dialog").textContent).toBe("Filesystem by mcp");
  act(() => mockWindow.onClose(true, "My files"));
  expect(onPick).toHaveBeenCalledWith("filesystem", "My files");
});

test("the connect window stays open when the new connection arrives under it", () => {
  const picks = {};
  const { again } = show([files], {}, picks);
  fireEvent.click(screen.getByText("Set up Filesystem"));
  picks.filesystem = "New";
  again({ New: conn(FILES, "filesystem") });
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(widget()).toBeNull();
  act(() => mockWindow.onClose(true, "New"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(widget()).toBeTruthy();
});

test("two that fit: a choice, not a button", () => {
  const { onPick } = show([files], {
    A: conn(FILES, "filesystem"),
    B: conn(FILES, "filesystem"),
  });
  expect(screen.queryByText("Set up Filesystem")).toBeNull();
  fireEvent.change(screen.getByLabelText("Filesystem connection"), {
    target: { value: "B" },
  });
  expect(onPick).toHaveBeenCalledWith("filesystem", "B");
});

test("several: one list, each with what's left to do", () => {
  show(
    [
      files,
      { type: "algolia", connector: OC, required: true },
      { type: "slack", connector: "slack-mcp-server", required: false },
    ],
    { A: conn(FILES, "filesystem") },
    { filesystem: "A" },
  );
  expect(screen.getByText("This widget uses 3 connections")).toBeTruthy();
  const [ready, missing, optional] = screen
    .getAllByTestId("connection-row")
    .map((r) => r.textContent);
  expect(ready).toMatch(/Filesystem.*Ready/);
  expect(missing).toMatch(/Algolia/);
  expect(screen.getByLabelText("Set up Algolia")).toBeTruthy();
  expect(optional).toMatch(/Slack.*Optional/);
});

test("one that doesn't name its connection can't be set up; AI can change it", () => {
  const onChange = jest.fn();
  const declared = [{ type: "algolia", providerClass: "mcp", required: true }];
  show([files, ...declared], {}, {}, onChange);
  expect(screen.getByText("This widget can't be set up")).toBeTruthy();
  expect(
    screen.getByText(/It uses Algolia but doesn't say which/),
  ).toBeTruthy();
  expect(screen.queryByText(/^Set up/)).toBeNull();
  fireEvent.click(screen.getByText("Change with AI"));
  expect(onChange).toHaveBeenCalled();
});

test("what Dash can't list opens Settings › Connections", () => {
  const asked = jest.fn();
  window.addEventListener("dash:open-settings-create-provider", asked);
  show([{ type: "openai", providerClass: "credential", required: true }]);
  fireEvent.click(screen.getByText(/^Set up OpenAI$/i));
  expect(asked.mock.calls[0][0].detail).toEqual({
    type: "openai",
    providerClass: "credential",
  });
  window.removeEventListener("dash:open-settings-create-provider", asked);
});
