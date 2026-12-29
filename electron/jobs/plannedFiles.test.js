/**
 * plannedFiles.test.js — whose list a planned-files check goes by: the
 * Planner's, plus what you said yes to, never the bot's own.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  plansBefore,
  answeredIn,
  agreedFiles,
  planFor,
} = require("./plannedFiles");
const { answersInJob } = require("./answersInJob");

const TAB = "src/PermissionsTab.js";
const MODAL = "src/sections/GrantManuallyModal.js";
const step = (botId, handoff, more = {}) => ({
  botId,
  botName: botId,
  status: "done",
  handoff,
  ...more,
});
const asked = (question, answer) => ({
  tasks: [
    {
      history: [
        { by: "dash", status: "needs-you", ask: question },
        { by: "you", status: "answer", summary: answer },
      ],
    },
  ],
});
const Q = "Can GrantManuallyModal.js be added to the plan?";

describe("plansBefore", () => {
  it("is what was handed on before the bot's first step, newest first", () => {
    const job = {
      steps: [
        step("Planner", { files: [TAB] }),
        step("Tickets", { summary: "Moved" }),
        step("Coder", { files: [TAB, MODAL] }),
        step("Tester", { files: [TAB, MODAL] }), // passes the Coder's on
        step("Coder", null, { status: "checking" }),
      ],
    };
    assert.deepEqual(
      plansBefore(job, "Coder").map((p) => p.from),
      ["Tickets", "Planner"],
    );
  });
});

describe("planFor", () => {
  const plans = [
    { from: "Tickets", handoff: { summary: "Moved" } },
    { from: "Planner", handoff: { files: [TAB], tests: ["src/a.test.js"] } },
  ];
  const own = { files: [TAB, MODAL] };

  it("is the newest one that names files; the bot's own list adds nothing", () => {
    const p = planFor({ plans, own, answered: [] });
    assert.equal(p.from, "Planner");
    assert.deepEqual(p.handoff.files, [TAB]);
    assert.deepEqual(p.agreed, []);
  });

  it("adds a file it asked you for by name, once you said yes", () => {
    const answered = answeredIn([asked(Q, "yes")]);
    const p = planFor({ plans, own, answered });
    assert.deepEqual(p.handoff.files, [TAB, MODAL]);
    assert.deepEqual(p.agreed, [MODAL]);
  });

  it("doesn't when you said no, or it asked about something else", () => {
    for (const goal of [
      asked(Q, "No, leave it"),
      asked(Q, "don't"),
      asked("Which name do you want?", "yes"),
      { tasks: [{ history: [{ by: "dash", ask: Q }] }] }, // not answered
    ]) {
      const p = planFor({ plans, own, answered: answeredIn([goal]) });
      assert.deepEqual(p.agreed, []);
    }
  });

  it("is null when nobody before it named files", () => {
    assert.equal(planFor({ plans: [plans[0]], own }), null);
  });
});

describe("agreedFiles", () => {
  it("needs the path when two files share a name", () => {
    const paths = ["src/a/index.js", "src/b/index.js"];
    const yes = (question) => [{ question, answer: "ok" }];
    assert.deepEqual(agreedFiles(paths, yes("Change index.js too?")), []);
    assert.deepEqual(agreedFiles(paths, yes("Change `src/b/index.js`?")), [
      "src/b/index.js",
    ]);
  });

  it("isn't fooled by a name inside another", () => {
    const yes = [
      { question: "Change MyModal.js.map and Tab.jsx?", answer: "y" },
    ];
    assert.deepEqual(agreedFiles(["src/Modal.js", "src/Tab.js"], yes), []);
  });
});

describe("answersInJob", () => {
  it("reads every round of that bot, earlier tries too", () => {
    const store = { getGoal: (id) => (id === "g2" ? null : asked(id, "yes")) };
    const job = {
      tries: [{ steps: [step("Coder", {}, { goalId: "g1" })] }],
      steps: [
        step("Coder", {}, { goalId: "g2" }),
        step("Tester", {}, { goalId: "g3" }),
        step("Coder", {}, { reused: { goalId: "g4" } }),
      ],
    };
    assert.deepEqual(
      answersInJob(job, "Coder", store).map((a) => a.question),
      ["g1", "g4"],
    );
  });
});
