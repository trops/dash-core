/**
 * refusals.test.js — what a bot is told when Dash refuses it (DASH-115).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { makeRefusal, botMessage } = require("./refusals");

describe("botMessage (DASH-115)", () => {
  it("Dash's reason and a way on: never stop and wait for the user", () => {
    const r = makeRefusal({
      reason: "not-its-tool",
      tool: "listJiraIssueComments",
      server: "Atlassian",
      botName: "Triage",
    });
    const m = botMessage(r, "not-its-tool");
    assert.equal(
      m,
      "Refused by Dash: you can't use `listJiraIssueComments`: it isn't one of the bot's tools on Atlassian. Carry on without it, or say in your answer what you couldn't do.",
    );
    assert.doesNotMatch(m, /wait for the user|STOP/);
    // The user's line keeps the fix.
    assert.match(r.message, /^Triage can't use .*Add the tool/);
  });

  it("a multi-line command names its new line, not 'not allowed'", () => {
    const r = makeRefusal({
      reason: "opaque",
      command: "git status\ngit log",
      detail: "a new line (more than one line)",
      strict: true,
    });
    assert.match(r.why, /a new line/);
    assert.doesNotMatch(r.why, /allowed commands/);
    assert.equal(r.section, "instructions");
    const m = botMessage(r, "opaque");
    assert.match(m, /a new line/);
    assert.match(m, /Nothing ran\. Run it as plain one-line commands/);
    assert.match(m, /or carry on without it/);
  });
});
