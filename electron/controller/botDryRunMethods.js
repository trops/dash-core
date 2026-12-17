/**
 * botDryRunMethods.js — a workflow's dry run for the bot controller
 * (DASH-349, bot-teams TEAM-018 AC14), spread into botController like
 * botSkillMethods. The rules are electron/bots/dryRun.js; this is the
 * wiring. Each takes the controller as `this`.
 *
 *   dryRun          Start dry run: the answers kept on the team, a test job
 *                   (`test: true`, `dryRun: { skip, values }`), its setup
 *                   checked first (only the included bots), then the first
 *                   included bot runs on the input
 *   _dryRunOrder    the workflow's bots in hand-on order
 *   _dryRunPass     a hand-on to a bot the job's dry run skips: the job
 *                   says "Skipped in this dry run", and the handoff goes
 *                   straight on to the bots after it
 *   _dryRunBot      a bot as a dry run's job runs it: its skipped checks
 *                   and stops left out, its run-only values on top
 *   _botForJob      a bot and its settings (its team's, its own on top),
 *                   as its job runs it (resolvedBot)
 *   _dryRunOpts     a run's options from its job's dry run: { runValues }
 *
 * Spread into the controller through botSkillMethods (botController.js is
 * at its size cap).
 */
"use strict";

const { isOnTeam } = require("../bots/teams");
const { isLead } = require("../bots/teamLeads");
const { isDashTeam } = require("../bots/dashTeam");
const { isHandOn } = require("../bots/triggerActions");
const { matchSubscriptions } = require("../bots/eventMatcher");
const {
  botEventType,
  buildBotEventMessage,
  causeFromEvent,
  completedPayload,
} = require("../bots/botEvents");
const { startsChain } = require("../jobs/chainJobs");
const { preflightText } = require("../bots/preflight");
const {
  cleanDryRun,
  chainOrder,
  dryRunPrompt,
  inputItem,
  inputLabel,
  scopeSetup,
  withoutSkipped,
  withRunValues,
} = require("../bots/dryRun");

const { withBotSettings } = require("../../src/utils/botSettings");

const SKIPPED = "Skipped in this dry run";

