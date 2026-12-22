/**
 * ConnectApp — connecting an app: its key is sent, a refused key says so,
 * and the picked bots get the connection.
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ConnectApp } from "./ConnectApp";
import { lookOf } from "./apps";

const app = {
  service: "github",
  name: "GitHub",
  about: "Issues, pull requests, code",
  look: lookOf("GitHub", "github"),
  entry: {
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
  expect(connect).toHaveBeenCalledWith({
    app,
    name: "GitHub 2",
    credentials: { apiKey: "k" },
  });
  expect(screen.queryByRole("button", { name: /Lead/ })).toBeNull();
  // One connection of each app per bot (DASH-353).
  expect(screen.getByRole("button", { name: /Coder/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Triage/ }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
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
