import { modelOf } from "./useLeadModel";

const models = [
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", family: "sonnet" },
  { value: "claude-haiku-5-5", label: "Claude Haiku 5.5", family: "haiku" },
];
const ai = { defaults: { leads: { model: "latest:sonnet" } } };

it("names the lead's own model, or its job's default", () => {
  expect(modelOf({ role: "lead" }, ai, models)).toBe("Sonnet 5.5");
  expect(modelOf({ role: "lead", model: "claude-haiku-5-5" }, ai, models)).toBe(
    "Haiku 5.5",
  );
  expect(modelOf(null, ai, models)).toBe("");
});
