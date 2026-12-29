/** Making a No AI bot (bot-teams TEAM-018 AC38, AC40). */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppContext } from "../../Context/App/AppContext";

const mockLead = [];
jest.mock("../LeadWorkspace/LeadWorkspace", () => ({
  LeadWorkspace: (p) => {
    mockLead.push(p);
    return <div data-testid="lead-stub" />;
  },
}));
jest.mock("../Bots/NewBotModal", () => ({ NewBotModal: () => null }));
jest.mock("../Theme/NewTheme/NewThemeModal", () => ({
  NewThemeModal: () => null,
}));
jest.mock("../../ComponentManager", () => ({ ComponentManager: {} }));
const { CreateWindow } = require("./CreateWindow");

const draft = {
  name: "Calendar",
  says: "It adds one event.",
  connections: ["Cal"],
  job: {
    id: "book",
    name: "Block time",
    says: "Adds an event",
    params: [{ key: "cal", label: "Calendar", options: ["Work"] }],
    steps: [
      { name: "find", note: "Finds a free hour", tool: "Cal › find", args: {} },
      {
        name: "add",
        note: "Adds an event",
        tool: "Cal › add",
        args: { title: "{item.title}", cal: "{with.cal}" },
      },
    ],
  },
};
const actions = [
  {
    name: "find",
    title: "Find a free time",
    what: "",
    looks: true,
    inputs: {},
  },
  {
    name: "add",
    title: "Create an event",
    what: "",
    looks: false,
    inputs: {
      type: "object",
      required: ["title"],
      properties: { title: { type: "string" }, cal: { type: "string" } },
    },
  },
];

function setup({ answer = { draft }, target = { id: "1", name: "Factory" } }) {
  mockLead.length = 0;
  const api = {
    bots: {
      list: jest.fn(async () => []),
      listToolSources: jest.fn(async () => [
        { name: "Cal" },
        { name: "Claude thing", connector: true },
      ]),
      getTeamValues: jest.fn(async () => ({ declared: [], values: {} })),
      save: jest.fn(async (b) => ({ id: "new", ...b })),
    },
    stepBuilder: {
      actions: jest.fn(async () => ({ actions })),
      draft: jest.fn(async () => answer),
      test: jest.fn(async ({ real }) => ({
        steps: [
          { name: "find", status: "looked", found: "10:00" },
          real
            ? { name: "add", status: "done", found: "made" }
            : {
                name: "add",
                status: "held",
                sends: { tool: "add", args: { title: "Fix it" } },
              },
        ],
      })),
    },
  };
  window.mainApi = api;
  const onMade = jest.fn();
  render(
    <AppContext.Provider value={{ credentials: { appId: "a" } }}>
      <CreateWindow
        request={{ seq: 1, making: { kind: "bot", target }, onMade }}
        onClose={jest.fn()}
        dashboards={[{ id: 1, name: "Factory" }]}
      />
    </AppContext.Provider>,
  );
  fireEvent.click(screen.getByTestId("selectable-card-No AI"));
  return { api, onMade };
}
const button = (name) => screen.getByRole("button", { name });
const describeIt = async () => {
  fireEvent.click(screen.getByText("Easiest"));
  fireEvent.change(screen.getByLabelText("Describe the bot"), {
    target: { value: "Block an hour" },
  });
  fireEvent.click(button("Write the steps"));
};
afterEach(() => {
  delete window.mainApi;
});

it("described, read, then saved with its job and connection", async () => {
  const { api, onMade } = setup({});
  await describeIt();
  expect(await screen.findByText("Finds a free hour")).toBeInTheDocument();
  expect(api.stepBuilder.draft).toHaveBeenCalledWith("Block an hour", {
    changes: [],
    current: null,
    workspaceId: "1",
  });
  expect(await screen.findByText("Only looks")).toBeInTheDocument();
  expect(screen.getByText("Changes something")).toBeInTheDocument();
  expect(
    screen.getByText(
      "Which calendar, each time you put this job in a workflow",
    ),
  ).toBeInTheDocument();
  expect(api.bots.save).not.toHaveBeenCalled();
  fireEvent.click(button("Save bot"));
  await waitFor(() => expect(api.bots.save).toHaveBeenCalled());
  expect(api.bots.save.mock.calls[0][0]).toEqual({
    name: "Calendar",
    instructions: "",
    mcpServers: ["Cal"],
    jobs: [draft.job],
    workspaceId: "1",
  });
  expect(await screen.findByTestId("create-done")).toBeInTheDocument();
  expect(onMade).toHaveBeenCalled();
});

