import {
  cameText,
  copyOf,
  deleteMessage,
  filterChecks,
  forText,
  groupChecks,
  kickerOf,
  kindNote,
  lockedWhy,
  rowMeta,
  uninstallMessage,
  usedRows,
  usedText,
} from "./checkLibraryView";

const mine = {
  id: "chk_1",
  name: "Ticket has a size and a label",
  what: "The ticket has a size.",
  kind: "rules",
  source: "yours",
  cost: "Free · instant rule",
  used: [],
};
const pkg = {
  id: "pkg:@trops/dash-check/git.changesMatchPlan",
  name: "Only the planned files changed",
  kind: "package",
  source: "package",
  pkg: { id: "@trops/dash-check", where: "Ships with Dash" },
  used: [],
};
const builtin = {
  id: "builtin:pr-ci",
  name: "The PR's CI passed",
  kind: "builtin",
  source: "builtin",
  used: [],
};

describe("checkLibraryView (DASH-350)", () => {
  it("three groups, always, each with its items", () => {
    const g = groupChecks([pkg, mine, builtin]);
    expect(g.map((x) => [x.label, x.items.length])).toEqual([
      ["Your checks", 1],
      ["From packages", 1],
      ["Built in", 1],
    ]);
    expect(groupChecks([]).map((x) => x.items.length)).toEqual([0, 0, 0]);
  });

  it("search finds the name or what it checks", () => {
    expect(filterChecks([mine, pkg], "planned")).toEqual([pkg]);
    expect(filterChecks([mine, pkg], "has a size")).toEqual([mine]);
    expect(filterChecks([mine, pkg], "")).toHaveLength(2);
  });

  it("a row's words: kind, package id or came with; In N / Not used", () => {
    expect(rowMeta(mine)).toBe("Rules");
    expect(rowMeta(pkg)).toBe("@trops/dash-check");
    expect(rowMeta({ ...mine, came: { workflow: "Release notes" } })).toBe(
      "came with Release notes",
    );
    expect(usedText(mine)).toBe("Not used");
    expect(usedText({ ...mine, used: [{}, {}] })).toBe("In 2");
  });

  it("the kicker and the kind's note", () => {
    expect(kickerOf(mine)).toBe("Your check");
    expect(kickerOf(pkg)).toBe("From a package · @trops/dash-check");
    expect(kickerOf(builtin)).toBe("Built in · ships with Dash");
    expect(kindNote(mine)).toBe("Free · instant rule · runs without AI");
    expect(kindNote({ kind: "bot", cost: "AI · ~$0.05 a run" })).toBe(
      "AI · ~$0.05 a run · AI judges every time it runs",
    );
  });

  it("Used in: the dashboard, its workflow and the step's place", () => {
    const ws = { id: 7, name: "Code Factory" };
    const rows = usedRows(
      {
        used: [
          {
            botId: "triage",
            botName: "Triage",
            index: 0,
            workspaceId: 7,
            workflow: "Fix DASH bugs",
          },
        ],
      },
      [ws],
    );
    expect(rows[0]).toMatchObject({
      title: "Code Factory · Fix DASH bugs",
      note: "checks Triage",
      workspace: ws,
    });
  });

  it("delete and uninstall name the steps that lose it", () => {
    expect(deleteMessage(mine, [])).toBe(
      "No workflow uses it. It leaves your checks.",
    );
    expect(
      deleteMessage(mine, [
        { title: "Code Factory · Fix DASH bugs", note: "checks Triage" },
      ]),
    ).toBe(
      "It's on 1 workflow step: Code Factory · Fix DASH bugs, checks Triage. Those steps will have no check until you pick another.",
    );
    expect(uninstallMessage("@r/x", [pkg, pkg], [])).toBe(
      "Its 2 checks leave your library. No workflow uses them.",
    );
  });

  it("came with: what changing it does", () => {
    expect(cameText({ ...mine, came: { workflow: "Release notes" } })).toMatch(
      /It's yours now: change it here, and Release notes uses/,
    );
    expect(
      cameText({
        ...pkg,
        pkg: { id: "@registry/release-checks" },
        came: { workflow: "Release notes" },
      }),
    ).toMatch(/Its package, @registry\/release-checks, was installed with it/);
    expect(cameText(mine)).toBeNull();
  });

  it("why a package's or a built-in's Edit and trash are off", () => {
    expect(lockedWhy(pkg).edit).toMatch(/comes from a package/);
    expect(lockedWhy(builtin).trash).toMatch(/Ships with Dash/);
  });

  it("a copy is its own check", () => {
    const c = copyOf({ ...mine, check: { kind: "rules", rules: [] } });
    expect(c.id).toBeUndefined();
    expect(c.name).toBe("Ticket has a size and a label (copy)");
  });

  it("For: the step, or the check being changed", () => {
    expect(
      forText({ step: { label: "Code Factory — Fix, Coder's checks" } }),
    ).toBe("Code Factory — Fix, Coder's checks");
    expect(forText({ change: { name: "Lint passes" } })).toBe(
      'changing "Lint passes"',
    );
    expect(forText({})).toBeNull();
  });
});

