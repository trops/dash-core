import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MoveLeadWork, leadWorkText, moveSaves } from "./MoveLeadWork";

const lead = {
  id: "l",
  name: "Shop Lead",
  role: "lead",
  workspaceId: "3",
  mcpServers: ["Algolia", "Slack"],
  toolSelections: { Algolia: ["search"], Slack: ["send"] },
  skills: ["slack-approval"],
};
const bot = {
  id: "b",
  name: "Merchandiser",
  workspaceId: "3",
  mcpServers: ["Slack"],
  toolSelections: { Slack: ["read"] },
  skills: ["own"],
};

afterEach(() => {
  delete window.mainApi;
});

test("says what the lead still has; nothing when it has nothing", () => {
  expect(leadWorkText(lead)).toEqual({
    title: "This lead still has 2 connections and 1 skill.",
    names:
      "Algolia, Slack, and the skill slack-approval. Your bots do the work, so give them to one.",
  });
  expect(leadWorkText({ id: "l" })).toBeNull();
});

test("the bot keeps its own; a shared connection keeps the bot's tools", () => {
  const [to, from] = moveSaves(lead, bot);
  expect(to).toEqual({
    id: "b",
    mcpServers: ["Slack", "Algolia"],
    toolSelections: { Slack: ["read"], Algolia: ["search"] },
    skills: ["own", "slack-approval"],
  });
  expect(from).toMatchObject({ id: "l", mcpServers: [], skills: [] });
});

const api = (save) => {
  window.mainApi = {
    bots: {
      get: jest.fn((id) => Promise.resolve(id === "l" ? lead : bot)),
      save,
    },
  };
};

test("Move them saves the bot, then the lead; only its own team is offered", async () => {
  const save = jest.fn().mockResolvedValue({});
  api(save);
  render(
    <MoveLeadWork
      lead={lead}
      bots={[lead, bot, { id: "o", name: "Elsewhere", workspaceId: "9" }]}
    />,
  );
  expect(screen.queryByText("Elsewhere")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Move them" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls.map(([d]) => d.id)).toEqual(["b", "l"]);
});

test("the bot couldn't be saved: the lead keeps everything, and it says why", async () => {
  const save = jest.fn().mockRejectedValue(new Error("No such connection"));
  api(save);
  render(<MoveLeadWork lead={lead} bots={[lead, bot]} />);
  fireEvent.click(screen.getByRole("button", { name: "Move them" }));
  expect(await screen.findByText(/No such connection/)).toBeInTheDocument();
  expect(save).toHaveBeenCalledTimes(1);
});

test("no bot to give them to", () => {
  render(<MoveLeadWork lead={lead} bots={[lead]} />);
  expect(screen.getByRole("button", { name: "Move them" })).toBeDisabled();
  expect(screen.getByText(/Add a bot to this dashboard first/)).toBeTruthy();
});
