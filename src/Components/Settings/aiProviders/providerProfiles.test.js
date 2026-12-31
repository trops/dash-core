/** Provider profiles and thinking levels in words (DASH-369). */
import {
  answersText,
  keepText,
  levelOptions,
  levelsOf,
  namesText,
  profileLine,
  profileOptions,
  usersText,
} from "./providerProfiles";

const reasoning = {
  levels: ["low", "medium", "high", "xhigh", "max"],
  recommended: "medium",
};
const MODELS = [
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", reasoning },
  { value: "claude-haiku-4-5", label: "Claude Haiku 4.5" },
];
const model = (value, thinks) => ({
  value,
  label: value,
  can: { tools: true, thinks },
});
const HOME = {
  id: "aip_1",
  type: "own-model",
  name: "Homelab",
  config: {
    server: "ollama",
    models: [model("qwen3:8b", true), model("mistral", false)],
  },
};
const on = { models: MODELS, servers: [HOME] };
const FREE = {
  id: "apr_1",
  name: "Lightweight Free",
  provider: "aip_1",
  model: "qwen3:8b",
  thinking: "off",
  answerLength: "short",
};

test("only levels the model really has", () => {
  const of = (value, how) => levelsOf(value, MODELS, [HOME], how);
  expect(of("claude-sonnet-5-5").levels).toEqual(reasoning.levels);
  expect(of("aip_1/qwen3:8b").levels).toEqual(["off", "on"]);
  expect(of("aip_1/mistral").why).toBe("This model has no thinking levels.");
  expect(of("claude-haiku-4-5").why).toBe("This model has no thinking levels.");
  expect(of("gpt-6", { engine: "tool-loop", name: "OpenAI" }).why).toBe(
    "Dash can't set this for OpenAI models yet.",
  );
  expect(levelOptions(of("claude-sonnet-5-5")).map((o) => o.label)).toEqual([
    "Low",
    "Medium",
    "High",
    "Extra",
    "Max",
  ]);
});

test("a profile's line, and greyed with the reason for a bot it can't run", () => {
  expect(profileLine(FREE, MODELS, [HOME])).toBe(
    "Homelab · qwen3:8b · thinking off · short answers",
  );
  expect(
    profileLine({ provider: null, model: "claude-sonnet-5-5" }, MODELS, []),
  ).toBe("Sonnet 5.5 · medium · normal answers");
  const why = { "aip_1/qwen3:8b": "Can't use files or commands" };
  expect(profileOptions([FREE], { ...on, why })[0]).toMatchObject({
    value: "apr_1",
    disabled: true,
    description: "Can't use files or commands, and this bot needs them",
  });
  expect(profileOptions([FREE], { ...on, asPick: true })[0]).toMatchObject({
    value: "profile:apr_1",
    group: "Provider profiles",
  });
});

test("who uses one", () => {
  const of = (kind, n) => Array.from({ length: n }, () => ({ kind }));
  expect(usersText([...of("bot", 12), ...of("lead", 5)])).toBe(
    "12 bots and 5 leads",
  );
  expect(usersText(of("bot", 1))).toBe("1 bot");
  expect(usersText([])).toBe("");
  expect(namesText(["A", "B", "C"])).toBe("A, B and C");
  expect(namesText(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
});

test("the question about bots that can't follow", () => {
  const bot = (name, now = "Everyday") => ({
    name,
    now,
    reason: "Can't use files or commands",
  });
  const to = { what: "Lightweight Free", model: "qwen3:8b", others: 7 };
  expect(
    keepText([bot("Coder"), bot("Reviewer"), bot("Releaser")], to),
  ).toEqual({
    title: "3 bots can't use Lightweight Free",
    why: [
      "Coder, Reviewer and Releaser use files or commands, which qwen3:8b can't do in Dash yet.",
    ],
    ask: "Keep them on Everyday, which they use now? The other 7 bots change.",
    confirm: "Keep those 3 on Everyday",
  });
  const own = keepText([bot("Coder", null)], { ...to, others: 0 });
  expect(own.ask).toBe("Keep it on the settings it uses now?");
  expect(own.confirm).toBe("Keep it as it is");
});

test("how a bot answers, in a card", () => {
  expect(answersText({ style: "brief" })).toBe("Low thinking, short answers");
  expect(answersText({ thinking: "off" })).toBe("Thinking off");
  expect(answersText({})).toBe("");
});
