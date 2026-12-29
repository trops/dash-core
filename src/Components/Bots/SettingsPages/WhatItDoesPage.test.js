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
  fireEvent.change(screen.getByLabelText("Name"), {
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
  expect(screen.getByLabelText("Name")).toHaveValue("");
});
