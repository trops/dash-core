/**
 * programBot.test.js — a bot set to "None: run a program" (DASH-221): it
 * runs a @trops/dash-check program instead of a model, through the same
 * runner, log and checks as any bot.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  defineProgram,
  registerProgram,
} = require("@trops/dash-check/programs");
const BotRunner = require("./BotRunner");
const programEngine = require("./engines/programEngine");
const { getEngine } = require("./engines");
const { validateBotDefinition, withDefaults } = require("./botSchema");
const {
  stepError,
  runsProgram,
  programChoices,
  withProgramDefaults,
  expandPaths,
} = require("./programBot");
const { withTeamValues } = require("./teamValues");
const { classifyError } = require("./retryPolicy");
const { __setLoginLookupForTest } = require("./runEnv");

const EXPLAINED = {
  label: "Echo",
  summary: "Hands on what it was handed, for tests.",
  does: "Reads the handoff and hands it on with a note.",
  needs: "The bot before's handoff.",
  handsOn: "Everything it was handed, plus echoed: true.",
  stopsWhen: "The handoff asks it to stop.",
};

registerProgram(
  defineProgram({
    ...EXPLAINED,
    id: "test-echo",
    params: {
      note: {
        type: "text",
        label: "Note",
        default: "",
        description: "A note to add to the handoff",
      },
    },
    async run(ctx, { note }, io) {
      io.say(`Got ${ctx.item && ctx.item.id}.`);
      if (ctx.handoff && ctx.handoff.stopMe)
        return { stop: "Asked to stop: nothing to do." };
      if (ctx.handoff && ctx.handoff.askTool) {
        const issue = await ctx.tool("jira", "getJiraIssue", {
          issueIdOrKey: "DASH-1",
        });
        io.say(`Read ${issue.key}.`);
      }
      return {
        summary: "Echoed",
        handoff: { ...ctx.handoff, echoed: true, note },
      };
    },
  }),
);

async function drain(gen) {
  const out = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe("the program engine", () => {
  it("is registered", () => {
    assert.equal(getEngine("program"), programEngine);
  });

  it("streams the program's lines, then its handoff, then done", async () => {
    const events = await drain(
      programEngine.run({
        step: { use: "test-echo", with: { note: "hi" } },
        handedOn: {
          item: { id: "DASH-7" },
          handoff: { status: "ok", body: "Fix it", repo: "dash-core" },
        },
        requestPermission: async () => ({ allow: true }),
        executeTool: async () => ({ text: "{}" }),
      }),
    );
    assert.deepEqual(
      events.map((e) => e.type),
      ["text", "text", "done"],
    );
    assert.equal(events[0].text, "Got DASH-7.\n");
    const json = JSON.parse(
      events[1].text.split("```json\n")[1].split("\n```")[0],
    );
    assert.deepEqual(json, {
      status: "ok",
      body: "Fix it",
      repo: "dash-core",
      echoed: true,
      note: "hi",
      summary: "Echoed",
    });
  });

  it("calls a provider's tool through the bot's gate, and shows it on the log", async () => {
    const asked = [];
    const events = await drain(
      programEngine.run({
        step: { use: "test-echo" },
        handedOn: { item: { id: "DASH-7" }, handoff: { askTool: true } },
        requestPermission: async (name, input) => {
          asked.push([name, input]);
          return { allow: true };
        },
        executeTool: async () => ({ text: JSON.stringify({ key: "DASH-1" }) }),
      }),
    );
    assert.deepEqual(asked, [["getJiraIssue", { issueIdOrKey: "DASH-1" }]]);
    assert.deepEqual(
      events.map((e) => e.type),
      ["text", "tool_call", "tool_result", "text", "text", "done"],
    );
    assert.equal(events[3].text, "Read DASH-1.\n");
  });

  it("a refused tool stops the job with the reason", async () => {
    const events = await drain(
      programEngine.run({
        step: { use: "test-echo" },
        handedOn: { handoff: { askTool: true } },
        requestPermission: async () => ({
          allow: false,
          reason: "not one of its tools",
        }),
        executeTool: async () => assert.fail("never runs"),
      }),
    );
    const last = events[events.length - 1];
    assert.equal(last.type, "error");
    assert.equal(last.code, "PROGRAM_STOPPED");
    assert.match(
      last.message,
      /^Echo couldn't finish: jira\.getJiraIssue wasn't allowed: not one of its tools/,
    );
  });

  it("a program's stop ends the run with its one sentence, never retried", async () => {
    const events = await drain(
      programEngine.run({
        step: { use: "test-echo" },
        handedOn: { handoff: { stopMe: true } },
      }),
    );
    const last = events[events.length - 1];
    assert.deepEqual(last, {
      type: "error",
      message: "Asked to stop: nothing to do.",
      code: "PROGRAM_STOPPED",
    });
    assert.equal(classifyError(last).transient, false);
  });

  it("no program picked, or an unknown one, says so", async () => {
    const none = await drain(programEngine.run({ step: {} }));
    assert.match(none[0].message, /none is picked/);
    const unknown = await drain(programEngine.run({ step: { use: "nope" } }));
    assert.match(unknown[0].message, /There's no program "nope"/);
  });
});

describe("a program bot in the runner", () => {
  function runnerFor(bot) {
    const runs = [];
    const runner = new BotRunner({
      engines: { getEngine },
      store: {
        get: () => bot,
        saveSession: () => {},
        appendRun: (id, run) => {
          runs.push(run);
          return run;
        },
      },
      approvals: {
        create: () => ({ id: "a", promise: Promise.resolve({ allow: true }) }),
      },
      resolveRunProfile: async () => ({
        providerId: null,
        engineId: "program",
        model: null,
        credentials: {},
        instructions: "",
      }),
      resolveTools: async () => ({ tools: [], resolveServer: () => "jira" }),
      callTool: async () => ({ text: "{}" }),
      makeRequestPermission: () => async () => ({ allow: true }),
    });
    return { runner, runs };
  }

  const bot = withDefaults({
    id: "bot_p",
    name: "Echo",
    workspaceId: "ws",
    instructions: "",
    step: { use: "test-echo", with: { note: "n" } },
  });

  it("completes with the handoff as its answer, given the job it was handed", async () => {
    const { runner, runs } = runnerFor(bot);
    const record = await runner.run("bot_p", {
      prompt: "Ticket Bot handed you this job.",
      teamContext: { item: { id: "DASH-9", title: "x" } },
      handedOn: {
        from: "Ticket Bot",
        handoff: { status: "ok", acceptance: ["a"] },
      },
    });
    assert.equal(record.status, "completed", record.error);
    assert.match(record.output, /Got DASH-9\./);
    assert.match(record.output, /"acceptance": \[\n\s+"a"\n\s+\]/);
    assert.match(record.output, /"echoed": true/);
    assert.equal(runs.length, 1);
  });

  it("fails with the program's reason, after one attempt", async () => {
    const { runner } = runnerFor(bot);
    const record = await runner.run("bot_p", {
      handedOn: { handoff: { stopMe: true } },
    });
    assert.equal(record.status, "failed");
    assert.match(String(record.error), /Asked to stop: nothing to do\./);
  });
});

describe("saving a program bot", () => {
  const base = { name: "Repo Check", instructions: "", projects: [] };

  it("needs no instructions, and a known program with its own settings", () => {
    assert.deepEqual(
      validateBotDefinition(
        withDefaults({
          ...base,
          step: { use: "repo-check", with: { root: "{workRoot}/_repos" } },
        }),
      ).errors,
      [],
    );
    assert.ok(
      validateBotDefinition(withDefaults({ ...base })).errors.includes(
        "instructions are required",
      ),
    );
  });

  it("refuses an unknown program, a setting it doesn't have, and a bad value, in plain words", () => {
    assert.match(
      stepError({ use: "nope" }),
      /There's no program "nope"\. The programs are: .*Repo Check \(repo-check\)/,
    );
    assert.equal(
      stepError({ use: "repo-check", with: { color: "red" } }),
      'Repo Check has no setting "color" (it has root, baseline, minLevel, stopOnDrop)',
    );
    assert.equal(
      stepError({ use: "repo-check", with: { color: "{x}" } }),
      'Repo Check has no setting "color" (it has root, baseline, minLevel, stopOnDrop)',
    );
    assert.equal(
      stepError({ use: "repo-check", with: { baseline: "sometimes" } }),
      'Repo Check: Run the tests (baseline) must be one of picked, all, none: got "sometimes"',
    );
    assert.equal(
      stepError({ use: "" }),
      "Pick the program this bot runs (step.use)",
    );
    assert.equal(stepError(null), null);
  });

  it("a team lead can't run a program", () => {
    const errs = validateBotDefinition(
      withDefaults({ ...base, role: "lead", step: { use: "repo-check" } }),
    ).errors;
    assert.ok(
      errs.includes("A team lead talks with you, so it can't run a program"),
    );
  });

  it("lists every program with its explanation for the picker", () => {
    const c = programChoices().find((p) => p.id === "repo-check");
    assert.equal(c.label, "Repo Check");
    for (const k of ["summary", "does", "needs", "handsOn", "stopsWhen"])
      assert.ok(c[k].length > 15, k);
    assert.ok(runsProgram({ step: { use: "repo-check" } }));
    assert.ok(!runsProgram({ step: null }));
  });
});

describe("a program's settings take the team's values", () => {
  it("fills {workRoot} in step.with when it runs", () => {
    const team = {
      declared: [{ name: "workRoot", type: "folder" }],
      values: { workRoot: "/work" },
    };
    const { bot, missing } = withTeamValues(
      {
        name: "R",
        step: { use: "repo-check", with: { root: "{workRoot}/_repos" } },
      },
      team,
    );
    assert.deepEqual(missing, []);
    assert.deepEqual(bot.step, {
      use: "repo-check",
      with: { root: "/work/_repos" },
    });
  });
});

describe("a program's defaults and folders (the Repo Check bot left at its defaults)", () => {
  const team = {
    declared: [{ name: "workRoot", type: "folder" }],
    values: { workRoot: "~/DashFactoryReal" },
  };

  it("fills a default that names a team setting, with ~ made the home folder", () => {
    const { bot, missing } = withTeamValues(
      { name: "R", step: { use: "repo-check", with: {} } },
      team,
      { home: "/Users/me" },
    );
    assert.deepEqual(missing, []);
    assert.equal(bot.step.with.root, "/Users/me/DashFactoryReal/_repos");
    // Defaults with no team setting stay the program's own.
    assert.equal(bot.step.with.minLevel, undefined);
  });

  it("keeps a setting the user gave over the default", () => {
    const s = withProgramDefaults({ use: "repo-check", with: { root: "/x" } });
    assert.equal(s.with.root, "/x");
  });

  it("leaves an AI bot and an unknown program alone", () => {
    assert.equal(withProgramDefaults(null), null);
    const odd = { use: "nope", with: {} };
    assert.equal(withProgramDefaults(odd), odd);
  });

  it("makes ~ in a folder setting the home folder, and only in folders", () => {
    const s = expandPaths(
      { use: "repo-check", with: { root: "~/repos", baseline: "none" } },
      "/Users/me/",
    );
    assert.deepEqual(s.with, { root: "/Users/me/repos", baseline: "none" });
  });

  it("marks the team setting a default uses as used", () => {
    const { namesUsed: usedSettings } = require("./teamValues");
    assert.ok(
      usedSettings({
        name: "R",
        step: { use: "repo-check", with: {} },
      }).includes("workRoot"),
    );
  });
});

describe("a program's commands find the user's tools", () => {
  registerProgram(
    defineProgram({
      ...EXPLAINED,
      id: "test-path",
      params: {},
      async run(ctx) {
        return {
          summary: "Path",
          handoff: { path: ctx.env.PATH, esbuild: ctx.env.ESBUILD_BINARY_PATH },
        };
      },
    }),
  );

  it("runs with the login shell's PATH, without Dash's own variables (Dash from the Dock has no npm)", async () => {
    __setLoginLookupForTest(() => "/Users/me/.nvm/versions/node/v20/bin");
    const saved = process.env.ESBUILD_BINARY_PATH;
    process.env.ESBUILD_BINARY_PATH = "/Applications/Dash.app/esbuild";
    try {
      const events = await drain(
        programEngine.run({ step: { use: "test-path" }, handedOn: {} }),
      );
      const text = events
        .filter((e) => e.type === "text")
        .map((e) => e.text)
        .join("");
      const handoff = JSON.parse(text.match(/```json\n([\s\S]*?)\n```/)[1]);
      assert.ok(
        handoff.path.startsWith("/Users/me/.nvm/versions/node/v20/bin:"),
        handoff.path,
      );
      assert.equal(handoff.esbuild, undefined);
    } finally {
      __setLoginLookupForTest(null);
      if (saved === undefined) delete process.env.ESBUILD_BINARY_PATH;
      else process.env.ESBUILD_BINARY_PATH = saved;
    }
  });
});
