/**
 * answerJson.test.js — reading the JSON a bot's answer ends with, when the
 * JSON's own strings hold a ``` (DASH-225: a Planner's plan quoting a
 * ```json block lost its whole handoff).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { lastJsonBlock, lastJsonObject } = require("./answerJson");

const fence = "```";

describe("lastJsonBlock", () => {
  it("reads the whole answer when it's JSON", () => {
    const r = lastJsonBlock('{"status":"ok"}');
    assert.deepEqual(r, {
      found: true,
      value: { status: "ok" },
      fenced: false,
    });
  });

  it("reads the last json block, skipping other languages", () => {
    const text = [
      "Plan:",
      `${fence}json`,
      '{"status":"old"}',
      fence,
      `${fence}bash`,
      "npm test",
      fence,
      `${fence}json`,
      '{"status":"ok"}',
      fence,
    ].join("\n");
    assert.equal(lastJsonBlock(text).value.status, "ok");
  });

  it("reads a handoff whose strings hold a code fence", () => {
    const handoff = {
      status: "ok",
      files: ["scripts/planFiles.test.js"],
      tests: [
        {
          acceptance: "the check reads the answer",
          test: `the --input is { answer: '${fence}json\\n{\\"files\\":[]}\\n${fence}' } and it exits 0`,
        },
      ],
    };
    const text = `The plan in words.\n\n${fence}json\n${JSON.stringify(handoff, null, 2)}\n${fence}\n`;
    const r = lastJsonBlock(text);
    assert.equal(r.found, true);
    assert.deepEqual(r.value, handoff);
    assert.deepEqual(lastJsonObject(text), handoff);
  });

  it("reads it when the fence in a string is followed by a brace", () => {
    const handoff = { status: "ok", note: `${fence}json\n{"a":1}` };
    const text = `${fence}json\n${JSON.stringify(handoff)}\n${fence}`;
    assert.deepEqual(lastJsonBlock(text).value, handoff);
  });

  it("never reads an earlier handoff in place of a broken last one", () => {
    const text = `${fence}json\n{"status":"old"}\n${fence}\n${fence}json\n{oops}\n${fence}`;
    const r = lastJsonBlock(text);
    assert.equal(r.found, false);
    assert.equal(r.broken, true);
  });

  it("still reports a block that really is broken", () => {
    const text = `${fence}json\n{"status": "ok",, }\n${fence}`;
    const r = lastJsonBlock(text);
    assert.equal(r.found, false);
    assert.equal(r.broken, true);
    assert.ok(r.error);
  });

  it("finds nothing in an answer with no JSON", () => {
    assert.deepEqual(lastJsonBlock("All done."), { found: false });
    assert.equal(lastJsonObject("All done."), null);
  });
});
