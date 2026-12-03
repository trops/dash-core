/**
 * offCommands (DASH-125): the commands that came with a package and are
 * off, as Check setup lists them, and turning them all on at once.
 */
import {
  offCommandOf,
  offCommands,
  offCommandsLine,
  turnOnAll,
  turnOnSteps,
} from "./offCommands";

const coder = {
  id: "b-c",
  name: "Coder",
  checks: {
    steps: [
      {
        id: "c1",
        kind: "check",
        name: "Installs",
        held: true,
        check: { kind: "command", command: "npm ci" },
      },
      {
        id: "c2",
        kind: "check",
        name: "Tests pass",
        held: true,
        check: { kind: "command", command: "npm test" },
      },
      { id: "c3", kind: "you", name: "You approve" },
      {
        id: "c4",
        kind: "check",
        name: "Lint",
        check: { kind: "command", command: "npm run lint" },
      },
    ],
    onFail: "back",
  },
};
const prBot = {
  id: "b-pr",
  name: "PR Bot",
  checks: {
    steps: [
      {
        id: "p1",
        kind: "check",
        name: "CI",
        held: true,
        check: { kind: "command", command: "gh pr checks" },
      },
    ],
  },
};

describe("offCommands", () => {
  it("lists each bot's checks that are off, with what they'd run", () => {
    expect(offCommands([coder, prBot, { id: "x", name: "Planner" }])).toEqual([
      {
        botId: "b-c",
        bot: "Coder",
        stepId: "c1",
        step: "Installs",
        command: "npm ci",
      },
      {
        botId: "b-c",
        bot: "Coder",
        stepId: "c2",
        step: "Tests pass",
        command: "npm test",
      },
      {
        botId: "b-pr",
        bot: "PR Bot",
        stepId: "p1",
        step: "CI",
        command: "gh pr checks",
      },
    ]);
    expect(offCommands(null)).toEqual([]);
  });

  it("a repo check, a package, a fallback", () => {
    expect(offCommandOf({ check: { kind: "repo", name: "validate" } })).toBe(
      ".dash/checks/validate",
    );
    expect(offCommandOf({ check: { kind: "package", package: "@a/b" } })).toBe(
      "@a/b",
    );
    expect(
      offCommandOf({
        check: { kind: "repo", fallback: { command: "make test" } },
      }),
    ).toBe("make test");
  });

  it("says them in one line, each bot's name after its commands", () => {
    expect(offCommandsLine(offCommands([coder, prBot]))).toBe(
      "3 commands that came with the package are off: npm ci, npm test (Coder), gh pr checks (PR Bot). Until they're on, those checks wait for your approval.",
    );
    expect(offCommandsLine(offCommands([prBot]))).toBe(
      "1 command that came with the package is off: gh pr checks (PR Bot). Until it's on, that check waits for your approval.",
    );
    expect(offCommandsLine([])).toBe("");
  });

  it("turns them all on, and leaves the rest as it was", () => {
    const on = turnOnAll(coder.checks);
    expect(on.steps.some((s) => s.held)).toBe(false);
    expect(on.steps[1]).toEqual({
      id: "c2",
      kind: "check",
      name: "Tests pass",
      check: { kind: "command", command: "npm test" },
    });
    expect(on.steps[2]).toBe(coder.checks.steps[2]);
    expect(on.onFail).toBe("back");
    expect(turnOnAll(null)).toBe(null);
  });
});

// DASH-239: setup, teardown and always commands from a team file are held
// too; Check setup lists them and turns them on with the checks.
describe("held step commands", () => {
  const bot = {
    id: "cod",
    name: "Coder",
    teardown: [
      { name: "push", run: "git push -u origin x", held: true },
      { name: "pr", tool: "GitHub › create_pull_request" },
    ],
    setup: [{ name: "tree", run: "git worktree add y", held: true }],
    checks: {
      steps: [
        {
          id: "c1",
          kind: "check",
          name: "Tests",
          held: true,
          check: { command: "npm test" },
        },
      ],
    },
  };

  it("lists them with the bot's held checks", () => {
    const off = offCommands([bot]);
    expect(off.map((o) => [o.step, o.command])).toEqual([
      ["Setup › tree", "git worktree add y"],
      ["Teardown › push", "git push -u origin x"],
      ["Tests", "npm test"],
    ]);
  });

  it("says a step that's off stops its job, and a check waits", () => {
    expect(offCommandsLine(offCommands([bot]))).toMatch(
      /Until they're on, that check waits for your approval, and those steps stop its job\.$/,
    );
  });

  it("turns them on, leaving the rest as they were", () => {
    const on = turnOnSteps(bot);
    expect(on.teardown[0]).toEqual({
      name: "push",
      run: "git push -u origin x",
    });
    expect(on.teardown[1]).toBe(bot.teardown[1]);
    expect(on.setup[0].held).toBeUndefined();
    expect(on.always).toBeUndefined();
    expect(
      offCommands([{ ...bot, ...on, checks: turnOnAll(bot.checks) }]),
    ).toEqual([]);
  });
});
