"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { shownCommand } = require("./shownCommand");

const team = (repo) => ({
  declared: [
    { name: "workRoot", type: "folder", label: "Work folder" },
    { name: "repo", type: "table", label: "Repos", columns: [] },
  ],
  values: { workRoot: "~/work", repo },
});
const app = { key: "app", lintCmd: "npm run lint" };

describe("shownCommand", () => {
  it("fills in the team's values, and leaves what only a job knows", () => {
    assert.equal(
      shownCommand(
        "git -C {workRoot}/_repos/{repo.key} worktree add {item.id}",
        team([app]),
        { home: "/Users/me" },
      ),
      "git -C /Users/me/work/_repos/app worktree add {item.id}",
    );
    assert.equal(shownCommand("{repo.lintCmd}", team([app])), "npm run lint");
  });
  it("shows each project's when they differ, once when they don't", () => {
    const two = [app, { key: "web", lintCmd: "yarn lint" }];
    assert.equal(
      shownCommand("{repo.lintCmd}", team(two)),
      "npm run lint or yarn lint",
    );
    two[1].lintCmd = app.lintCmd;
    assert.equal(shownCommand("{repo.lintCmd}", team(two)), "npm run lint");
  });
  it("no rows, or no value: as it is", () => {
    assert.equal(shownCommand("{repo.lintCmd}", team([])), "{repo.lintCmd}");
    assert.equal(shownCommand("npm test", null), "npm test");
  });
});
