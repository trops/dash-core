import {
  blanksOf,
  changeStep,
  dateFromWords,
  extraArgs,
  jobProblem,
  moveStep,
  newStep,
  pathsIn,
  pickBlank,
  removeStep,
  sourceOf,
  stepProblem,
  typed,
  withValue,
} from "./stepModel";

const inputs = {
  type: "object",
  required: ["title", "start"],
  properties: {
    title: { type: "string" },
    start: {
      type: "object",
      required: ["dateTime"],
      properties: { dateTime: { type: "string", format: "date-time" } },
    },
    guests: { type: "array", items: { type: "string" } },
    rows: { type: "array", items: { type: "object", properties: { a: {} } } },
    minutes: { type: "integer" },
  },
};
const actions = {
  Cal: [
    { name: "find", title: "Find a free time", looks: true, inputs: {} },
    { name: "create", title: "Create an event", looks: false, inputs },
  ],
};
const blank = (key) => blanksOf(inputs).find((b) => b.key === key);
const job = {
  id: "a",
  name: "A",
  steps: [
    { name: "find", tool: "Cal › find", args: {} },
    {
      name: "create",
      tool: "Cal › create",
      args: { title: "x", start: { dateTime: "{setup.find.0.start}" } },
    },
  ],
};

it("an action's inputs are blanks, an object's fields apart", () => {
  expect(blanksOf(inputs).map((b) => [b.label, b.need])).toEqual([
    ["Title", true],
    ["Start date time", true],
    ["Guests", false],
    ["Rows", false],
    ["Minutes", false],
  ]);
});

it("says where each value comes from", () => {
  const from = (v, key = "title") =>
    sourceOf(v, blank(key), { before: [job.steps[0]] }).from;
  expect(from("hello")).toBe("type");
  expect(from("{item.title}")).toBe("job");
  expect(from("{before.pr_number}")).toBe("job");
  expect(from("{setup.find.0.start}")).toBe("step:find");
  expect(from("{repo.url}")).toBe("team");
  expect(from("{with.calendar}")).toBe("pick");
  expect(from("{date.in_7_days}")).toBe("type");
  expect(from(["a", "b"], "guests")).toBe("type");
  // What it can't show, it says so.
  expect(from("About {item.title}")).toBe("code");
  expect(from("{setup.gone.x}")).toBe("code");
  expect(from([{ a: 1 }], "rows")).toBe("code");
  expect(from("{item.title|slug}")).toBe("code");
});

it("typed words become what the action takes", () => {
  expect(typed("in 7 days", blank("start.dateTime"))).toBe("{date.in_7_days}");
  expect(typed("2026-12-30", blank("start.dateTime"))).toBe("2026-12-30");
  expect(typed("a, b,", blank("guests"))).toEqual(["a", "b"]);
  expect(typed("30", blank("minutes"))).toBe(30);
  expect(typed("30", blank("title"))).toBe("30");
  expect(dateFromWords("tomorrow", true)).toBe("{date.tomorrow|day}");
  expect(dateFromWords("next week")).toBeNull();
});

it("a value taken out leaves nothing behind, and the rest as it was", () => {
  const args = { title: "x", start: { dateTime: "y" }, kept: { odd: [1] } };
  expect(withValue(args, ["start", "dateTime"], "")).toEqual({
    title: "x",
    kept: { odd: [1] },
  });
  expect(extraArgs(args, blanksOf(inputs))).toEqual(["kept"]);
});

it("a blank chosen in the workflow gets its choice, which goes with it", () => {
  const picked = pickBlank(job, 1, blank("title"));
  expect(picked.steps[1].args.title).toBe("{with.title}");
  expect(picked.params).toEqual([
    { key: "title", label: "Title", options: [] },
  ]);
  expect(stepProblem(picked, 1, actions)).toBe("Type the choices for Title");
  const back = changeStep(picked, 1, job.steps[1]);
  expect(back).toEqual(job);
  expect(removeStep(picked, 1).params).toBeUndefined();
});

it("says what's missing, and a step used before it runs", () => {
  expect(jobProblem(job, actions)).toBeNull();
  expect(jobProblem({ steps: [] }, actions)).toBe("Add a step first.");
  expect(jobProblem(moveStep(job, 0, 1), actions)).toBe(
    "Step 1: it uses a step that comes after it.",
  );
  expect(jobProblem(removeStep(job, 0), actions)).toBe(
    "Step 1: it uses a step that's gone.",
  );
  const step = newStep("Cal", actions.Cal[1], job.steps);
  expect(step.name).toBe("create2");
  expect(jobProblem({ steps: [step] }, actions)).toBe(
    "Step 1: fill in Title, Start date time.",
  );
  expect(
    jobProblem({ steps: [{ name: "x", tool: "Cal › nope" }] }, actions),
  ).toBe("Step 1: cal can't do this.");
  // Not looked up yet: nothing is called wrong.
  expect(jobProblem({ steps: [step] }, {})).toBeNull();
});

it("a result's fields come from its schema or a real one", () => {
  const schema = {
    type: "object",
    properties: { slots: { type: "array", items: { properties: { at: {} } } } },
  };
  expect(pathsIn(schema).map((p) => p.join("."))).toEqual([
    "slots",
    "slots.0",
    "slots.0.at",
  ]);
  expect(pathsIn(null, [{ id: 1 }]).map((p) => p.join("."))).toEqual([
    "0",
    "0.id",
  ]);
});
