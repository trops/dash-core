/** What it does (TEAM-018 AC35): a helper's connection and jobs. */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BotDetail } from "../../Settings/details/BotDetail";

const helper = {
  id: "vc",
  name: "Version control",
  workspaceId: "1",
  instructions: "",
  mcpServers: ["GitHub"],
  jobs: [
    {
      id: "open",
      name: "Open the pull request",
      says: "Opens the pull request",
      steps: [
        { name: "push", run: "git push", note: "Pushes the branch" },
        { name: "open", tool: "GitHub › create", args: {} },
      ],
    },
  ],
};

beforeEach(() => {
  window.mainApi = {
    stepBuilder: {
      actions: jest.fn(async () => ({
        actions: [
          {
            name: "create",
            title: "Create a pull request",
            what: "Opens one",
            looks: false,
            inputs: {
              type: "object",
              required: ["title"],
              properties: {
                title: { type: "string" },
                body: { type: "string" },
              },
            },
          },
          { name: "list", title: "List pull requests", what: "", looks: true },
        ],
      })),
      test: jest.fn(async () => ({
        steps: [
          { name: "push", status: "held", sends: { command: "git push" } },
          { name: "open", status: "waits" },
        ],
      })),
    },
    bots: {
      get: jest.fn(async () => helper),
      listToolSources: jest.fn(async () => [
        { name: "GitHub", tools: ["create"] },
        { name: "GitLab", tools: ["create"] },
      ]),
    },
  };
});

async function setup() {
  const onSave = jest.fn(async () => {});
  const formRef = { current: null };
  let status;
  render(
    <BotDetail
      bot={helper}
      bots={[helper]}
      page="does"
      onSave={onSave}
      formRef={formRef}
      onStatus={(s) => (status = s)}
    />,
  );
  await waitFor(() =>
    expect(window.mainApi.bots.listToolSources).toHaveBeenCalled(),
  );
  return { onSave, formRef, status: () => status };
}

it("lists its jobs, each step in words", async () => {
  await setup();
  expect(screen.getByText("Open the pull request")).toBeInTheDocument();
  expect(screen.getByText("Not used yet")).toBeInTheDocument();
  expect(screen.getByText("Pushes the branch")).toBeInTheDocument();
  expect(
    screen.getByText("The only bot on this team that has it"),
  ).toBeInTheDocument();
});

it("Edit changes a job; Save keeps it", async () => {
  const { onSave, formRef, status } = await setup();
  fireEvent.click(
    screen.getByRole("button", { name: "Edit Open the pull request" }),
  );
  fireEvent.change(screen.getByLabelText("Job"), {
    target: { value: "Open it" },
  });
  await waitFor(() => expect(status().canSave).toBe(true));
  await formRef.current.save();
  expect(onSave.mock.calls[0][0].jobs[0].name).toBe("Open it");
});

it("steps that can't be read aren't saved, and say why", async () => {
  const { onSave, formRef, status } = await setup();
  fireEvent.click(
    screen.getByRole("button", { name: "Edit Open the pull request" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit as code" }));
  fireEvent.change(screen.getByLabelText("Its steps"), {
    target: { value: "[ {" },
  });
  await waitFor(() => expect(status().canSave).toBe(true));
  await formRef.current.save();
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText(/its steps:/)).toBeInTheDocument();
});

it("+ Add a job opens a new one to fill in", async () => {
  await setup();
  fireEvent.click(screen.getByRole("button", { name: "Add a job" }));
  expect(screen.getByLabelText("Job")).toHaveValue("");
});

const edit = async () => {
  const r = await setup();
  fireEvent.click(
    screen.getByRole("button", { name: "Edit Open the pull request" }),
  );
  await waitFor(() =>
    expect(window.mainApi.stepBuilder.actions).toHaveBeenCalledWith("GitHub"),
  );
  return r;
};
const saved = async ({ onSave, formRef, status }) => {
  await waitFor(() => expect(status().canSave).toBe(true));
  await formRef.current.save();
  return onSave.mock.calls[0][0].jobs[0].steps;
};

it("a blank is filled from the job, without code", async () => {
  const r = await edit();
  fireEvent.click(screen.getByRole("button", { name: /^Step 2:/ }));
  fireEvent.change(await screen.findByLabelText("Title comes from"), {
    target: { value: "job" },
  });
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "{item.title}" },
  });
  expect((await saved(r))[1].args).toEqual({ title: "{item.title}" });
});

it("+ Add a step adds what the connection can do", async () => {
  const r = await edit();
  fireEvent.click(screen.getByRole("button", { name: "Add a step" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Add List pull requests" }),
  );
  expect((await saved(r))[2]).toEqual({
    name: "list",
    note: "List pull requests",
    tool: "GitHub › list",
    args: {},
  });
});

it("a job is moved, set to carry on, and a step removed", async () => {
  const r = await edit();
  fireEvent.click(screen.getByRole("button", { name: /^Step 1:/ }));
  fireEvent.change(screen.getByLabelText("If it fails"), {
    target: { value: "continue" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Move down" }));
  fireEvent.click(screen.getByRole("button", { name: /^Step 1:/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remove step" }));
  expect(await saved(r)).toEqual([
    {
      name: "push",
      run: "git push",
      note: "Pushes the branch",
      ifFails: "continue",
    },
  ]);
});
