/**
 * stepBuilderController.js — making a No AI bot (bot-teams TEAM-018
 * AC38–AC40), the main process's side: what a connection can do, the Dash
 * Lead writing the steps once from the user's words, and trying a job.
 *
 * Built on botController. `registerStepBuilderHandlers` wires the IPC
 * channels; botSkillMethods.setupSkillIpc calls it, so dash-electron needs
 * no change.
 */
"use strict";

const {
  STEP_BUILDER_ACTIONS,
  STEP_BUILDER_DRAFT,
  STEP_BUILDER_TEST,
} = require("../events/stepBuilderEvents");
const { actionsOf, onlyLooks } = require("../bots/stepActions");
const {
  draftPrompt,
  jobProblem,
  parseDraft,
  usedBy,
} = require("../bots/stepDraft");
const { testJob } = require("../bots/stepTest");
const { callWithRetry } = require("../bots/stepRetry");
const { runStepCommand } = require("../bots/stepCommand");
const { runEnv } = require("../bots/runEnv");
const { expandHome } = require("../bots/botSteps");
const { githubRepoOf } = require("../bots/teamStepValues");

const TRIES = 2;
// The files server's own look-up of what it may touch.
const FOLDERS = "list_allowed_directories";
const said = (e, or) => (e && e.message) || or;

/** The team's settings a step can use: [{ name: "repo.url", label }]. */
function settingsFor(team) {
  const list = (team && Array.isArray(team.declared) && team.declared) || [];
  return list.flatMap((s) => {
    if (!s || !s.name) return [];
    if (s.type !== "table") return [{ name: s.name, label: s.label || s.name }];
    const cols = (s.columns || []).map((c) => ({
      name: `${s.name}.${c.name}`,
      label: c.label || c.name,
    }));
    const rows = ((team && team.values) || {})[s.name] || [];
    const github = rows.some((r) =>
      Object.values(r || {}).some((v) => githubRepoOf(v)),
    );
    const own = github
      ? [
          { name: `${s.name}.owner`, label: "The repo's owner on GitHub" },
          { name: `${s.name}.name`, label: "The repo's name on GitHub" },
        ]
      : [];
    // A column of that name wins, as in a job.
    return [
      ...cols,
      ...own.filter((o) => !cols.some((c) => c.name === o.name)),
    ];
  });
}

