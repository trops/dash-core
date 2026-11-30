/**
 * reviewVerdict.test.js — the verdict line a reviewer can end its answer
 * with (DASH-206): VERDICT: PASS | FAIL | ASK — reason.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseVerdict,
  statusOfVerdict,
  VERDICT_HELP,
} = require("./reviewVerdict");

describe("parseVerdict", () => {
  it("reads pass, fail and ask with their reason", () => {
    assert.deepEqual(parseVerdict("ok\nVERDICT: PASS — reuses the helper"), {
      verdict: "pass",
      reason: "reuses the helper",
    });
    assert.deepEqual(parseVerdict("VERDICT: FAIL: hard-codes a colour"), {
      verdict: "fail",
      reason: "hard-codes a colour",
    });
    assert.deepEqual(parseVerdict("Verdict: ask - which repo?"), {
      verdict: "ask",
      reason: "which repo?",
    });
  });
  it("reads the Checker's PASSED / FAILED, and Markdown around it", () => {
    assert.equal(parseVerdict("VERDICT: PASSED").verdict, "pass");
    assert.equal(parseVerdict("**VERDICT:** FAILED").verdict, "fail");
  });
  it("with no reason on the line, the answer before it is the reason", () => {
    const r = parseVerdict(
      "1. Use useStatusTokens\n2. Keep the failed state\nVERDICT: FAIL",
    );
    assert.equal(r.verdict, "fail");
    assert.equal(r.reason, "1. Use useStatusTokens\n2. Keep the failed state");
  });
  it("the last verdict line wins; none is null", () => {
    assert.equal(
      parseVerdict("VERDICT: FAIL — x\nfixed\nVERDICT: PASS — y").verdict,
      "pass",
    );
    assert.equal(parseVerdict("no verdict here"), null);
    assert.equal(parseVerdict(""), null);
    assert.equal(parseVerdict("VERDICT: MAYBE"), null);
  });
  it("maps verdicts to done statuses", () => {
    assert.equal(statusOfVerdict("pass"), "passed");
    assert.equal(statusOfVerdict("fail"), "failed");
    assert.equal(statusOfVerdict("ask"), "ask");
    assert.equal(statusOfVerdict("x"), null);
    assert.match(VERDICT_HELP, /VERDICT: FAIL/);
  });
});
