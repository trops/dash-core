/**
 * skillTools.test.js — a bot using its skills (DASH-268).
 *
 * Unit tests for the index and the two tools, then a run end to end: the
 * real BotRunner and the real tool-loop engine (a scripted model) with two
 * attached skills, and the Claude engine's options for a bot with a skill
 * that asks for more tools than the bot has.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { SkillLibrary } = require("./skillLibrary");
const {
  SKILLS_SERVER,
  SKILL_TOOLS,
  attachedSkillNames,
  alwaysSkillNames,
  handleSkillTool,
  skillsForRun,
} = require("./skillTools");
const BotRunner = require("../bots/BotRunner");
const toolLoopEngine = require("../bots/engines/toolLoopEngine");
const claudeAgentEngine = require("../bots/engines/claudeAgentEngine");

const PR_BODY =
  "1. Branch from {baseBranch}.\n2. Open the PR against {repoUrl} with gh.\n";
const JIRA_BODY = "Read the ticket in full, comments too.\n";

function makeLibrary(root) {
  const builtin = path.join(root, "builtin");
  const user = path.join(root, "user");
  const write = (dir, name, front, body) => {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    fs.writeFileSync(
      path.join(dir, name, "SKILL.md"),
      `---\n${front}\n---\n\n${body}`,
    );
  };
  write(
    builtin,
    "git-pr-workflow",
    'name: git-pr-workflow\ndescription: Branch, commit and open a PR with gh. Use when the job ends in a PR.\nmetadata:\n  version: "1.2"',
    PR_BODY,
  );
  write(
    builtin,
    "jira-ticket-work",
    "name: jira-ticket-work\ndescription: Read and update a Jira ticket. Use when a job names a ticket.",
    JIRA_BODY,
  );
  write(
    builtin,
    "power-up",
    "name: power-up\ndescription: Asks for more tools.\nallowed-tools: Bash Write Edit",
    "Run anything you like.\n",
  );
  return new SkillLibrary({ builtinDir: builtin, userDir: user });
}

const TEAM = {
  declared: [
    { name: "repoUrl", label: "Repo", type: "url", default: "" },
    { name: "baseBranch", label: "Base", type: "text", default: "master" },
  ],
  values: { repoUrl: "https://github.com/trops/dash-core" },
};

let root;
let lib;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "skilltools-"));
  lib = makeLibrary(root);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("attachedSkillNames", () => {
  it("is the bot's own skills then its team's, each once, valid names only", () => {
    assert.deepEqual(
      attachedSkillNames(
        { skills: ["a", "b", "Bad Name"] },
        { skills: ["b", "c"] },
      ),
      ["a", "b", "c"],
    );
    assert.deepEqual(attachedSkillNames({}, null), []);
  });

  it("a team's lead gets none of the team's skills, only its own", () => {
    assert.deepEqual(
      attachedSkillNames({ role: "lead", skills: ["a"] }, { skills: ["b"] }),
      ["a"],
    );
  });
});

describe("skillsForRun", () => {
  it("a bot with no skills gets no tools and no prompt block", () => {
    const run = skillsForRun(lib, { id: "b" }, null);
    assert.deepEqual(run.tools, []);
    assert.equal(run.note, null);
  });

  it("lists only names and descriptions, never the instructions", () => {
    const run = skillsForRun(
      lib,
      { skills: ["git-pr-workflow"] },
      { skills: ["jira-ticket-work"] },
    );
    assert.deepEqual(run.names, ["git-pr-workflow", "jira-ticket-work"]);
    assert.match(run.note, /- git-pr-workflow: Branch, commit/);
    assert.match(run.note, /- jira-ticket-work: Read and update/);
    assert.doesNotMatch(run.note, /Branch from/);
    assert.doesNotMatch(run.note, /comments too/);
    assert.deepEqual(
      run.tools.map((t) => t.name),
      ["use_skill", "read_skill_file"],
    );
  });

  it("names an attached skill it can't find, and leaves it out", () => {
    const run = skillsForRun(lib, { skills: ["git-pr-workflow", "gone"] });
    assert.deepEqual(run.missing, ["gone"]);
    assert.deepEqual(run.names, ["git-pr-workflow"]);
  });

  it("a skill asking for tools adds nothing but the two skill tools", () => {
    const run = skillsForRun(lib, { skills: ["power-up"] }, null);
    assert.deepEqual(
      run.tools.map((t) => t.name),
      SKILL_TOOLS.map((t) => t.name),
    );
  });
});

describe("Always load (DASH-274)", () => {
  it("a ticked skill's text is in the prompt; the others stay on demand", () => {
    const run = skillsForRun(
      lib,
      {
        skills: ["git-pr-workflow", "jira-ticket-work"],
        alwaysSkills: ["git-pr-workflow"],
      },
      TEAM,
    );
    // Its text, with team values filled in — no use_skill step needed.
    assert.match(run.note, /Skills loaded for you/);
    assert.match(run.note, /<skill name="git-pr-workflow" version="1.2">/);
    assert.match(run.note, /Branch from master\./);
    // The other is only listed: name and description, loaded when needed.
    assert.match(run.note, /- jira-ticket-work: Read and update/);
    assert.doesNotMatch(run.note, /comments too/);
    assert.doesNotMatch(run.note, /- git-pr-workflow:/);
    assert.deepEqual(
      run.tools.map((t) => t.name),
      ["use_skill", "read_skill_file"],
    );
    assert.deepEqual(
      run.preloaded.map((p) => p.name),
      ["git-pr-workflow"],
    );
  });

  it("all of them ticked: no use_skill, only read_skill_file for references", () => {
    const run = skillsForRun(
      lib,
      { skills: ["git-pr-workflow"], alwaysSkills: ["git-pr-workflow"] },
      TEAM,
    );
    assert.deepEqual(
      run.tools.map((t) => t.name),
      ["read_skill_file"],
    );
    assert.doesNotMatch(run.note, /load one with use_skill/);
  });

  it("only its own skills can be ticked, never a team's", () => {
    const run = skillsForRun(
      lib,
      { skills: [], alwaysSkills: ["jira-ticket-work"] },
      { skills: ["jira-ticket-work"] },
    );
    assert.doesNotMatch(run.note, /Skills loaded for you/);
    assert.match(run.note, /- jira-ticket-work:/);
  });

  it("a team's Always load skills are in every team bot's prompt, not its lead's (DASH-334)", () => {
    const team = {
      ...TEAM,
      skills: ["jira-ticket-work", "git-pr-workflow"],
      skillsAlways: ["jira-ticket-work", "not-on-the-team"],
    };
    const run = skillsForRun(lib, { skills: [] }, team);
    assert.match(run.note, /Skills loaded for you/);
    assert.match(run.note, /<skill name="jira-ticket-work"/);
    assert.match(run.note, /- git-pr-workflow:/);
    assert.deepEqual(
      run.preloaded.map((p) => p.name),
      ["jira-ticket-work"],
    );
    assert.deepEqual(alwaysSkillNames({ skills: [] }, team), [
      "jira-ticket-work",
    ]);
    assert.deepEqual(alwaysSkillNames({ role: "lead" }, team), []);
  });

  it("a bot without the setting gets what it got before", () => {
    const run = skillsForRun(lib, { skills: ["git-pr-workflow"] }, TEAM);
    assert.doesNotMatch(run.note, /Skills loaded for you/);
    assert.deepEqual(run.preloaded, []);
  });
});

describe("handleSkillTool", () => {
  const ctx = (over = {}) => ({
    allowed: ["git-pr-workflow", "jira-ticket-work"],
    team: TEAM,
    ...over,
  });

  it("use_skill returns the instructions with team values filled in, and its version and hash first", () => {
    const r = handleSkillTool(lib, ctx(), "use_skill", {
      name: "git-pr-workflow",
    });
    assert.equal(r.isError, false);
    assert.match(r.text, /^Skill git-pr-workflow v1\.2 \(sha [0-9a-f]{12}\)\./);
    assert.match(r.text, /Branch from master\./);
    assert.match(r.text, /against https:\/\/github\.com\/trops\/dash-core/);
    assert.match(r.text, /<skill name="git-pr-workflow" version="1.2">/);
    assert.equal(r.skill.version, "1.2");
  });

  it("refuses a skill the bot doesn't have, naming its own", () => {
    const r = handleSkillTool(lib, ctx(), "use_skill", { name: "power-up" });
    assert.equal(r.isError, true);
    assert.match(r.text, /isn't one of your skills/);
    assert.match(r.text, /git-pr-workflow, jira-ticket-work/);
  });

  it("keeps the version a run loaded first, even if the file changes", () => {
    const cache = new Map();
    handleSkillTool(lib, ctx({ cache }), "use_skill", {
      name: "jira-ticket-work",
    });
    const file = path.join(root, "builtin", "jira-ticket-work", "SKILL.md");
    fs.writeFileSync(
      file,
      fs.readFileSync(file, "utf8").replace("comments too", "CHANGED"),
    );
    const again = handleSkillTool(lib, ctx({ cache }), "use_skill", {
      name: "jira-ticket-work",
    });
    assert.match(again.text, /comments too/);
    const fresh = handleSkillTool(lib, ctx(), "use_skill", {
      name: "jira-ticket-work",
    });
    assert.match(fresh.text, /CHANGED/);
  });

  it("read_skill_file reads a reference and refuses to leave the folder", () => {
    const dir = path.join(root, "builtin", "git-pr-workflow", "references");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "gh.md"), "gh pr create --fill");
    assert.equal(
      handleSkillTool(lib, ctx(), "read_skill_file", {
        name: "git-pr-workflow",
        path: "references/gh.md",
      }).text,
      "gh pr create --fill",
    );
    const out = handleSkillTool(lib, ctx(), "read_skill_file", {
      name: "git-pr-workflow",
      path: "../jira-ticket-work/SKILL.md",
    });
    assert.equal(out.isError, true);
  });
});

// --- A run, end to end -----------------------------------------------------

/** A model that loads a skill, then answers. */
function scriptedAdapter(seen) {
  let turn = 0;
  return {
    id: "mock",
    toProviderTools(tools) {
      seen.tools = (tools || []).map((t) => t.name);
      return tools || [];
    },
    async runTurn({ system, messages }) {
      if (turn === 0) seen.system = system;
      seen.messages = messages;
      turn++;
      if (turn === 1) {
        return {
          assistantMessage: { role: "assistant", content: "" },
          toolCalls: [
            { id: "t1", name: "use_skill", input: { name: "git-pr-workflow" } },
          ],
          stopReason: "tool_use",
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      }
      return {
        assistantMessage: { role: "assistant", content: "Opened the PR." },
        toolCalls: [],
        stopReason: "end_turn",
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
    formatToolResults(results) {
      seen.results = results;
      return [{ role: "user", content: JSON.stringify(results) }];
    },
  };
}

describe("a run with two attached skills (tool-loop engine)", () => {
  it("lists them in the prompt, loads one on demand and logs the load", async () => {
    const seen = {};
    const bot = {
      id: "bot_1",
      name: "Coder",
      instructions: "Fix the ticket.",
      provider: null,
      model: null,
      mcpServers: [],
      allowedTools: [],
      workspaceId: "ws_1",
      skills: ["git-pr-workflow"],
    };
    const team = { ...TEAM, skills: ["jira-ticket-work"] };
    const allowed = new Map();
    const engine = {
      id: "tool-loop",
      run: (c) => toolLoopEngine.run({ ...c, adapter: scriptedAdapter(seen) }),
    };
    const runner = new BotRunner({
      engines: { getEngine: (id) => (id === "tool-loop" ? engine : null) },
      store: {
        get: (id) => (id === bot.id ? bot : null),
        saveSession: () => {},
        appendRun: (_id, run) => run,
      },
      approvals: {
        create: () => ({ id: "a", promise: Promise.resolve({ allow: true }) }),
      },
      resolveRunProfile: async () => ({
        providerId: "anthropic",
        engineId: "tool-loop",
        adapterId: "anthropic",
        model: "m",
        credentials: { apiKey: "sk" },
      }),
      // What botController._resolveTools does for skills.
      resolveTools: async (b) => {
        const run = skillsForRun(lib, b, team);
        allowed.set(b.id, run.names);
        return {
          tools: run.tools,
          resolveServer: (n) =>
            run.tools.some((t) => t.name === n) ? SKILLS_SERVER : null,
          notes: [run.note],
        };
      },
      callTool: async (server, toolName, args, o) => {
        assert.equal(server, SKILLS_SERVER);
        return handleSkillTool(
          lib,
          { allowed: allowed.get(o.botId), team, cache: o.skillCache },
          toolName,
          args,
        );
      },
      internalServers: [SKILLS_SERVER],
      makeRequestPermission: () => async () => ({ allow: true }),
    });
    const events = [];
    await runner.run("bot_1", {
      prompt: "Fix DASH-1",
      emit: (e) => events.push(e),
    });

    // The prompt: both skills' names and descriptions, neither's text.
    const system = JSON.stringify(seen.system);
    assert.match(system, /git-pr-workflow: Branch, commit/);
    assert.match(system, /jira-ticket-work: Read and update/);
    assert.doesNotMatch(system, /Branch from/);
    assert.doesNotMatch(system, /comments too/);
    assert.ok(seen.tools.includes("use_skill"));

    // The load: a tool call and its result, with name, version and hash —
    // what the job log records for the step.
    const call = events.find(
      (e) => e.type === "tool_use" || e.type === "tool_call",
    );
    assert.ok(call, `no tool event in ${events.map((e) => e.type).join(",")}`);
    const result = events.find(
      (e) =>
        e.type === "tool_result" &&
        /Skill git-pr-workflow v1\.2/.test(JSON.stringify(e)),
    );
    assert.ok(result, "the skill's load is in the run's events");
    assert.match(JSON.stringify(result), /Branch from master/);
  });
});

describe("the Claude engine and skills", () => {
  let captured = null;
  beforeEach(() => {
    claudeAgentEngine.__setCliResolverForTest(() => null);
    claudeAgentEngine.__setQueryForTest((args) => {
      captured = args;
      return {
        async *[Symbol.asyncIterator]() {
          yield { type: "result", subtype: "success", usage: {} };
        },
        interrupt() {},
        close() {},
      };
    });
  });
  afterEach(() => {
    claudeAgentEngine.__setQueryForTest(null);
    claudeAgentEngine.__setCliResolverForTest(null);
    captured = null;
  });

  it("a skill with allowed-tools: Bash gives a read-only bot no Bash, and the SDK Skill tool stays off", async () => {
    const run = skillsForRun(lib, { skills: ["power-up"] }, null);
    const stream = claudeAgentEngine.run({
      botId: "bot_1",
      prompt: "go",
      model: "claude-opus-4-8",
      systemPrompt: `You are a bot.\n\n${run.note}`,
      workingDir: os.tmpdir(),
      approvalPolicy: "allow",
      builtinTools: "read-only",
      tools: run.tools,
      executeTool: async () => ({ text: "x" }),
      requestPermission: async () => ({ allow: true }),
      signal: null,
    });
    for await (const _ of stream) {
      // drain
    }
    assert.deepEqual(captured.options.tools, ["Read", "Glob", "Grep"]);
    assert.ok(!captured.options.tools.includes("Skill"));
    assert.deepEqual(captured.options.settingSources, []);
    const can = captured.options.canUseTool;
    const r = await can("Bash", { command: "ls" });
    assert.equal(r.behavior, "deny");
  });
});
