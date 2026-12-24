/**
 * Create › Making a check (DASH-350, lead-workspace CRW-012; screen map
 * marks 93, 94, 98): its ways, each ending in Save check, which saves to
 * Your checks; the made screen; a step's door hears the check.
 */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AppContext } from "../../Context/App/AppContext";
import { CreateWindow } from "./CreateWindow";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: { componentMap: () => ({}) },
}));
jest.mock("../LeadWorkspace/LeadWorkspace", () => ({
  LeadWorkspace: (props) => (
    <button type="button" onClick={() => props.onPickKind("check")}>
      pick check
    </button>
  ),
}));
// The checks editor has its own suite; here what the way saves.
jest.mock("../Flows/CheckKindEditor", () => ({
  checkOfKind: (kind) => ({ kind, rules: [] }),
  CheckKindEditor: ({ check, onPatch }) => (
    <div data-testid="kind-editor" data-kind={check.kind}>
      <input
        aria-label="Command"
        value={check.command || ""}
        onChange={(e) => onPatch({ command: e.target.value })}
      />
    </div>
  ),
}));

const MINE = {
  id: "chk_1",
  name: "Lint passes",
  what: "Lint is clean.",
  kind: "command",
  check: { kind: "command", command: "npm run lint" },
  inputs: [],
  source: "yours",
  runs: ["npm run lint"],
  cost: "No AI cost",
  used: [],
};

let api;
function setup(request = {}) {
  api = {
    list: jest.fn(async () => [MINE]),
    save: jest.fn(async (c) => ({ check: { ...c, id: c.id || "chk_new" } })),
    draft: jest.fn(async () => ({
      draft: {
        name: "Plan lists files and their tests",
        what: "The plan lists files, each with a test.",
        kind: "script",
        check: {
          kind: "script",
          script: "function check(){return {pass:true}}",
        },
        inputs: [
          {
            key: "ignore",
            label: "Files that need no test",
            default: "docs/**",
          },
        ],
        runs: ["function check(){return {pass:true}}"],
        cost: "Free · instant",
        fails: "No test for src/a.js",
        says: "It's a script: it runs without AI.",
      },
    })),
    onChanged: () => () => {},
  };
  window.mainApi = {
    checkLibrary: api,
    bots: {
      list: jest.fn(async () => [
        { id: "planner", name: "Planner" },
        { id: "rev", name: "Reviewer" },
      ]),
    },
  };
  const onClose = jest.fn();
  render(
    <AppContext.Provider value={{ credentials: { appId: "app" } }}>
      <CreateWindow request={{ seq: 1, ...request }} onClose={onClose} />
    </AppContext.Provider>,
  );
  return { onClose };
}

const card = (label) => screen.getByTestId(`selectable-card-${label}`);

afterEach(() => {
  delete window.mainApi;
});

describe("Making a check", () => {
  test("the Check card opens its ways: Describe it, then five more", () => {
    setup();
    fireEvent.click(screen.getByText("pick check"));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Making a check",
    );
    expect(
      screen.getByText("How do you want to make the check?"),
    ).toBeInTheDocument();
    expect(screen.getByText("Or make it")).toBeInTheDocument();
    expect(screen.getByText("Describe it")).toBeInTheDocument();
    expect(screen.getByText("Easiest")).toBeInTheDocument();
    for (const w of [
      "Run a command",
      "A bot's verdict",
      "Write it yourself",
      "A check from the registry",
      "Copy one you have",
    ])
      expect(card(w)).toBeInTheDocument();
  });

  test("Run a command: Save check saves it to Your checks; the made screen says where", async () => {
    setup({ making: { kind: "check", from: "settings" } });
    fireEvent.click(card("Run a command"));
    expect(screen.getByText("Describe it instead")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText("Save check"));
    });
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Tests pass",
        kind: "command",
        check: expect.objectContaining({ command: "npm test" }),
      }),
    );
    expect(screen.getByText("Tests pass is saved")).toBeInTheDocument();
    expect(
      screen.getByText(
        "It's in Settings › Workflow checks. Pick it on any workflow's check step.",
      ),
    ).toBeInTheDocument();
  });

  test("Describe it: the Dash Lead writes it once; Here's what it will run; a reply rewrites it", async () => {
    setup({ making: { kind: "check", from: "settings" } });
    fireEvent.click(screen.getByText("Describe it"));
    expect(
      screen.getByText("What should the check make sure of?"),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText("The ticket is still open"));
    });
    expect(api.draft).toHaveBeenCalledWith("The ticket is still open", {
      changes: [],
      current: null,
    });
    expect(screen.getByTestId("check-will-run")).toHaveTextContent(
      "Files that need no test",
    );
    expect(screen.getByTestId("check-will-run")).toHaveTextContent(
      'It says why, e.g. "No test for src/a.js"',
    );
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Tell Dash Lead what to change"), {
        target: { value: "skip test files" },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Rewrite"));
    });
    expect(api.draft).toHaveBeenLastCalledWith("The ticket is still open", {
      changes: ["skip test files"],
      current: expect.objectContaining({ kind: "script" }),
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Save check"));
    });
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Plan lists files and their tests",
        kind: "script",
      }),
    );
  });

  test("A bot's verdict: never the bot whose work it checks", async () => {
    setup({
      making: {
        kind: "check",
        from: "step",
        step: {
          label: "Code Factory — Fix DASH bugs, Planner's checks",
          botId: "planner",
        },
      },
    });
    fireEvent.click(card("A bot's verdict"));
    expect(screen.getByTestId("check-for")).toHaveTextContent(
      "Code Factory — Fix DASH bugs, Planner's checks",
    );
    await act(async () => {});
    const options = Array.from(
      screen.getByLabelText("Which bot judges").querySelectorAll("option"),
    ).map((o) => o.textContent);
    expect(options).not.toContain("Planner");
  });

  test("Copy one you have: the copy is its own check; a step's door hears it", async () => {
    const heard = [];
    setup({
      making: {
        kind: "check",
        from: "step",
        step: {
          label: "x",
          workflow: "Fix DASH bugs",
          botId: "planner",
          botName: "Planner",
        },
      },
      onCheckMade: (c) => heard.push(c),
    });
    fireEvent.click(card("Copy one you have"));
    await act(async () => {});
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy Lint passes" }));
    });
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Lint passes (copy)" }),
    );
    expect(api.save.mock.calls[0][0].id).toBeUndefined();
    expect(heard[0].id).toBe("chk_new");
    expect(
      screen.getByText(
        "Its page is open in Fix DASH bugs: click Add check there to put it on Planner. It's in Settings › Workflow checks too, for any other workflow.",
      ),
    ).toBeInTheDocument();
  });

  test("Change with AI… opens on Describe it, for changing it, and saves over it", async () => {
    setup({
      making: {
        kind: "check",
        from: "settings",
        way: "describe",
        change: { id: "chk_1", name: "Lint passes" },
      },
    });
    expect(screen.getByTestId("check-for")).toHaveTextContent(
      'changing "Lint passes"',
    );
    await act(async () => {
      fireEvent.click(screen.getByText("The summary is under five lines"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Save check"));
    });
    expect(api.save.mock.calls[0][0].id).toBe("chk_1");
  });
});