const methods = {
  /** The team's bots that are steps (no lead, none of Dash's own). */
  _dryRunTeam(workspaceId) {
    return this._store
      .list()
      .filter((b) => isOnTeam(b, workspaceId) && !isLead(b) && !isDashTeam(b));
  },

  /**
   * The workflow's bots in hand-on order: from the bot that hands on and is
   * handed nothing (the longest chain when there are several), else the
   * dashboard's kept first bot, else its only bot.
   */
  _dryRunOrder(workspaceId, team = null) {
    const bots = team || this._dryRunTeam(workspaceId);
    if (!bots.length) return [];
    const ws = String(workspaceId);
    const nextOf = (bot) =>
      matchSubscriptions(
        bots,
        { eventType: botEventType(bot, "completed"), workspaceId: ws },
        { excludeBotId: bot.id },
      )
        .filter((m) => m && isHandOn(m.sub))
        .map((m) => m.bot);
    const into = new Set();
    for (const b of bots) for (const n of nextOf(b)) into.add(String(n.id));
    const roots = bots.filter(
      (b) => startsChain(this._store, b) && !into.has(String(b.id)),
    );
    let best = [];
    for (const r of roots) {
      const o = chainOrder(r, nextOf);
      if (o.length > best.length) best = o;
    }
    if (best.length) return best;
    let kept = null;
    try {
      const w =
        typeof this._loadWorkspace === "function"
          ? this._loadWorkspace(workspaceId)
          : null;
      const id = w && w.workflow && w.workflow.first;
      kept = id ? bots.find((b) => String(b.id) === String(id)) : null;
    } catch (_e) {
      kept = null;
    }
    const start = kept || bots.find((b) => startsChain(this._store, b));
    return start ? chainOrder(start, nextOf) : [bots[0]];
  },

  /**
   * Start a dry run (the Workflow's Dry run window).
   * @param {string|number} workspaceId
   * @param {{ skip?: string[], input?: { kind, text }, values?: object }} opts
   * @returns {Promise<{ jobId, botId } | { error }>}
   */
  async dryRun(workspaceId, opts = {}) {
    if (workspaceId === null || workspaceId === undefined)
      return { error: "Which team?" };
    if (!this._jobs) return { error: "Jobs aren't ready yet." };
    const o = cleanDryRun(opts);
    if (!o.input.text) return { error: "Say what the first step works on." };
    const order = this._dryRunOrder(workspaceId);
    if (!order.length) return { error: "Add a step first." };
    const skip = new Set(o.skip);
    const at = order.findIndex((b) => !skip.has(String(b.id)));
    if (at < 0) return { error: "Include a bot step to run." };
    const first = order[at];
    // Kept for next time (the window fills in from them).
    try {
      this._store.setTeamSettings(workspaceId, {
        dryRun: { skip: o.skip, input: o.input, values: o.values },
      });
    } catch (_e) {
      // The run goes ahead; only the prefill is lost.
    }
    const t = this._store.getTeamSettings(workspaceId) || {};
    let wsName = null;
    try {
      const w =
        typeof this._loadWorkspace === "function"
          ? this._loadWorkspace(workspaceId)
          : null;
      wsName = (w && w.name) || null;
    } catch (_e) {
      wsName = null;
    }
    const wf = t.workflowName || wsName || "the workflow";
    const item = inputItem(o.input);
    const job = this._jobs.startJob({
      workspaceId,
      leadId: null,
      leadName: first.name,
      title: `Dry run: ${wf} on ${inputLabel(o.input)}`,
      request: "",
      startedBy: { kind: "you", label: "Dry run" },
      ...(item ? { item } : {}),
      test: true,
      dryRun: { skip: o.skip, values: o.values },
    });
    const skipped = order.filter((b) => skip.has(String(b.id)));
    const run = () => {
      // The bots before the first included one: said, then passed by.
      for (const b of order.slice(0, at)) {
        this._jobs.skipStep(job.id, {
          botId: b.id,
          botName: b.name,
          why: null,
          summary: SKIPPED,
        });
      }
      return this._run(first.id, {
        prompt: dryRunPrompt(o.input),
        trigger: "you",
        jobId: job.id,
        preflighted: true,
      });
    };
    // Its setup is checked as for any job; only the bots it runs count,
    // and a value given for this run fills in an empty one.
    const checked =
      typeof this._setupBeforeJob === "function"
        ? Promise.resolve(this._setupBeforeJob(workspaceId)).then((raw) => {
            const setup = scopeSetup(raw, { skipped, values: o.values });
            if (!setup || setup.ok !== false) return run();
            this._jobs.startStep(job.id, {
              botId: first.id,
              botName: "Setup check",
              why: "Before the job starts, Dash checks the team's setup.",
            });
            this._jobs.endStep(job.id, {
              botId: first.id,
              record: {
                status: "failed",
                error: preflightText(setup.problems),
                problems: setup.problems,
              },
            });
            return null;
          })
        : run();
    Promise.resolve(checked).catch(() => {});
    return { jobId: job.id, botId: first.id };
  },

  /**
   * A hand-on to a bot its job's dry run skips: true when it was passed
   * through (the caller doesn't run it). The job lists it as skipped, and
   * its `completed` goes out with the handoff it was given, so the bots
   * after it run on that.
   */
  _dryRunPass(bot, event) {
    if (!bot || !event || !this._jobs || !this._jobs.dryRunOf) return false;
    const jobId =
      typeof this._handOnJob === "function"
        ? this._handOnJob(event, bot)
        : null;
    if (!jobId) return false;
    const dr = this._jobs.dryRunOf(jobId);
    if (!dr || !(dr.skip || []).includes(String(bot.id))) return false;
    this._jobs.skipStep(jobId, {
      botId: bot.id,
      botName: bot.name,
      why: null,
      summary: SKIPPED,
    });
    // A failure handed to it goes no further.
    if (!/\.completed$/.test(String(event.eventType || ""))) return true;
    const c = event.content || {};
    const msg = buildBotEventMessage(
      bot,
      "completed",
      completedPayload(bot, {
        trigger: "event",
        output: typeof c.output === "string" ? c.output : "",
      }),
      causeFromEvent(event),
    );
    // Whose handoff it is (the next bot's prompt names them).
    msg.passedFrom = event.passedFrom || event.originBotId || null;
    if (typeof this._publishBotEvent === "function") this._publishBotEvent(msg);
    return true;
  },

  /**
   * A bot as a dry run's job runs it: its skipped checks and stops left
   * out. `team` (withBotSettings' shape) gets the run-only values.
   * Returns { bot, team } unchanged outside a dry run.
   */
  _dryRunBot(bot, team, jobId) {
    const dr =
      jobId && this._jobs && this._jobs.dryRunOf
        ? this._jobs.dryRunOf(jobId)
        : null;
    if (!dr) return { bot, team };
    return {
      bot: withoutSkipped(bot, dr.skip),
      team: withRunValues(team, dr.values),
    };
  },

  /**
   * A bot and its settings as its job runs it: { bot, team }, its team's
   * settings with its own on top (DASH-136), and in a dry run its skipped
   * checks left out and its run-only values on top.
   */
  _botForJob(stored, jobId) {
    const team = withBotSettings(
      stored.workspaceId == null
        ? null
        : this._store.getTeamSettings(stored.workspaceId),
      stored,
    );
    return this._dryRunBot(stored, team, jobId);
  },

  /** A run's options from its job's dry run: { runValues }, else {}. */
  _dryRunOpts(jobId) {
    const dr =
      jobId && this._jobs && this._jobs.dryRunOf
        ? this._jobs.dryRunOf(jobId)
        : null;
    return dr ? { runValues: dr.values || {} } : {};
  },
};

Object.defineProperty(methods, "SKIPPED", {
  value: SKIPPED,
  enumerable: false,
});

module.exports = methods;
