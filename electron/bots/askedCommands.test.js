/** A package asks to run commands; it never grants any (TEAM-018 AC11). */
"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildTeamManifest,
  validateTeamManifest,
  planTeamInstall,
} = require("./teamManifest");
const { askOf } = require("./askedCommands");
const { preflight } = require("./preflight");

const coder = {
  id: "c",
  name: "Coder",
  instructions: "Write the change.",
  strict: true,
  commands: {
    allowed: ["git commit", "npm test", "cat ~/notes"],
    blocked: ["git push"],
  },
};
const install = (bots) => {
  const { manifest, notIncluded } = buildTeamManifest({
    name: "Factory",
    bots,
    providers: [],
  });
  const read = validateTeamManifest(JSON.parse(JSON.stringify(manifest)));
  assert.deepEqual(read.errors || [], []);
  const plan = planTeamInstall(read.manifest, {
    workspaceId: "7",
    providers: [],
  });
  return { bot: plan.members[0].definition, notIncluded, manifest };
};

describe("a downloaded bot's commands", () => {
  it("come as a request, off; what it can never run is in force", () => {
    const { bot, notIncluded } = install([coder]);
    assert.deepEqual(bot.commands, { allowed: [], blocked: ["git push"] });
    assert.deepEqual(bot.commandsAsked, ["git commit", "npm test"]);
    // One naming a folder on this computer stays behind, and it's said.
    assert.ok(notIncluded.some((x) => x.includes("cat ~/notes")));
  });

  it("still travel from a copy nobody answered yet", () => {
    const { bot } = install([coder]);
    const again = install([{ ...bot, id: "x" }]).bot;
    assert.deepEqual(again.commandsAsked, ["git commit", "npm test"]);
    assert.deepEqual(again.commands.allowed, []);
  });

  it("a package can't grant any, nor carry a broken list", () => {
    const { manifest } = install([coder]);
    const m = JSON.parse(JSON.stringify(manifest));
    m.members[0].embedded.commands = { allowed: ["rm x"], asks: ["ls"] };
    const plan = planTeamInstall(validateTeamManifest(m).manifest, {
      workspaceId: "7",
      providers: [],
    });
    assert.deepEqual(plan.members[0].definition.commands.allowed, []);
    m.members[0].embedded.commands = { asks: ["ls\nrm x"] };
    assert.ok(
      validateTeamManifest(m).errors.some((e) =>
        /commands are malformed/.test(e),
      ),
    );
  });

  it("only a strict bot that can run commands needs an answer", () => {
    const bot = { ...install([coder]).bot, id: "c" };
    assert.equal(askOf(bot).answered, false);
    assert.equal(askOf({ ...bot, strict: false }), null);
    assert.equal(askOf({ ...bot, builtinTools: "read-only" }), null);
    // Allowing some, in its settings, answers it.
    const some = { ...bot, commands: { allowed: ["npm test"], blocked: [] } };
    assert.equal(askOf(some).answered, true);
  });

  it("Setup shows it, and a job doesn't start until you answer", async () => {
    const bot = { ...install([coder]).bot, id: "c", workspaceId: "7" };
    const row = (r) =>
      r.needs.bots[0].items.find((i) => i.kind === "commands-asked");
    const no = await preflight({ bots: [bot], team: null });
    assert.equal(no.ok, false);
    assert.equal(row(no).ok, false);
    assert.equal(row(no).text, "Asks to run 2: git commit and 1 more");
    assert.deepEqual(row(no).blocked, ["git push"]);
    // One row for it, not a second one for the problem.
    assert.equal(no.needs.bots[0].items.filter((i) => !i.ok).length, 1);
    const yes = await preflight({
      bots: [
        { ...bot, commands: { ...bot.commands, allowed: bot.commandsAsked } },
      ],
      team: null,
    });
    assert.equal(yes.ok, true);
    assert.equal(row(yes).text, "Allowed 2: git commit and 1 more");
  });
});
