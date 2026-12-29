/**
 * messenger.test.js — the ways Dash reaches the user, and when a message is
 * sent, kept or not sent (bot-teams TEAM-018 AC30–AC33).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  sendToolOf,
  messageArgs,
  cleanWays,
  waysFor,
  inHours,
} = require("./messageWays");
const { createMessenger } = require("./messenger");

const s = (properties, required = []) => ({ properties, required });
const T = { type: "string" };
const slack = [
  { name: "slack_list_channels", inputSchema: s({}) },
  {
    name: "slack_reply_to_thread",
    inputSchema: s({ channel_id: T, text: T }, ["channel_id", "text"]),
  },
  {
    name: "slack_post_message",
    inputSchema: s({ channel_id: T, text: T }, ["channel_id", "text"]),
  },
];

describe("sendToolOf", () => {
  it("finds slack-mcp-server's add message, not joining or marking read", () => {
    const channel = { channel_id: { type: "string" } };
    const r = sendToolOf([
      { name: "conversations_join", inputSchema: s(channel) },
      { name: "conversations_mark", inputSchema: s(channel) },
      {
        name: "conversations_add_message",
        inputSchema: {
          type: "object",
          properties: {
            ...channel,
            blocks: { type: "string" },
            text: { type: "string" },
            thread_ts: { type: "string" },
          },
          required: ["channel_id"],
        },
      },
    ]);
    assert.equal(r.tool, "conversations_add_message");
    assert.equal(r.textArg, "text");
    assert.deepEqual(
      r.fields.map((f) => f.key),
      ["channel_id"],
    );
  });

  it("Slack's post message, asking for the channel", () => {
    const r = sendToolOf(slack);
    assert.equal(r.tool, "slack_post_message");
    assert.equal(r.textArg, "text");
    assert.deepEqual(
      r.fields.map((f) => f.key),
      ["channel_id"],
    );
  });

  it("an email tool: who to, and a subject Dash fills in", () => {
    const r = sendToolOf([
      { name: "draft_email", inputSchema: s({ to: T, body: T }) },
      {
        name: "send_email",
        inputSchema: s({ to: { type: "array" }, subject: T, body: T }, [
          "to",
          "subject",
          "body",
        ]),
      },
    ]);
    assert.equal(r.tool, "send_email");
    assert.equal(r.subjectArg, "subject");
    assert.deepEqual(
      r.fields.map((f) => [f.key, f.type]),
      [["to", "array"]],
    );
  });

  it("only a tool the connection may use", () => {
    assert.equal(sendToolOf(slack, ["slack_list_channels"]), null);
  });

  it("nothing that sends: null", () => {
    assert.equal(
      sendToolOf([
        { name: "create_issue", inputSchema: s({ title: T, body: T }) },
        { name: "delete_message", inputSchema: s({ text: T }) },
      ]),
      null,
    );
  });

  it("one it can't fill in (an object it needs): not that tool", () => {
    assert.equal(
      sendToolOf([
        {
          name: "send_message",
          inputSchema: s({ text: T, target: { type: "object" } }, ["target"]),
        },
      ]),
      null,
    );
  });
});

const WAY = {
  id: "way_a",
  kind: "connection",
  name: "My Slack",
  connection: "My Slack",
  tool: "slack_post_message",
  textArg: "text",
  to: { channel_id: { type: "string", value: "C1" } },
};

describe("messageArgs", () => {
  it("the title first; numbers and lists as the tool wants them", () => {
    assert.deepEqual(messageArgs(WAY, { title: "T", body: "B" }), {
      channel_id: "C1",
      text: "T\n\nB",
    });
    assert.deepEqual(
      messageArgs(
        {
          textArg: "body",
          subjectArg: "subject",
          to: {
            to: { type: "array", value: "a@x.com, b@x.com" },
            n: { type: "integer", value: "42" },
          },
        },
        { title: "T", body: "B" },
      ),
      { to: ["a@x.com", "b@x.com"], n: 42, subject: "T", body: "B" },
    );
  });
});

describe("waysFor", () => {
  const prefs = { ways: [WAY], defaultWay: "way_a" };
  it("This Mac is always there, and the default when nothing's set", () => {
    assert.deepEqual(
      cleanWays([]).map((w) => w.id),
      ["mac"],
    );
    assert.deepEqual(
      waysFor({}).map((w) => w.id),
      ["mac"],
    );
  });
  it("the default, the ones picked, none on purpose, one taken away", () => {
    const ids = (p) => waysFor(prefs, p).map((w) => w.id);
    assert.deepEqual(ids(null), ["way_a"]);
    assert.deepEqual(ids(["mac"]), ["mac"]);
    assert.deepEqual(ids([]), []);
    assert.deepEqual(ids(["way_gone"]), ["way_a"]);
  });
});

describe("inHours", () => {
  const h = { on: true, days: "weekdays", from: "09:00", to: "17:00" };
  // 2026-12-25 is a Friday.
  const at = (day, hour) => new Date(2026, 11, day, hour, 0);
  it("inside, before, after, and at the weekend", () => {
    assert.equal(inHours(h, at(25, 9)), true);
    assert.equal(inHours(h, at(25, 8)), false);
    assert.equal(inHours(h, at(25, 17)), false);
    assert.equal(inHours(h, at(26, 10)), false);
    assert.equal(inHours({ ...h, on: false }, at(26, 10)), true);
  });
  it("past midnight belongs to the day it started", () => {
    const n = { ...h, from: "22:00", to: "06:00" };
    assert.equal(inHours(n, at(25, 23)), true);
    assert.equal(inHours(n, at(26, 5)), true);
    assert.equal(inHours(n, at(26, 23)), false);
    assert.equal(inHours(n, at(28, 5)), false);
  });
});

function rig(start = {}, { fail = false } = {}) {
  let prefs = { ways: [WAY], defaultWay: "way_a", ...start };
  const out = { mac: [], calls: [], at: new Date(2026, 11, 25, 12, 0) };
  const m = createMessenger({
    getPrefs: () => prefs,
    savePrefs: (p) => (prefs = { ...prefs, ...p }),
    mac: (n) => out.mac.push(n),
    call: async (way, args) => {
      if (fail) throw new Error("not connected");
      out.calls.push([way.id, args]);
      return { text: "ok" };
    },
    stillTrue: (n) => !n.gone,
    now: () => out.at,
    setTimer: () => 1,
    clearTimer: () => {},
  });
  return { m, out, prefs: () => prefs };
}
const failed = { kind: "failed", botId: "b", title: "Coder failed", body: "x" };

describe("a message that can be answered where it's sent (AC22a)", () => {
  const replies = {
    ...{ tool: "r", threadArg: "ts", sendThreadArg: "ts" },
    user: { id: "U1", name: "Sam" },
  };
  const asks = {
    ...{ kind: "approval", title: "T", body: "B" },
    ends: { dash: "In Dash.", reply: "Reply here." },
    answer: { goalId: "g", kind: "ok", mark: "t:1" },
  };
  const way = (r) => ({
    ...{ id: "way_a", kind: "connection", connection: "Slack", tool: "p" },
    ...{ textArg: "text", to: {} },
    ...(r ? { replies: r } : {}),
  });
  const run = async (r, prefs = {}) => {
    let saved = { ways: [way(r)], defaultWay: "way_a", ...prefs };
    const texts = [];
    const sent = [];
    const m = createMessenger({
      getPrefs: () => saved,
      savePrefs: (p) => (saved = { ...saved, ...p }),
      mac: (n) => texts.push(n.body),
      call: async (_w, args) => {
        texts.push(args.text);
        return { text: "id" };
      },
      sent: (w, n, t) => sent.push([w.id, n.title, t]),
      setTimer: () => 1,
      clearTimer: () => {},
    });
    return { m, texts, sent, set: (p) => (saved = { ...saved, ...p }) };
  };

  it("says so, and its thread is kept", async () => {
    const r = await run(replies);
    await r.m.send(asks);
    assert.deepEqual(r.texts, ["T\n\nB\n\nReply here."]);
    assert.deepEqual(r.sent, [["way_a", "T", "id"]]);
  });
  it("answered in Dash when replies aren't read, or whose isn't known", async () => {
    for (const x of [null, { ...replies, user: null }]) {
      const r = await run(x);
      await r.m.send(asks);
      assert.deepEqual(r.texts, ["T\n\nB\n\nIn Dash."]);
      assert.deepEqual(r.sent, []);
    }
  });
  it("after hours each one you can answer is its own message", async () => {
    const n = new Date();
    const hours = { on: true, days: "every", from: "00:00", to: "00:01" };
    if (n.getHours() === 0 && n.getMinutes() === 0) return;
    const r = await run(replies, { hours });
    const plain = { kind: "failed", title: "F", body: "x" };
    for (const x of [asks, { ...asks, title: "T2" }, plain]) await r.m.send(x);
    assert.equal(r.texts.length, 0);
    r.set({ hours: { on: false } });
    await r.m.flush();
    assert.deepEqual(r.texts, [
      "T\n\nB\n\nReply here.",
      "T2\n\nB\n\nReply here.",
      "F\n\nx",
    ]);
  });
});

describe("createMessenger", () => {
  it("goes to the default", async () => {
    const { m, out } = rig();
    await m.send(failed);
    assert.equal(out.calls[0][1].text, "Coder failed\n\nx");
    assert.equal(out.mac.length, 0);
  });

  it("notifications off, Do Not Disturb, or not wanted: nothing", async () => {
    for (const p of [
      { globalEnabled: false },
      { doNotDisturb: true },
      { when: { failed: false } },
    ]) {
      const { m, out } = rig(p);
      await m.send(failed);
      assert.equal(out.calls.length + out.mac.length, 0);
    }
  });

  it("asked for where it's set: sent whatever Tell me when says", async () => {
    const { m, out } = rig({ when: { failed: false } });
    await m.send(failed, { always: true });
    assert.equal(out.calls.length, 1);
  });

  it("a way that fails: this Mac, and what went wrong is kept", async () => {
    const { m, out, prefs } = rig({}, { fail: true });
    await m.send(failed);
    assert.equal(out.mac.length, 1);
    assert.equal(prefs().problems.way_a.error, "not connected");
  });

  it("the same thing isn't told twice in one place", async () => {
    const { m, out } = rig();
    const n = { ...failed, about: "job_1:failed" };
    await m.send(n, { ways: ["way_a"] });
    await m.send(n, { ways: ["way_a", "mac"] });
    assert.equal(out.calls.length, 1);
    assert.equal(out.mac.length, 1);
  });

  it("outside the hours it waits, then comes as one message", async () => {
    const { m, out, prefs } = rig({
      hours: { on: true, days: "weekdays", from: "09:00", to: "17:00" },
    });
    out.at = new Date(2026, 11, 24, 20, 0);
    await m.send(failed);
    await m.send({ ...failed, title: "Tester failed" });
    await m.send({ ...failed, title: "Answered", gone: true });
    await m.flush();
    assert.equal(out.calls.length, 0);
    assert.equal(prefs().held.length, 3);
    out.at = new Date(2026, 11, 25, 9, 0);
    await m.flush();
    assert.equal(out.calls.length, 1);
    const { text } = out.calls[0][1];
    assert.match(text, /^While you were away\n\nCoder failed: x\n\nTester/);
    assert.doesNotMatch(text, /Answered/);
    assert.equal(prefs().held.length, 0);
  });
});
