/** thinkingLevels.test.js — which thinking levels there are, and are used. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  claudeLevels,
  lengthOf,
  levelOf,
  levelsFor,
  withChoice,
} = require("../../src/utils/thinkingLevels");
const { getCuratedModels } = require("../llm/modelProviders");

const FIVE = ["low", "medium", "high", "xhigh", "max"];

describe("levels a model has", () => {
  it("Claude's go by the model's version", () => {
    const of = (id) => {
      const { levels, recommended } = claudeLevels(id);
      return [levels.length, recommended];
    };
    assert.deepEqual(claudeLevels("claude-opus-5-5").levels, FIVE);
    assert.deepEqual(of("claude-opus-5-5"), [5, "medium"]);
    assert.deepEqual(of("claude-sonnet-5-5"), [5, "medium"]);
    assert.deepEqual(of("claude-haiku-5-5"), [5, "medium"]);
    assert.deepEqual(of("claude-fable-5-1"), [5, "high"]);
    assert.deepEqual(of("claude-fable-5-2"), [5, "medium"]);
    assert.deepEqual(of("claude-opus-4-8"), [5, "high"]);
    assert.deepEqual(of("claude-opus-4-7"), [5, "xhigh"]);
    assert.equal(
      claudeLevels("claude-sonnet-4-6").levels.includes("max"),
      true,
    );
    assert.equal(
      claudeLevels("claude-sonnet-4-6").levels.includes("xhigh"),
      false,
    );
    // A date isn't a version.
    assert.deepEqual(of("claude-opus-4-20250514"), [3, "high"]);
  });

  it("only what works there is offered, else why not", () => {
    const list = getCuratedModels("claude-code");
    const model = list.find((m) => m.value === "claude-opus-5-5");
    assert.deepEqual(levelsFor({ model, engine: "claude-agent" }).levels, FIVE);
    const plain = { value: "claude-haiku-4-5", reasoning: null };
    const none = levelsFor({ model: plain, engine: "claude-agent" });
    assert.deepEqual(
      [none.levels.length, none.why],
      [0, "This model has no thinking levels."],
    );
    // The key from before runs Claude on an engine that sends no level.
    assert.match(
      levelsFor({ model, engine: "tool-loop", name: "Anthropic" }).why,
      /for Anthropic models yet/,
    );
    assert.equal(
      levelsFor({ engine: "tool-loop", name: "OpenAI" }).why,
      "Dash can't set this for OpenAI models yet.",
    );
    const ollama = (can) =>
      levelsFor({ model: { can }, engine: "tool-loop", server: "ollama" });
    assert.deepEqual(ollama({ thinks: true }).levels, ["off", "on"]);
    assert.equal(ollama({ thinks: true }).recommended, "off");
    assert.equal(ollama({ thinks: false }).why, none.why);
  });
});

describe("what a bot is set to", () => {
  it("a level the model doesn't have is the model's default", () => {
    assert.equal(levelOf({ thinking: "xhigh" }, FIVE), "xhigh");
    assert.equal(levelOf({ thinking: "xhigh" }, ["low", "high", "max"]), null);
    assert.equal(levelOf({}, FIVE), null);
  });

  it("an older style stands for a level and a length", () => {
    const both = (style, levels) => [
      levelOf({ style }, levels),
      lengthOf({ style }),
    ];
    assert.deepEqual(both("brief", FIVE), ["low", "short"]);
    assert.deepEqual(both("normal", ["off", "on"]), ["off", "normal"]);
    assert.deepEqual(both("thorough", ["off", "on"]), ["on", "normal"]);
  });

  it("changing one of the two keeps what the style said of the other", () => {
    const bot = { style: "brief" };
    const thinks = withChoice(bot, { thinking: "max" });
    assert.deepEqual(
      [thinks.style, thinks.thinking, thinks.answerLength],
      [null, "max", "short"],
    );
    const on = withChoice({ style: "thorough" }, { answerLength: "short" }, [
      "off",
      "on",
    ]);
    assert.equal(on.thinking, "on");
    const long = withChoice(bot, { answerLength: "normal" });
    assert.deepEqual([levelOf(long, FIVE), lengthOf(long)], ["low", "normal"]);
    // Cleared is cleared: the style doesn't bring its length back.
    const cleared = withChoice(bot, { answerLength: null });
    assert.deepEqual(
      [levelOf(cleared, FIVE), lengthOf(cleared)],
      ["low", null],
    );
  });
});