describe("whatOf", () => {
  const { whatOf } = require("./checkLibraryView");
  it("keeps a check's own words", () => {
    expect(whatOf({ what: "Lint is clean.", kind: "command" })).toBe(
      "Lint is clean.",
    );
  });
  it("says what a command check with no words runs", () => {
    expect(
      whatOf({
        what: "",
        kind: "command",
        check: { kind: "command", command: "npm run lint" },
      }),
    ).toBe(
      "Runs npm run lint on the work. It passes when the command finishes without an error.",
    );
  });
  it("says what a bot's verdict judges", () => {
    expect(
      whatOf({ kind: "bot", check: { judge: "Is the reply polite?" } }),
    ).toBe("A bot judges: Is the reply polite?");
  });
  it("is empty when there's nothing to say", () => {
    expect(whatOf({ kind: "script", check: {} })).toBe("");
    expect(whatOf(null)).toBe("");
  });
});

describe("duplicateOf", () => {
  const { duplicateOf, remixLine } = require("./checkLibraryView");
  it("copies a check of yours", () => {
    const d = duplicateOf({
      id: "chk_1",
      source: "yours",
      name: "Lint passes",
      kind: "command",
      check: { kind: "command", command: "npm run lint" },
      inputs: [],
    });
    expect(d.id).toBeUndefined();
    expect(d.name).toBe("Lint passes (copy)");
    expect(d.check.command).toBe("npm run lint");
    expect(d.remixedFrom).toBeUndefined();
  });
  it("makes a package helper check yours, same inputs, a remix", () => {
    const d = duplicateOf({
      id: "pkg:@trops/dash-check/validate-clean",
      source: "package",
      name: "Validate doesn't rewrite files",
      kind: "package",
      helper: "validate-clean",
      inputs: [{ key: "command", label: "Command", default: "npm test" }],
      pkg: { id: "@trops/dash-check", version: "1.2.0" },
    });
    expect(d.kind).toBe("helper");
    expect(d.check).toEqual({
      kind: "helper",
      use: "validate-clean",
      with: { command: "{command}" },
    });
    expect(d.inputs[0].default).toBe("npm test");
    expect(d.remixedFrom).toEqual({
      kind: "check",
      check: "pkg:@trops/dash-check/validate-clean",
      name: "Validate doesn't rewrite files",
      package: "@trops/dash-check",
      version: "1.2.0",
    });
    expect(remixLine(d)).toBe(
      'Remix of "Validate doesn\'t rewrite files" from @trops/dash-check',
    );
    // From the registry: who published it too.
    const theirs = duplicateOf({
      id: "pkg:@ann/checks",
      source: "package",
      name: "Changelog",
      pkg: { id: "@ann/checks", version: "2.0.0", by: "Ann" },
    });
    expect(theirs.remixedFrom.by).toBe("Ann");
    expect(remixLine(theirs)).toBe(
      'Remix of "Changelog" from @ann/checks by Ann',
    );
  });
  it("makes a built-in check yours with its defaults written in", () => {
    const d = duplicateOf({
      id: "builtin:pr-ci",
      source: "builtin",
      builtin: "pr-ci",
      kind: "builtin",
      name: "The PR's CI passes",
      inputs: [{ key: "wait", default: "30" }],
    });
    expect(d.kind).toBe("pr-ci");
    expect(d.check).toEqual({
      kind: "pr-ci",
      prKey: "prUrl",
      timeoutSec: 1800,
    });
    expect(d.inputs).toEqual([]);
  });
});

describe("Dash's own starter checks are built in (CHK-007 AC14)", () => {
  const view = require("./checkLibraryView");
  const starter = {
    id: "pkg:node-tests-pass",
    name: "Node tests pass",
    kind: "package",
    source: "package",
    uses: { by: "script" },
    pkg: { id: "node-tests-pass", where: "Ships with Dash" },
  };
  it("lists and names them so; a real package stays under From packages", () => {
    const [, packages, builtIn] = view.groupChecks([starter, pkg]);
    expect(packages.items).toEqual([pkg]);
    expect(builtIn.items).toEqual([starter]);
    expect(view.kickerOf(starter)).toBe("Built in · ships with Dash");
    expect(view.rowMeta(starter)).toBe("Script");
    expect(view.lockedWhy(starter).edit).toMatch(/^It ships with Dash/);
    expect(view.remixLine(view.duplicateOf(starter))).toBe(
      'Remix of "Node tests pass" from Dash',
    );
  });
});
