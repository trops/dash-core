import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { ChecksPage } from "./ChecksPage";

jest.mock("../Settings/settingsLeaveGuard", () => ({
  useSettingsDirty: () => {},
}));

const mine = {
  id: "chk_1",
  name: "Lint passes",
  what: "The repo's lint finds no problems.",
  kind: "command",
  check: { kind: "command", command: "npm run lint" },
  inputs: [],
  source: "yours",
  runs: ["npm run lint"],
  cost: "No AI cost · runs a command",
  used: [
    {
      botId: "coder",
      botName: "Coder",
      index: 0,
      workspaceId: 7,
      workflow: "Fix DASH bugs",
    },
  ],
};
const pkgCheck = {
  id: "pkg:@trops/dash-check/git.changesMatchPlan",
  name: "Only the planned files changed",
  what: "The change touches only the files the plan named.",
  kind: "package",
  helper: "git.changesMatchPlan",
  source: "package",
  inputs: [],
  runs: ["git.changesMatchPlan()"],
  cost: "Free · instant",
  pkg: { id: "@trops/dash-check", version: "0.9.3", where: "Ships with Dash" },
  used: [],
};
const builtin = {
  id: "builtin:pr-ci",
  name: "The PR's CI passed",
  what: "CI passed.",
  kind: "builtin",
  builtin: "pr-ci",
  source: "builtin",
  inputs: [{ key: "wait", label: "How long to wait", default: "20" }],
  runs: ["pr-ci"],
  cost: "Free · waits for CI",
  used: [],
};

let lib;
let api;
let opened;
beforeEach(() => {
  lib = [mine, pkgCheck, builtin];
  opened = [];
  api = {
    list: jest.fn(async () => lib),
    save: jest.fn(async (c) => ({ check: c })),
    remove: jest.fn(async () => ({ removed: true, steps: [] })),
    uninstallPackage: jest.fn(async () => ({ ok: true })),
    onChanged: () => () => {},
  };
  window.mainApi = {
    checkLibrary: api,
    bots: {
      list: async () => [
        {
          id: "coder",
          name: "Coder",
          workspaceId: 7,
          checks: { steps: [{ id: "s1", kind: "check", name: "Lint" }] },
        },
      ],
    },
  };
  window.addEventListener("dash:open-create", (e) => opened.push(e.detail));
});
afterEach(() => {
  delete window.mainApi;
});

const draw = async (props = {}) => {
  await act(async () => {
    render(
      <ChecksPage workspaces={[{ id: 7, name: "Code Factory" }]} {...props} />,
    );
  });
};

describe("ChecksPage — Settings › Workflow checks (DASH-350)", () => {
  it("lists the three groups with counts, and opens the first of yours", async () => {
    await draw();
    expect(
      screen.getAllByTestId("check-group").map((g) => g.textContent),
    ).toEqual(["Your checks", "From packages", "Built in"]);
    const detail = screen.getByTestId("check-detail");
    expect(within(detail).getByText("Lint passes")).toBeInTheDocument();
    expect(within(detail).getByText("Your check")).toBeInTheDocument();
    expect(screen.getByTestId("check-runs")).toHaveTextContent("npm run lint");
    expect(screen.getByTestId("check-inputs-section")).toHaveTextContent(
      "It takes no inputs.",
    );
    await waitFor(() =>
      expect(screen.getByTestId("check-used-row")).toHaveTextContent(
        "Code Factory · Fix DASH bugs",
      ),
    );
    expect(screen.getByText("In 1")).toBeInTheDocument();
  });

  it("+ New check opens Create at Making a check; there's no form here", async () => {
    await draw();
    fireEvent.click(screen.getAllByText("New check")[0]);
    expect(opened[0].making).toMatchObject({ kind: "check", from: "settings" });
  });

  it("a package's check: Edit and the trash off, saying why; its package", async () => {
    await draw();
    fireEvent.click(screen.getByText("Only the planned files changed"));
    const detail = screen.getByTestId("check-detail");
    expect(within(detail).getByText("Edit").closest("button")).toBeDisabled();
    expect(
      within(detail).getByRole("button", { name: "Delete check" }),
    ).toBeDisabled();
    expect(screen.getByTestId("check-package")).toHaveTextContent(
      "@trops/dash-check",
    );
    expect(
      within(screen.getByTestId("check-package"))
        .getByText("Uninstall package…")
        .closest("button"),
    ).toBeDisabled();
  });

  it("delete asks first, naming the steps that lose it", async () => {
    await draw();
    await waitFor(() => screen.getByTestId("check-used-row"));
    fireEvent.click(screen.getByRole("button", { name: "Delete check" }));
    expect(
      screen.getByText(/Those steps will have no check until you pick another/),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText("Delete"));
    });
    expect(api.remove).toHaveBeenCalledWith("chk_1");
  });

  it("Edit it yourself edits in place; Save saves it", async () => {
    await draw();
    fireEvent.click(screen.getByText("Edit ▾"));
    fireEvent.click(screen.getByText("Edit it yourself"));
    fireEvent.change(screen.getByLabelText("Command"), {
      target: { value: "npm run lint -- --max-warnings 0" },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Save"));
    });
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "chk_1",
        check: expect.objectContaining({
          command: "npm run lint -- --max-warnings 0",
        }),
      }),
    );
  });

  it("Change with AI… opens Create on Describe it, for changing it", async () => {
    await draw();
    fireEvent.click(screen.getByText("Edit ▾"));
    fireEvent.click(screen.getByText("Change with AI…"));
    expect(opened[0].making).toMatchObject({
      kind: "check",
      way: "describe",
      change: { id: "chk_1", name: "Lint passes" },
    });
  });

  it("with none of yours: the empty state, packages and built-ins still listed", async () => {
    lib = [pkgCheck, builtin];
    await draw();
    expect(screen.getByTestId("checks-empty")).toHaveTextContent(
      "No checks of yours yet",
    );
    expect(
      screen.getByText("None yet. + New check makes one from your words."),
    ).toBeInTheDocument();
    expect(screen.getByText("The PR's CI passed")).toBeInTheDocument();
  });
});
