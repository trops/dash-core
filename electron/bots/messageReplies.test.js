/** messageReplies.test.js — reading replies to Dash (app-navigation AC22a). */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  cleanReplies,
  isYes,
  moveOf,
  readMessages,
  replyToolOf,
  same,
  sentId,
} = require("./messageReplies");
const { cleanWay } = require("./messageWays");

const T = { type: "string" };
const tool = (name, props, required = []) => ({
  name,
  inputSchema: {
    properties: Object.fromEntries(props.map((p) => [p, T])),
    required,
  },
});
const post = tool("conversations_add_message", [
  "channel_id",
  "text",
  "thread_ts",
]);
const read = tool(
  "conversations_replies",
  ["channel_id", "thread_ts", "limit"],
  ["channel_id", "thread_ts"],
);
const way = {
  ...{ id: "way_a", connection: "Slack", textArg: "text" },
  tool: post.name,
  to: { channel_id: { type: "string", value: "#x" } },
};

describe("replyToolOf", () => {
  it("the tool that reads a thread, in the same place", () => {
    assert.deepEqual(
      replyToolOf(
        [post, tool("post_thread_reply", ["channel_id", "thread_ts"]), read],
        way,
      ),
      {
        ...{ tool: "conversations_replies", threadArg: "thread_ts" },
        sendThreadArg: "thread_ts",
      },
    );
  });
  it("none: not allowed, no thread to post in, or no such tool", () => {
    assert.equal(replyToolOf([post, read], way, [post.name]), null);
    assert.equal(
      replyToolOf([tool(post.name, ["channel_id", "text"]), read], way),
      null,
    );
    assert.equal(replyToolOf([post], way), null);
  });
  it("none when it needs something Dash doesn't have", () => {
    const more = tool(read.name, ["channel_id", "thread_ts", "team"], ["team"]);
    assert.equal(replyToolOf([post, more], way), null);
  });
});

const CSV = `MsgID,UserID,UserName,RealName,Channel,ThreadTs,Text,Time,BotName
1.1,UB,dash,Dash,C,1.1,"A ""quoted"", long
question",t,Dash
1.2,U1,sam,Sam Lee,C,1.1,"yes, go ahead",t,
`;

describe("readMessages", () => {
  it("rows as CSV, with quotes, commas and lines in the text", () => {
    assert.deepEqual(readMessages(CSV), [
      {
        ...{ id: "1.1", user: "UB", name: "Dash", bot: true },
        text: 'A "quoted", long\nquestion',
      },
      {
        ...{ id: "1.2", user: "U1", name: "Sam Lee", bot: false },
        text: "yes, go ahead",
      },
    ]);
  });
  it("as JSON, wherever the list is", () => {
    const json = JSON.stringify({
      ok: true,
      data: {
        messages: [
          { ts: "1.1", user: "UB", bot_id: "B", text: "hi" },
          { ts: "1.2", user: "U1", text: "ok" },
        ],
      },
    });
    assert.deepEqual(
      readMessages(json).map((m) => [m.id, m.user, m.bot, m.text]),
      [
        ["1.1", "UB", true, "hi"],
        ["1.2", "U1", false, "ok"],
      ],
    );
  });
  it("anything else is no messages", () => {
    for (const t of ["", "Nothing found, sorry", "{oops", null])
      assert.deepEqual(readMessages(t), []);
  });
});

it("sentId: the message a send tool sent", () => {
  assert.equal(sentId(CSV), "1.1");
  assert.equal(sentId('{"ok":true,"channel":"C","ts":"9.1"}'), "9.1");
  assert.equal(
    sentId("Successfully posted message to channel C0A1 (ts=1798505031.613)"),
    "1798505031.613",
  );
  assert.equal(
    sentId("Successfully posted message to channel C0 in thread 1.1 (ts=1.2)"),
    "1.2",
  );
  assert.equal(sentId("Message ID: 4412."), "4412");
  assert.equal(sentId("Sent to channel_id 55"), null);
  assert.equal(sentId("Sent!"), null);
});

describe("what a reply means", () => {
  it("a yes and nothing else approves", () => {
    for (const t of ["approved", "Approved!", " yes. ", "OK 👍", "Go ahead"])
      assert.equal(isYes(t), true, t);
    for (const t of [
      ...["yes but rename it", "ok?", "not approved", "no", "", "👎"],
      ...["approved except the title", "yes no", "okay so what is this"],
    ])
      assert.equal(isYes(t), false, t);
  });
  it("to an OK: approve, else sent back with the words", () => {
    assert.deepEqual(moveOf("ok", "Approved"), { type: "done" });
    assert.deepEqual(moveOf("ok", "make it blue"), {
      type: "send-back",
      reason: "make it blue",
    });
  });
  it("to a question: the words, a yes too", () => {
    assert.deepEqual(moveOf("question", "yes"), {
      type: "answer",
      reason: "yes",
    });
  });
});

it("same: the words, whatever the app did to their layout", () => {
  assert.equal(same("Is this you?\n\nReply", "*Is this you?* Reply"), true);
  assert.equal(same("", ""), false);
});

it("a way keeps how its replies are read, or nothing half set", () => {
  const replies = { tool: "r", threadArg: "a", sendThreadArg: "b" };
  assert.equal(cleanWay(way).replies, undefined);
  assert.deepEqual(
    cleanWay({ ...way, replies: { ...replies, user: { id: "U1" } } }).replies,
    { ...replies, user: { id: "U1", name: "U1" } },
  );
  assert.equal(cleanReplies({ tool: "r" }), null);
});
