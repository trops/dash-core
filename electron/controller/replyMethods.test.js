/**
 * replyMethods.test.js — a reply to Dash's message answers what waits
 * (app-navigation AC22a, bot-teams AC31a).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { methods } = require("./replyMethods");
const { cleanWays } = require("../bots/messageWays");

const T = { type: "string" };
const tools = [
  {
    name: "add_message",
    inputSchema: { properties: { channel: T, text: T, thread_ts: T } },
  },
  {
    name: "get_replies",
    inputSchema: { properties: { channel: T, thread_ts: T } },
  },
];
const user = { id: "U1", name: "Sam" };
const replies = {
  ...{ tool: "get_replies", threadArg: "thread_ts" },
  ...{ sendThreadArg: "thread_ts", user },
};
const slack = (r) => ({
  ...{ id: "way_s", kind: "connection", connection: "Slack", name: "Slack" },
  ...{ tool: "add_message", textArg: "text" },
  to: { channel: { type: "string", value: "#x" } },
  ...(r ? { replies: r } : {}),
});

function rig({ way = slack(replies), wait = "ok", allowed = null } = {}) {
  let prefs = { ways: cleanWays([way]), threads: [] };
  const r = {
    ...{ said: [], moves: [], mac: [], thread: [], result: { ok: true } },
    wait: wait && { taskId: "t", kind: wait, mark: "t:1" },
    prefs: () => prefs,
  };
  let n = 1;
  r.ctl = {
    ...methods,
    _messageSettings: {
      getPreferences: () => prefs,
      setGlobal: (p) =>
        (prefs = JSON.parse(JSON.stringify({ ...prefs, ...p }))),
    },
    _checkJobs: { waitOf: () => r.wait },
    _notify: (x) => r.mac.push(x.title),
    _messageServer: async () => ({ tools, allowed }),
    _messenger: {
      test: async () => ({ ok: true, text: '{"ts":"1.0"}' }),
    },
    _sendWithConnection: async (_w, args) => {
      r.said.push(args);
      // Read back as anyone's: the account may be the user's own.
      r.thread.push({ ts: `5.${n++}`, user: "U1", text: `*${args.text}*` });
      return { text: "" };
    },
    _useConnection: async (_c, tool, args) => {
      assert.equal(tool, "get_replies");
      assert.deepEqual(args, { channel: "#x", thread_ts: "1.0" });
      return { text: JSON.stringify({ messages: r.thread }) };
    },
    _takeAnswer: (id, move) => {
      r.moves.push([id, move]);
      return r.result;
    },
    _watchReplies() {},
  };
  r.open = (check) =>
    r.ctl._messageSent(
      way,
      { answer: r.ctl._answerFor("g", check, "Coder") },
      '{"ts":"1.0"}',
    );
  r.reply = async (text, from = "U1", extra = {}) => {
    r.thread.push({ ts: `2.${n++}`, user: from, text, ...extra });
    await r.ctl._readReplies();
  };
  r.last = () => (r.said.length ? r.said[r.said.length - 1].text : null);
  return r;
}

describe("a reply in the message's thread", () => {
  it("approved: the same as Approve, said in the thread, once", async () => {
    const r = rig();
    r.open();
    await r.ctl._readReplies();
    assert.deepEqual(r.moves, []);
    await r.reply("approved");
    assert.deepEqual(r.moves, [["t", { type: "done" }]]);
    assert.equal(r.said[0].thread_ts, "1.0");
    assert.match(r.last(), /^Approved/);
    assert.deepEqual(r.prefs().threads, []);
    await r.reply("approved");
    assert.equal(r.moves.length, 1);
  });

  it("anything else goes back to the bot with those words", async () => {
    const r = rig();
    r.open();
    await r.reply("yes, but make it blue");
    assert.deepEqual(r.moves, [
      ["t", { type: "send-back", reason: "yes, but make it blue" }],
    ]);
    assert.match(r.last(), /Sent back to Coder/);
  });

  it("a question gets it word for word", async () => {
    const r = rig({ wait: "question" });
    r.open({ dashOnly: true });
    await r.reply("ok");
    assert.deepEqual(r.moves, [["t", { type: "answer", reason: "ok" }]]);
  });

  it("someone else's, or an app's, does nothing; told once", async () => {
    const r = rig();
    r.open();
    await r.reply("approved", "U9");
    await r.reply("approved", "U9");
    await r.reply("approved", "U1", { bot_id: "B" });
    assert.deepEqual(r.moves, []);
    assert.deepEqual(
      r.said.map((x) => x.text),
      ["Only Sam's replies count here."],
    );
    await r.reply("approved");
    assert.equal(r.moves.length, 1);
  });

  it("Must be approved in Dash: nothing changes, and it says so", async () => {
    const r = rig();
    r.open({ dashOnly: true });
    await r.reply("approved");
    await r.reply("approved");
    assert.deepEqual(r.moves, []);
    assert.deepEqual(
      r.said.map((x) => x.text),
      ["This step must be approved in Dash."],
    );
  });

  it("answered in Dash, or waiting for something newer: nothing", async () => {
    for (const next of [null, { taskId: "t", kind: "ok", mark: "t:3" }]) {
      const r = rig();
      r.open();
      r.wait = next;
      await r.reply("approved");
      assert.deepEqual(r.moves, []);
      assert.match(r.last(), /isn't waiting any more/);
      assert.deepEqual(r.prefs().threads, []);
    }
  });

  it("one Dash can't take says why, and the thread stays open", async () => {
    const r = rig();
    r.open();
    r.result = { error: "This job is closed." };
    await r.reply("approved");
    assert.match(r.last(), /That didn't work: This job is closed\./);
    assert.equal(r.prefs().threads.length, 1);
    await r.ctl._readReplies();
    assert.equal(r.moves.length, 1);
  });

  it("not read once it's turned off", async () => {
    const r = rig();
    r.open();
    assert.ok((await r.ctl.setMessageReplies("way_s", false)).ways);
    assert.deepEqual(r.prefs().threads, []);
    await r.reply("approved");
    assert.deepEqual(r.moves, []);
  });
});

describe("turning it on", () => {
  it("whoever says ok first is the one, told on this Mac too", async () => {
    const r = rig({ way: slack() });
    const on = await r.ctl.setMessageReplies("way_s", true);
    assert.equal(on.ways[1].replies.user, null);
    await r.reply("who is this?", "U1");
    assert.equal(r.prefs().ways[1].replies.user, null);
    await r.reply("ok", "U1", { real_name: "Sam Lee" });
    assert.deepEqual(r.prefs().ways[1].replies.user, {
      ...{ id: "U1", name: "Sam Lee" },
    });
    assert.deepEqual(r.prefs().threads, []);
    assert.match(r.mac[0], /Sam Lee can now answer Dash in Slack/);
    assert.deepEqual(r.moves, []);
  });

  it("stays off, and says why, when replies can't be read", async () => {
    const r = rig({ way: slack(), allowed: ["add_message"] });
    const no = await r.ctl.setMessageReplies("way_s", true);
    assert.match(no.error, /isn't allowed to read replies. Turn on get_repl/);
    assert.equal(r.prefs().ways[1].replies, undefined);
    assert.match(
      (await r.ctl.setMessageReplies("mac", true)).error,
      /way is gone/,
    );
  });
});