function createStepBuilder(bots) {
  /** The user's connections with tools, never their keys. */
  const connections = () => {
    const live = bots._connectedServers ? bots._connectedServers() : [];
    return bots
      ._providerList()
      .filter((p) => p && p.name && p.providerClass === "mcp")
      .map((p) => {
        const on = live.find((s) => s.serverName === p.name && !s.workspaceId);
        const allowed = Array.isArray(p.allowedTools) ? p.allowedTools : null;
        const names = allowed || p.toolNames || null;
        return {
          name: p.name,
          type: p.type || null,
          ...(names ? { names } : {}),
          ...(on ? { actions: actionsOf(on.tools, allowed) } : {}),
        };
      });
  };

  /** A connection running, with its tools. Throws why it isn't. */
  const open = async (name) => {
    if (!connections().some((c) => c.name === name)) {
      throw new Error(`There's no connection named "${name}".`);
    }
    return bots._messageServer(name);
  };

  /**
   * The folders a files connection may use, so nobody is asked for a path
   * Dash can look up. What can't be read is left out.
   */
  const withFolders = async (c) => {
    const files =
      (c.names || (c.actions || []).map((a) => a.name)).includes(FOLDERS) ||
      /filesystem/i.test(c.type || "");
    if (!files) return c;
    try {
      const r = await bots._useConnection(c.name, FOLDERS, {});
      const folders = r.isError
        ? []
        : String(r.text || "")
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => /^(\/|~|[A-Za-z]:\\)/.test(l));
      return folders.length ? { ...c, folders: folders.join(", ") } : c;
    } catch (_e) {
      return c;
    }
  };

  const withActions = async (name) => {
    const { tools, allowed } = await open(name);
    return { name, actions: actionsOf(tools, allowed) };
  };

  return {
    /** What a connection can do: { actions } or { error }. */
    async actions(name) {
      try {
        return { actions: (await withActions(String(name || ""))).actions };
      } catch (e) {
        return { error: said(e, `${name} didn't start.`) };
      }
    },

    /** Describe it: written once, and checked before anyone reads it. */
    async draft({
      ask,
      changes = [],
      current = null,
      workspaceId = null,
    } = {}) {
      if (!String(ask || "").trim()) {
        return { error: "Say what the bot should do." };
      }
      const { dashTeamBot } = require("../bots/dashTeam");
      const lead = dashTeamBot(
        bots._store ? bots._store.list() : [],
        "dashlead",
      );
      if (!lead) return { error: "The Dash team isn't set up." };
      const settings = settingsFor(
        workspaceId ? bots._store.getTeamSettings(workspaceId) : null,
      );
      let have = await Promise.all(connections().map(withFolders));
      let wrong = null;
      for (let n = 1; n <= TRIES; n++) {
        const record = await bots._run(lead.id, {
          prompt: draftPrompt({
            ask,
            changes,
            current,
            connections: have,
            settings,
            wrong,
          }),
          trigger: "ask",
          via: "step-builder",
          noTools: true,
        });
        if (!record || record.skipped) {
          return {
            error: `The Dash Lead didn't run: ${(record && record.reason) || "unknown reason"}.`,
          };
        }
        if (record.status && record.status !== "completed") {
          return { error: record.error || "The Dash Lead couldn't write it." };
        }
        const got = parseDraft(record.wholeAnswer || record.output);
        if (got.needsAi || got.question) return got;
        if (got.error) {
          wrong = got.error;
          continue;
        }
        // What it used, running, so its steps are held to what each really
        // takes, and a second try is told.
        const used = usedBy(got.draft.job).filter((name) =>
          have.some((c) => c.name === name),
        );
        try {
          const live = await Promise.all(used.map(withActions));
          have = have.map((c) => ({
            ...c,
            ...(live.find((l) => l.name === c.name) || {}),
          }));
        } catch (e) {
          return { error: said(e, "Its connection didn't start.") };
        }
        wrong = jobProblem(got.draft.job, have, settings);
        if (!wrong) {
          return { draft: { ...got.draft, connections: used } };
        }
      }
      return {
        error: `The steps it wrote can't run: ${wrong} Say it another way, or pick the steps yourself.`,
      };
    },

    /** Try a job (stepTest.js): { steps } or { error }. */
    async test({ job, values = {}, steps = [], real = null } = {}) {
      if (!job || !Array.isArray(job.steps) || !job.steps.length) {
        return { error: "It has no steps yet." };
      }
      const looks = new Map();
      try {
        for (const name of usedBy(job)) {
          const { tools } = await open(name);
          for (const t of tools) looks.set(`${name}\n${t.name}`, onlyLooks(t));
        }
        const token = async () =>
          bots._gitTokenFor
            ? bots._gitTokenFor({ mcpServers: usedBy(job) })
            : null;
        return await testJob(
          { job, values, steps, real },
          {
            looks: (p, t) => looks.get(`${p}\n${t}`) === true,
            callTool: (provider, tool, args, changes) =>
              callWithRetry(
                async () => bots._useConnection(provider, tool, args),
                { changes },
              ),
            runCommand: async (command, { cwd, timeoutSec }) => {
              const { gitSignInEnv } = require("../bots/gitSignIn");
              const secret = await token();
              return runStepCommand(command, {
                cwd: expandHome(cwd),
                timeoutSec,
                env: {
                  ...runEnv(process.env),
                  ...(secret ? gitSignInEnv(secret, process.env) : {}),
                },
                secret,
              });
            },
          },
        );
      } catch (e) {
        return { error: said(e, "It couldn't be tried.") };
      }
    },
  };
}

/** Wire the IPC channels: `handle(channel, fn)` is ipcMain.handle. */
function registerStepBuilderHandlers(handle, ctl) {
  const b = createStepBuilder(ctl);
  ctl._stepBuilder = b;
  handle(STEP_BUILDER_ACTIONS, (_e, msg) => b.actions(msg && msg.connection));
  handle(STEP_BUILDER_DRAFT, (_e, msg) => b.draft(msg || {}));
  handle(STEP_BUILDER_TEST, (_e, msg) => b.test(msg || {}));
  return b;
}

module.exports = {
  createStepBuilder,
  registerStepBuilderHandlers,
  settingsFor,
};
