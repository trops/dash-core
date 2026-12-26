/**
 * ConnectApp — connecting an app: its key is sent, a refused key says so,
 * the picked bots get the connection, and a sign-in opens at once or after
 * choosing MCP.
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ConnectApp } from "./ConnectApp";
import { lookOf, publicApp } from "./apps";

const app = {
  service: "github",
  name: "GitHub",
  about: "Issues, pull requests, code",
  look: lookOf("GitHub", "github"),
  api: {
    type: "github",
    mcpConfig: { transport: "openconnector", service: "github" },
    credentialSchema: {
      apiKey: { displayName: "API key", required: true, secret: true },
    },
  },
};
const bots = [
  { id: "l", name: "Lead", role: "lead" },
  { id: "a", name: "Triage", mcpServers: ["Jira"] },
  { id: "b", name: "Coder", mcpServers: ["GitHub work"] },
];

const setup = (props = {}) => {
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue(bots),
      save: jest.fn().mockResolvedValue({}),
    },
  };
  const connect = jest.fn().mockResolvedValue({});
  const onClose = jest.fn();
  render(
    <ConnectApp
      app={app}
      takenNames={["GitHub"]}
      typeOf={(n) => (n === "GitHub work" ? "github" : "jira")}
      connect={connect}
      onClose={onClose}
      {...props}
    />,
  );
  return { connect, onClose };
};
const submit = (key = " k ") => {
  fireEvent.change(screen.getByLabelText("Your GitHub key"), {
    target: { value: key },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
};

afterEach(() => {
  delete window.mainApi;
});

it("connects under a free name, then gives it to the picked bot", async () => {
  const { connect, onClose } = setup();
  expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
  submit();
  await screen.findByText("GitHub is connected");
  expect(connect).toHaveBeenCalledWith(
    expect.objectContaining({
      server: app.api,
      via: "api",
      name: "GitHub 2",
      credentials: { apiKey: "k" },
    }),
  );
  // A team lead uses the connections it's given too.
  expect(screen.getByRole("button", { name: /Lead/ })).toBeEnabled();
  // One connection of each app per bot (DASH-353).
  expect(screen.getByRole("button", { name: /Coder/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Triage/ }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledWith(true, "GitHub 2"));
  expect(window.mainApi.bots.save).toHaveBeenCalledTimes(1);
  expect(window.mainApi.bots.save).toHaveBeenCalledWith({
    id: "a",
    mcpServers: ["Jira", "GitHub 2"],
  });
});

it("a refused key says so and connects nothing", async () => {
  setup({ connect: jest.fn().mockRejectedValue(new Error("401")) });
  submit("bad");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "GitHub didn't accept that key.",
  );
  expect(window.mainApi.bots.list).not.toHaveBeenCalled();
});

const oauth = {
  id: "notion",
  type: "notion",
  mcpConfig: { transport: "streamable_http", url: "https://x", auth: "oauth" },
};
const notion = { ...app, service: "notion", name: "Notion", mcp: oauth };

it("an app with one way in opens its sign-in at once; Cancel drops it", async () => {
  let finish;
  const connect = jest.fn(() => new Promise((r) => (finish = r)));
  const { onClose } = setup({ app: { ...notion, api: null }, connect });
  expect(screen.getByRole("status")).toHaveTextContent("Waiting for you");
  expect(connect).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Open the page again" }));
  expect(connect).toHaveBeenCalledTimes(2);
  // The first page's sign-in no longer counts.
  expect(connect.mock.calls[0][0].isCancelled()).toBe(true);
  expect(connect.mock.calls[1][0].isCancelled()).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalledWith(false);
  finish({});
});

it("an app with both opens on the choice, with MCP picked", async () => {
  const { connect } = setup({ app: notion });
  expect(connect).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /^MCP/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.queryByLabelText("Your Notion key")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^API/ }));
  expect(screen.getByLabelText("Your Notion key")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^MCP/ }));
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText("Notion is connected");
  expect(connect.mock.calls[0][0]).toMatchObject({ via: "mcp", server: oauth });
});

it("someone else's program names its maker, and its folder is picked", async () => {
  const mine = publicApp({
    id: "io.github.jo/mcp-obsidian",
    name: "mcp-obsidian",
    maker: "jo",
    description: "Notes",
    more: "https://github.com/jo/mcp-obsidian",
    mcpConfig: { transport: "stdio", command: "npx", args: [] },
    credentialSchema: {
      VAULT: { type: "directory", displayName: "VAULT", required: true },
      DATA_DIR: { type: "directory", displayName: "DATA_DIR" },
    },
  });
  const { connect } = setup({ app: mine });
  window.mainApi.dialog = { chooseFile: jest.fn().mockResolvedValue("/n") };
  expect(
    screen.getByText(/not by Obsidian. It runs on your Mac/),
  ).toHaveTextContent("made by jo");
  expect(screen.getByRole("button", { name: "Add it" })).toBeDisabled();
  // Its own page opens before anything is added.
  window.mainApi.shell = { openExternal: jest.fn() };
  fireEvent.click(screen.getByRole("button", { name: "See it on GitHub" }));
  expect(window.mainApi.shell.openExternal).toHaveBeenCalledWith(
    "https://github.com/jo/mcp-obsidian",
  );
  expect(connect).not.toHaveBeenCalled();
  // Only what it needs, by a plain name.
  expect(screen.queryByText(/DATA_DIR/)).toBeNull();
  fireEvent.click(screen.getByLabelText("Your Obsidian folder"));
  await screen.findByText("/n");
  fireEvent.click(screen.getByRole("button", { name: "Add it" }));
  await waitFor(() =>
    expect(connect.mock.calls[0][0].credentials).toEqual({ VAULT: "/n" }),
  );
});
