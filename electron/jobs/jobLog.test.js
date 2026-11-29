/**
 * jobLog.test.js — a job step's log (DASH-168): kept in order, sealed,
 * read again after a restart, handed on live, capped, and gone with its
 * job.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");
const {
  createJobLog,
  cleanInput,
  isSecretKey,
  isSecretValue,
  resultText,
  MAX_CHECK_OUTPUT,
  MAX_RESULT,
} = require("./jobLog");
const { createJobStore, LOGS } = require("./jobStore");

// Timers by hand: flush() writes.
const manual = () => ({ setTimer: () => 1, clearTimer: () => {} });
const box = {
  seal: (s) => `enc:${Buffer.from(s).toString("base64")}`,
  open: (s) =>
    s.startsWith("enc:") ? Buffer.from(s.slice(4), "base64").toString() : s,
};

describe("jobLog", () => {
  it("keeps a step's events in order and reads them after a restart", () => {
    const root = tempDir("joblog-");
    let t = 1000;
    const log = createJobLog({ root, box, now: () => t++, ...manual() });
    log.append("job_a", "step_1", {
      type: "start",
      who: "Coder",
      role: "work",
      told: "Fix DASH-1",
    });
    log.append("job_a", "step_1", {
      type: "tool",
      who: "Coder",
      id: "c1",
      name: "Read",
      input: { file_path: "CLAUDE.md" },
    });
    log.append("job_a", "step_1", {
      type: "result",
      who: "Coder",
      id: "c1",
      ok: true,
      output: "# Rules",
    });
    // Not written yet, but read.
    assert.equal(log.read("job_a", "step_1").events.length, 3);
    log.flush();
    const again = createJobLog({ root, box, ...manual() });
    const { events, cut } = again.read("job_a", "step_1");
    assert.equal(cut, false);
    assert.deepEqual(
      events.map((e) => [e.n, e.type]),
      [
        [1, "start"],
        [2, "tool"],
        [3, "result"],
      ],
    );
    assert.equal(events[0].told, "Fix DASH-1");
    assert.equal(events[0].at, 1000);
    // Sealed at rest: the file never holds the words in plain text.
    const raw = fs.readFileSync(
      path.join(root, "job_a", "step_1.jsonl"),
      "utf8",
    );
    assert.ok(!raw.includes("CLAUDE.md"));
    // Counting goes on from where it was.
    again.append("job_a", "step_1", {
      type: "end",
      who: "Coder",
      status: "completed",
    });
    again.flush();
    assert.equal(again.read("job_a", "step_1").events[3].n, 4);
  });

  it("hands each batch on as it's written", () => {
    const root = tempDir("joblog-");
    const batches = [];
    const log = createJobLog({
      root,
      onBatch: (jobId, stepId, events) =>
        batches.push({ jobId, stepId, events }),
      ...manual(),
    });
    log.append("job_a", "step_1", { type: "text", who: "Coder", text: "Look" });
    log.append("job_a", "step_1", { type: "text", who: "Coder", text: "ing" });
    log.append("job_a", "step_2", {
      type: "warning",
      who: "PR Bot",
      message: "x",
    });
    log.flush();
    assert.equal(batches.length, 2);
    // Pieces of the bot's words join up.
    assert.equal(batches[0].events.length, 1);
    assert.equal(batches[0].events[0].text, "Looking");
    assert.equal(batches[1].stepId, "step_2");
    // Nothing new: nothing handed on.
    log.flush();
    assert.equal(batches.length, 2);
  });

  it("flushes on its own timer", async () => {
    const root = tempDir("joblog-");
    const batches = [];
    const log = createJobLog({
      root,
      flushMs: 5,
      onBatch: (_j, _s, events) => batches.push(events),
    });
    log.append("job_a", "step_1", { type: "text", who: "C", text: "hi" });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(batches.length, 1);
  });

  it("keeps a check's output up to its cap, then says it was cut", () => {
    const root = tempDir("joblog-");
    const log = createJobLog({ root, ...manual() });
    const big = "x".repeat(MAX_CHECK_OUTPUT - 10);
    log.append("job_a", "s", { type: "check", checkId: "validate", round: 1 });
    log.append("job_a", "s", {
      type: "check-output",
      checkId: "validate",
      round: 1,
      text: big,
    });
    log.append("job_a", "s", {
      type: "check-output",
      checkId: "validate",
      round: 1,
      text: "y".repeat(100),
    });
    log.append("job_a", "s", {
      type: "check-output",
      checkId: "validate",
      round: 1,
      text: "dropped",
    });
    // Its next round has its own room.
    log.append("job_a", "s", {
      type: "check-output",
      checkId: "validate",
      round: 2,
      text: "round two",
    });
    log.append("job_a", "s", {
      type: "check-end",
      checkId: "validate",
      round: 1,
      pass: false,
      reason: "Failed (exit 1)",
      output: "z".repeat(10000),
    });
    log.flush();
    const { events } = log.read("job_a", "s");
    const out = events.filter(
      (e) => e.type === "check-output" && e.round === 1,
    );
    assert.equal(
      out.reduce((n, e) => n + e.text.length, 0),
      MAX_CHECK_OUTPUT,
    );
    assert.ok(
      events.some(
        (e) => e.type === "cut" && e.what === "check-output" && e.round === 1,
      ),
    );
    assert.ok(events.some((e) => e.type === "check-output" && e.round === 2));
    // The end keeps the last lines only (the whole output is above).
    const end = events.find((e) => e.type === "check-end");
    assert.ok(end.output.length <= 4001);
    assert.equal(end.reason, "Failed (exit 1)");
  });

  it("clips a tool's result and hides secrets in its input", () => {
    const root = tempDir("joblog-");
    const log = createJobLog({ root, ...manual() });
    log.append("job_a", "s", {
      type: "tool",
      id: "1",
      name: "mcp__github__create",
      input: { repo: "trops/x", token: "ghp_123", nested: { apiKey: "k" } },
    });
    log.append("job_a", "s", {
      type: "result",
      id: "1",
      ok: true,
      output: `start${"r".repeat(MAX_RESULT * 2)}FAIL at the end`,
    });
    const [tool, result] = log.read("job_a", "s").events;
    assert.deepEqual(tool.input, {
      repo: "trops/x",
      token: "(hidden)",
      nested: { apiKey: "(hidden)" },
    });
    // DASH-183: its start and end are kept, the middle cut and said.
    assert.ok(result.output.startsWith("start"));
    assert.ok(result.output.endsWith("FAIL at the end"));
    assert.match(result.output, /characters cut from the middle/);
    assert.ok(result.output.length < MAX_RESULT + 100);
  });

  it("refuses ids that aren't plain", () => {
    const root = tempDir("joblog-");
    const log = createJobLog({ root, ...manual() });
    assert.equal(log.append("../x", "s", { type: "text", text: "a" }), null);
    assert.equal(
      log.append("job_a", "../../s", { type: "text", text: "a" }),
      null,
    );
    assert.deepEqual(log.read("../x", "s"), { events: [], cut: false });
  });

  it("goes with its job: remove, and the job store's delete", () => {
    const root = tempDir("joblog-jobs-");
    const log = createJobLog({ root: path.join(root, LOGS), ...manual() });
    log.append("job_a", "s", { type: "text", text: "a" });
    log.append("job_b", "s", { type: "text", text: "b" });
    log.flush();
    log.remove("job_a");
    assert.equal(log.read("job_a", "s").events.length, 0);
    const store = createJobStore({ root });
    store.save({ id: "job_b", steps: [] });
    store.remove("job_b");
    assert.equal(fs.existsSync(path.join(root, LOGS, "job_b")), false);
  });

  it("takes nothing for a deleted job after: no orphan folder (DASH-179)", () => {
    const root = tempDir("joblog-gone-");
    const log = createJobLog({ root, ...manual() });
    log.append("job_a", "s", { type: "text", text: "a" });
    log.remove("job_a");
    // A check's last lines land a moment after the job went.
    log.append("job_a", "s", { type: "check-end", name: "Handoff" });
    log.flush();
    assert.equal(fs.existsSync(path.join(root, "job_a")), false);
  });

  it("prune removes the logs of jobs that aren't kept (DASH-179)", () => {
    const root = tempDir("joblog-prune-");
    const log = createJobLog({ root, ...manual() });
    log.append("job_keep", "s", { type: "text", text: "a" });
    log.append("job_gone", "s", { type: "text", text: "b" });
    log.flush();
    fs.writeFileSync(path.join(root, "stray.txt"), "x");
    assert.equal(log.prune(["job_keep"]), 1);
    assert.equal(fs.existsSync(path.join(root, "job_keep")), true);
    assert.equal(fs.existsSync(path.join(root, "job_gone")), false);
    assert.equal(fs.existsSync(path.join(root, "stray.txt")), true);
    // No logs folder yet: nothing to do.
    assert.equal(createJobLog({ root: path.join(root, "none") }).prune([]), 0);
  });

  it("the job store's ids keep a job it can't read (DASH-179)", () => {
    const root = tempDir("joblog-ids-");
    const store = createJobStore({ root, box });
    store.save({ id: "job_a", steps: [] });
    fs.writeFileSync(path.join(root, "job_b.json"), "not json");
    const again = createJobStore({ root, box });
    assert.deepEqual(again.ids().sort(), ["job_a", "job_b"]);
  });
});

describe("cleanInput / resultText", () => {
  it("reads JSON text input and MCP content results", () => {
    assert.deepEqual(cleanInput('{"command":"ls"}'), { command: "ls" });
    assert.equal(cleanInput("not json"), "not json");
    assert.equal(
      resultText([
        { type: "text", text: "a" },
        { type: "text", text: "b" },
      ]),
      "a\nb",
    );
    assert.equal(resultText({ ok: 1 }), '{"ok":1}');
    assert.equal(resultText(null), "");
  });
});

describe("tool inputs: safe ones show, secrets don't (DASH-175)", () => {
  it("keeps a ticket key, a JQL query, a path and a search", () => {
    assert.deepEqual(
      cleanInput({
        cloudId: "7b4552a1-0fb9-4194-b92f-ded50fefa326",
        issueIdOrKey: "DASH-137",
        issueKey: "DASH-137",
        jql: "project = DASH AND status = 'To Do'",
        file_path: "src/Components/Jobs/JobBuildLog.js",
        query: "live job view",
        sha: "cbf2e30b4e1d3a7c9b2f0e6d8a1c5b7e9f3d2a10",
        author: "John",
      }),
      {
        cloudId: "7b4552a1-0fb9-4194-b92f-ded50fefa326",
        issueIdOrKey: "DASH-137",
        issueKey: "DASH-137",
        jql: "project = DASH AND status = 'To Do'",
        file_path: "src/Components/Jobs/JobBuildLog.js",
        query: "live job view",
        sha: "cbf2e30b4e1d3a7c9b2f0e6d8a1c5b7e9f3d2a10",
        author: "John",
      },
    );
  });

  it("hides secret-looking keys", () => {
    for (const k of [
      "token",
      "access_token",
      "apiKey",
      "api_key",
      "key",
      "privateKey",
      "secret",
      "client_secret",
      "password",
      "Authorization",
      "cookie",
      "credentials",
    ]) {
      assert.equal(isSecretKey(k), true, k);
    }
    for (const k of ["issueIdOrKey", "issueKey", "keys", "author", "jql"]) {
      assert.equal(isSecretKey(k), false, k);
    }
  });

  it("hides secret-looking values under any key", () => {
    const out = cleanInput({
      a: "ghp_abcdefghijklmnopqrstuvwxyz0123",
      b: "Bearer abc.def.ghi-123456",
      c: "sk-ant-abcdefghijklmnop",
      d: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig",
      e: "QWxhZGRpbjpvcGVuIHNlc2FtZQ9Xk2LmZ8PqR4tY7uV",
      f: "DASH-137",
    });
    assert.deepEqual(out, {
      a: "(hidden)",
      b: "(hidden)",
      c: "(hidden)",
      d: "(hidden)",
      e: "(hidden)",
      f: "DASH-137",
    });
    assert.equal(
      isSecretValue("src/Components/LeadWorkspace/BuildLogRows"),
      false,
    );
    assert.equal(
      isSecretValue("a sentence about the work, not a secret at all"),
      false,
    );
  });
});
