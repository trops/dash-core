/**
 * Every kind of AI provider says everything Dash needs (DASH-355).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  PROVIDERS,
  API_KEY_KINDS,
  providerKind,
  whatItCanDo,
} = require("./index");
const {
  API_KEY_PROVIDERS,
  aiProviderNames,
} = require("../../../src/utils/aiProviderNames");
const logos = require("../../../src/Components/Settings/connections/logos.json");

const CAN = ["chat", "images", "streaming", "thinking", "tools", "verdict"];

describe("AI provider kinds", () => {
  it("are the ones Dash has", () => {
    assert.deepEqual(Object.keys(PROVIDERS), [
      "anthropic",
      "openai",
      "xai",
      "claude-code",
      "own-model",
    ]);
  });

  for (const kind of Object.values(PROVIDERS)) {
    it(`${kind.id} says everything`, () => {
      assert.equal(kind.label, aiProviderNames(kind.id).label);
      assert.notEqual(kind.label, kind.id, "has a name");
      assert.ok(kind.logo === null || logos[kind.logo], "its logo exists");
      assert.ok(Array.isArray(kind.form.fields));
      assert.deepEqual(Object.keys(kind.can).sort(), CAN);
      assert.ok(["tool-loop", "claude-agent"].includes(kind.engine));
      assert.ok(Array.isArray(kind.curatedModels));
      assert.equal(typeof kind.retiredMap, "object");
      if (kind.signIn.kind === "apiKey") {
        assert.deepEqual(kind.form.fields, ["apiKey"]);
        assert.match(kind.signIn.url(), /^https:\/\//);
        assert.ok(JSON.stringify(kind.signIn.headers("K1")).includes("K1"));
        assert.ok(kind.signIn.addKey && kind.signIn.replaceKey);
      } else if (kind.ownServer) {
        assert.deepEqual(kind.form, {
          fields: ["baseURL"],
          optional: ["apiKey"],
        });
      } else {
        assert.equal(kind.signIn.kind, "claudeCode");
        assert.deepEqual(kind.form.fields, []);
      }
    });
  }

  it("the screens list the same key providers, in the same order", () => {
    assert.deepEqual(API_KEY_KINDS, API_KEY_PROVIDERS);
  });

  it("an unknown kind is none, never another one", () => {
    assert.equal(providerKind("nope"), null);
    assert.equal(providerKind("toString"), null);
    assert.deepEqual(whatItCanDo("nope"), {});
  });

  it("a model narrows what its kind can do, never adds to it", () => {
    assert.equal(whatItCanDo("anthropic").tools, true);
    const can = whatItCanDo("anthropic", {
      can: { tools: false, verdict: true },
    });
    assert.equal(can.tools, false);
    assert.equal(can.verdict, false);
    assert.equal(can.chat, true);
  });

  it("loads no vendor SDK and no Electron up front", () => {
    for (const f of fs.readdirSync(__dirname)) {
      if (f.endsWith(".test.js")) continue;
      const src = fs.readFileSync(path.join(__dirname, f), "utf8");
      assert.doesNotMatch(
        src,
        /^const .*require\("(openai|@anthropic|electron)/m,
      );
    }
  });
});
