/**
 * programEngine.js — the engine for a bot set to "None: run a program"
 * (DASH-221). Instead of a model, it runs one @trops/dash-check program
 * (bot.step: { use, with }) on the job the bot was handed: its work item,
 * workspace, picked rows and the bot before's handoff.
 *
 * It speaks the same BotEvent stream as the AI engines, so the runner, the
 * job log and the checks treat it like any bot:
 *   - each line the program reports is a "text" event;
 *   - a provider tool it calls (ctx.tool) goes through the bot's permission
 *     gate and shows as tool_call / tool_result;
 *   - it ends with the handoff as a ```json block, then "done";
 *   - a program that stops the job ends with an "error" whose message is its
 *     one plain sentence (PROGRAM_STOPPED: never retried).
 */
"use strict";

const { createContext } = require("@trops/dash-check");
const os = require("os");
const { runProgram, answerOf } = require("@trops/dash-check/programs");
const { expandPaths } = require("../programBot");
const { runEnv } = require("../runEnv");
const { DOES_JOB, jobAnswer } = require("../jobProgram");

const STOPPED = "PROGRAM_STOPPED";

/** An async queue the program's lines and tool calls go through as it runs. */
function eventQueue() {
  const items = [];
  let wake = null;
  let ended = false;
  return {
    push(e) {
      items.push(e);
      if (wake) wake();
    },
    end() {
      ended = true;
      if (wake) wake();
    },
    async *drain() {
      for (;;) {
        while (items.length) yield items.shift();
        if (ended) return;
        await new Promise((r) => (wake = r));
        wake = null;
      }
    },
  };
}

const programEngine = {
  id: "program",
  capabilities: { builtInTools: false, skills: false, nativeSessions: false },

  async *run(ctx) {
    // A folder setting typed as ~/… reads as the home folder.
    const step = expandPaths((ctx && ctx.step) || {}, os.homedir());
    if (!step.use) {
      yield {
        type: "error",
        message:
          "This bot is set to run a program, but none is picked. Pick one in its settings.",
        code: STOPPED,
      };
      return;
    }
    const h = ctx.handedOn || {};
    // A helper's step (botJobs.js): its setup did the work.
    if (step.use === DOES_JOB) {
      const says = step.with && step.with.says;
      if (!says) {
        yield {
          type: "error",
          message: "The bot whose job this step does isn't here anymore",
        };
        return;
      }
      const said = h.undone ? `${h.undone}: ${says}` : says;
      yield { type: "text", text: jobAnswer(said, h.handoff) };
      yield {
        type: "done",
        stopReason: "end_turn",
        usage: { inputTokens: 0, outputTokens: 0 },
      };
      return;
    }
    const input = {
      item: h.item || null,
      workspace: h.workspace || null,
      picks: h.picks || {},
      ...(h.handoff && typeof h.handoff === "object"
        ? { handoff: h.handoff }
        : {}),
      // The job's ledger (DASH-229): ctx.job.from(bot), ctx.job.latest(field).
      ...(h.job && typeof h.job === "object" ? { job: h.job } : {}),
    };
    const q = eventQueue();
    let calls = 0;
    // A provider tool the program reads (ctx.tool): through the bot's gate,
    // like any tool call, and shown on its log.
    const tool = async (provider, name, args = {}) => {
      const id = `program-tool-${++calls}`;
      q.push({ type: "tool_call", id, name, input: args });
      // The run left this provider (or this tool of it) out (DASH-353): never
      // sent to the one that has the name instead.
      const out = (ctx.leftOut || []).find((x) =>
        x.tool
          ? x.tool === name && (x.provider === provider || x.type === provider)
          : x.provider === provider,
      );
      if (out) {
        const why = `this run uses ${out.using || "Dash's own tool"} instead`;
        q.push({ type: "tool_result", id, name, output: why, isError: true });
        throw new Error(`${provider}.${name} wasn't called: ${why}`);
      }
      const allowed = ctx.requestPermission
        ? await ctx.requestPermission(name, args)
        : { allow: true };
      if (!allowed || !allowed.allow) {
        const why = (allowed && allowed.reason) || "not allowed";
        q.push({ type: "tool_result", id, name, output: why, isError: true });
        throw new Error(`${provider}.${name} wasn't allowed: ${why}`);
      }
      const r = await ctx.executeTool(name, args);
      q.push({
        type: "tool_result",
        id,
        name,
        output: r && r.text,
        isError: !!(r && r.isError),
      });
      if (r && r.isError)
        throw new Error(
          `${provider}.${name} failed: ${String(r.text || "").slice(0, 300)}`,
        );
      try {
        return JSON.parse(r.text);
      } catch (_e) {
        return r ? r.text : null;
      }
    };
    // Its commands find what the user's Terminal finds, as an AI bot's do
    // (DASH-53): the login shell's PATH, without Dash's own variables.
    // Dash started from the Dock has a bare PATH with no npm or nvm's node.
    const dcx = createContext(input, {
      cwd: ctx.workingDir || process.cwd(),
      env: { ...runEnv(process.env), ...(ctx.env || {}) },
      tool,
    });
    let result = null;
    runProgram(step.use, dcx, step.with || {}, {
      say: (line) => q.push({ type: "text", text: `${line}\n` }),
    })
      .then((r) => (result = r))
      .catch(
        (e) =>
          (result = {
            status: "stopped",
            text: "",
            reason: `The program couldn't finish: ${e.message}`,
          }),
      )
      .finally(() => q.end());

    for await (const e of q.drain()) {
      if (ctx.signal && ctx.signal.aborted) return;
      yield e;
    }
    if (!result || result.status !== "ok") {
      yield {
        type: "error",
        message: (result && result.reason) || "The program stopped.",
        code: STOPPED,
      };
      return;
    }
    // The handoff, after the lines already shown.
    const answer = answerOf({ ...result, text: "" });
    yield { type: "text", text: `\n${answer}` };
    yield {
      type: "done",
      stopReason: "end_turn",
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  },
};

module.exports = programEngine;
module.exports.PROGRAM_STOPPED = STOPPED;
