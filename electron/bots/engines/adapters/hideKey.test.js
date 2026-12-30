"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { withoutKey, hidingKey } = require("./hideKey");

const KEY = "sk-abcdef-123456";

describe("hideKey", () => {
  it("blanks the key everywhere in a text", () => {
    assert.equal(
      withoutKey(`bad ${KEY}, yes ${KEY}`, KEY),
      "bad [key hidden], yes [key hidden]",
    );
  });

  it("leaves the text alone with no key, or a placeholder one", () => {
    assert.equal(withoutKey("ollama said no", "ollama"), "ollama said no");
    assert.equal(withoutKey("no key", null), "no key");
    assert.equal(withoutKey(undefined, KEY), "");
  });

  it("gives back what the call gives back", async () => {
    assert.equal(await hidingKey(KEY, async () => 5), 5);
  });

  it("throws the same error, cleaned, with its status and headers", async () => {
    const err = Object.assign(
      new Error(`401 ${KEY}`, { cause: new Error(`inner ${KEY}`) }),
      {
        status: 401,
        headers: { "retry-after": "2" },
        error: { message: KEY, list: [KEY, 3, null] },
      },
    );
    await assert.rejects(
      hidingKey(KEY, async () => {
        throw err;
      }),
      (e) => {
        assert.equal(e, err);
        assert.equal(e.status, 401);
        assert.equal(e.headers["retry-after"], "2");
        assert.equal(e.message, "401 [key hidden]");
        assert.ok(!e.stack.includes(KEY));
        assert.equal(e.cause.message, "inner [key hidden]");
        assert.deepEqual(e.error, {
          message: "[key hidden]",
          list: ["[key hidden]", 3, null],
        });
        return true;
      },
    );
  });
});
