/** The user's own models in the pickers and the screens' words (DASH-360). */
import {
  choiceName,
  choiceOf,
  modelLine,
  ownModelOptions,
  readChoice,
  serverLine,
  usedByText,
} from "./ownModels";

const model = (value, tools = true, contextLength = 32768) => ({
  value,
  label: value,
  can: { tools, images: !tools },
  contextLength,
});
const HOME = {
  id: "aip_1",
  type: "own-model",
  name: "Homelab",
  config: {
    baseURL: "http://192.168.1.40:11434",
    server: "ollama",
    models: [model("qwen3:32b"), model("org/gemma3:27b", false)],
  },
};

it("one choice holds the server and the model, slashes and all", () => {
  const value = choiceOf("aip_1", "org/gemma3:27b");
  expect(readChoice(value)).toEqual({
    provider: "aip_1",
    model: "org/gemma3:27b",
  });
  for (const plain of ["latest:haiku", "claude-opus-5-5", ""]) {
    expect(choiceOf(null, plain)).toBe(plain);
    expect(readChoice(plain)).toEqual({ provider: null, model: plain });
  }
  // An old kind isn't one of the user's servers.
  expect(choiceOf("openai", "gpt-6.2")).toBe("gpt-6.2");
});

it("lists each server's models, and greys the ones that can't do it", () => {
  const [a, b] = ownModelOptions([HOME], {
    why: { "aip_1/org/gemma3:27b": "Can't use tools" },
  });
  expect(a).toMatchObject({
    value: "aip_1/qwen3:32b",
    label: "qwen3:32b",
    description: "Free, on your machine",
    group: "Homelab",
  });
  expect(a.disabled).toBeUndefined();
  expect(b).toMatchObject({ disabled: true, description: "Can't use tools" });
});

it("the picked one says its server; one that's gone still shows", () => {
  const [a] = ownModelOptions([HOME], { value: "aip_1/qwen3:32b" });
  expect(a.label).toBe("Homelab · qwen3:32b");
  const gone = ownModelOptions([HOME], { value: "aip_1/old" });
  expect(gone[2]).toMatchObject({ label: "Homelab · old", muted: true });
  expect(choiceName("aip_9/x", [], [HOME])).toBe("A removed provider · x");
});

it("says what a server and a model are", () => {
  expect(serverLine(HOME)).toBe(
    "192.168.1.40:11434 · 2 models · free, on your machine",
  );
  expect(modelLine(model("a"))).toBe("Uses tools · 32k context");
  expect(modelLine(model("a", true, 8192))).toBe(
    "Uses tools · 8k context, short for a bot with tools",
  );
  expect(modelLine(model("a", false, null))).toBe(
    "Reads pictures · can't use tools",
  );
});

it("says who uses it", () => {
  const use = (kind, name) => ({ kind, name });
  expect(usedByText([])).toBe("");
  expect(
    usedByText([
      use("default", "Bots default"),
      use("bot", "A"),
      use("bot", "B"),
      use("lead", "L"),
      use("job", "Planner"),
      use("job", "Scout"),
    ]),
  ).toBe("2 bots, 1 lead, Create");
  expect(usedByText([use("default", "Dashboard leads default")])).toBe(
    "Dashboard leads",
  );
});
