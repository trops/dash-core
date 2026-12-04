"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  createWaitingStore,
  waitingView,
  waitingMessage,
  waitingNotice,
  answeredReply,
  dashAnswer,
} = require("./waitingBotChanges");

const T0 = Date.parse("2026-12-04T12:00:00.000Z");
const iso = (t) => new Date(t).toISOString();

function store() {
  let clock = T0;
  const s = createWaitingStore({ now: () => clock });
  return { s, tick: (ms) => (clock += ms) };
}

const request = (over = {}) => ({
  id: "req_1",
  kind: "update",
  botId: "b_writer",
  name: "Writer",
  definition: { id: "b_writer", builtinTools: "none" },
  grants: { Files: { tools: ["write_file"] } },
  teamId: "1",
  from: "voice",
  summary: 'Change "Writer" on Sales:\n- Built-in tools: read-only → none.',
  createdAt: iso(T0),
  expiresAt: iso(T0 + 10 * 60 * 1000),
  ...over,
});

describe("waiting store", () => {
  it("lists, takes once, and tells listeners", () => {
    const { s } = store();
    let calls = 0;
    s.onChange(() => calls++);
    s.add(request());
    assert.equal(s.size(), 1);
    assert.equal(s.list()[0].id, "req_1");
    assert.equal(s.take("req_1", "confirmed"), true);
    assert.equal(s.take("req_1", "confirmed"), false);
    assert.equal(s.size(), 0);
    assert.equal(calls, 2);
    assert.equal(s.answeredOf("req_1").outcome, "confirmed");
  });

  it("drops expired ones when looked at, and says so once", () => {
    const { s, tick } = store();
    let calls = 0;
    s.add(request());
    s.onChange(() => calls++);
    tick(10 * 60 * 1000);
    assert.deepEqual(s.list(), []);
    assert.deepEqual(s.list(), []);
    assert.equal(calls, 1);
    assert.equal(s.answeredOf("req_1"), null);
  });

  it("only Dash's answers are remembered", () => {
    const { s } = store();
    s.add(request());
    s.take("req_1", "dropped");
    assert.equal(s.answeredOf("req_1"), null);
  });
});

describe("what Dash and the app are shown", () => {
  it("the view has no definition or grants", () => {
    const v = waitingView(request());
    assert.deepEqual(Object.keys(v).sort(), [
      "botId",
      "createdAt",
      "expiresAt",
      "from",
      "id",
      "kind",
      "name",
      "summary",
      "teamId",
    ]);
    assert.equal(v.name, "Writer");
    assert.equal(waitingView(request({ kind: "settings" })).name, null);
  });

  it("the message offers the passphrase only when it can work", () => {
    const clock = () => "12:15 PM";
    assert.match(
      waitingMessage({ set: true, lockedUntil: null, clock }),
      /Needs you\), or say their task passphrase/,
    );
    assert.match(
      waitingMessage({ set: false, lockedUntil: null, clock }),
      /No task passphrase is set, so it's confirmed only there/,
    );
    assert.match(
      waitingMessage({ set: true, lockedUntil: iso(T0), clock }),
      /locked .* until 12:15 PM, so it's confirmed only there/,
    );
  });

  it("the notice names who asks and the bot", () => {
    assert.deepEqual(waitingNotice(request()), {
      kind: "mcp-waiting",
      title: "A bot change is waiting for you",
      body: "voice wants to change Writer. Confirm or deny it in Needs you within 10 minutes.",
    });
    const made = waitingNotice(
      request({
        kind: "create",
        botId: undefined,
        name: undefined,
        from: null,
        definition: { name: "Digest" },
      }),
    );
    assert.equal(made.botId, undefined);
    assert.match(made.body, /^An app over MCP wants to create Digest\./);
  });

  it("confirm_bot after an answer in Dash", () => {
    assert.equal(
      answeredReply("r", { outcome: "confirmed" }).status,
      "confirmed-in-dash",
    );
    assert.equal(answeredReply("r", { outcome: "denied" }).status, "denied");
    const f = answeredReply("r", { outcome: "failed", message: "no team" });
    assert.equal(f.status, "failed");
    assert.match(f.message, /couldn't be saved: no team/);
  });
});

describe("answering in Dash", () => {
  const deps = (s, over = {}) => ({
    waiting: s,
    isOn: () => true,
    offText: (t) => `${t} is off`,
    commit: async () => ({
      content: [{ type: "text", text: JSON.stringify({ status: "changed" }) }],
    }),
    logAudit: () => {},
    ...over,
  });

  it("a save that fails is remembered as failed", async () => {
    const { s } = store();
    s.add(request());
    const answer = dashAnswer(
      deps(s, {
        commit: async () => {
          throw new Error("MCP server is not running");
        },
      }),
    );
    const r = await answer("req_1", true);
    assert.equal(r.status, "failed");
    assert.equal(r.error, true);
    assert.equal(s.answeredOf("req_1").outcome, "failed");
  });

  it("a tool turned off since: nothing saved", async () => {
    const { s } = store();
    s.add(request());
    let saved = 0;
    const answer = dashAnswer(
      deps(s, {
        isOn: () => false,
        commit: async () => {
          saved++;
        },
      }),
    );
    const r = await answer("req_1", true);
    assert.equal(r.status, "off");
    assert.equal(r.message, "update_bot is off");
    assert.equal(saved, 0);
    assert.equal(s.size(), 0);
  });
});