it("asks where it goes when that isn't known, and keeps the bot", async () => {
  const { api } = setup({ target: null });
  await describeIt();
  await screen.findByText("Finds a free hour");
  await waitFor(() => expect(button("Save bot")).toBeEnabled());
  fireEvent.click(button("Save bot"));
  fireEvent.click(button("Choose Factory"));
  await waitFor(() => expect(api.bots.save).toHaveBeenCalled());
  expect(api.bots.save.mock.calls[0][0]).toMatchObject({
    name: "Calendar",
    workspaceId: "1",
  });
});

it("work that needs AI isn't half made: the same words go to Uses AI", async () => {
  setup({ answer: { needsAi: "Someone has to read the ticket." } });
  await describeIt();
  fireEvent.click(
    await screen.findByRole("button", { name: "Make it with AI" }),
  );
  const p = mockLead[mockLead.length - 1];
  expect(p.request).toMatchObject({ way: "ai", draft: "Block an hour" });
});

it("a failed write keeps the words to send again", async () => {
  setup({ answer: { error: "The Dash Lead didn't run." } });
  await describeIt();
  expect(await screen.findByRole("alert")).toHaveTextContent("didn't run");
  expect(screen.getByLabelText("Describe the bot")).toHaveValue(
    "Block an hour",
  );
});

it("a test holds back a change until Do it for real", async () => {
  const { api } = setup({});
  await describeIt();
  await screen.findByText("Finds a free hour");
  await waitFor(() => expect(button("Test it")).toBeEnabled());
  fireEvent.click(button("Test it"));
  // The ticket's title is asked for first.
  expect(api.stepBuilder.test).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("The ticket's title"), {
    target: { value: "Fix it" },
  });
  fireEvent.click(button("Test it"));
  const real = await screen.findByRole("button", { name: /Do it for real/ });
  expect(api.stepBuilder.test.mock.calls[0][0]).toMatchObject({
    real: null,
    values: { "item.title": "Fix it", "with.cal": "Work" },
  });
  expect(screen.getByText("Fix it")).toBeInTheDocument();
  // A changed value: what was shown isn't what it'd send, so it waits.
  fireEvent.change(screen.getByLabelText("The ticket's title"), {
    target: { value: "Other" },
  });
  expect(real).toBeDisabled();
  fireEvent.change(screen.getByLabelText("The ticket's title"), {
    target: { value: "Fix it" },
  });
  fireEvent.click(real);
  expect(await screen.findByText("Done for real")).toBeInTheDocument();
  expect(api.stepBuilder.test.mock.calls[1][0]).toMatchObject({ real: "add" });
});

it("steps picked by hand: a connection, a step, its blanks", async () => {
  const { api } = setup({});
  fireEvent.click(
    screen.getByTestId("selectable-card-Pick the steps yourself"),
  );
  expect(button("Save bot")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cal" } });
  fireEvent.change(screen.getByLabelText("Its first job"), {
    target: { value: "Add an event" },
  });
  await waitFor(() =>
    expect(screen.getByRole("option", { name: "Cal" })).toBeInTheDocument(),
  );
  expect(screen.queryByRole("option", { name: "Claude thing" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Works with"), {
    target: { value: "Cal" },
  });
  fireEvent.click(button("Add a step"));
  fireEvent.click(
    await screen.findByRole("button", { name: "Add Create an event" }),
  );
  expect(screen.getByText("Step 1: fill in Title.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Hello" },
  });
  fireEvent.click(button("Save bot"));
  await waitFor(() => expect(api.bots.save).toHaveBeenCalled());
  expect(api.bots.save.mock.calls[0][0]).toMatchObject({
    mcpServers: ["Cal"],
    jobs: [
      {
        id: "add-an-event",
        steps: [{ name: "add", tool: "Cal › add", args: { title: "Hello" } }],
      },
    ],
  });
});
