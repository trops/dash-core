/**
 * botLedgerMethods.js — botController's job-ledger methods (DASH-229), mixed
 * into it: reading a job's ledger, the gate a hand-on passes before its bot
 * starts, and keeping what each step's bot was given.
 */
"use strict";

const { ledgerOf, gateFor } = require("../jobs/jobLedger");
const { runsProgram } = require("../bots/programBot");
const { lastJsonObject } = require("../bots/answerJson");

module.exports = {
  /**
   * The bot before's handoff as data (DASH-221): its answer's last JSON
   * object, and who it was. A program bot reads it instead of a prompt.
   */
  _handedOnData(event) {
    try {
      const c = (event && event.content) || {};
      // The whole job, for the program (DASH-229): ctx.job.
      const from =
        event && event.originBotId ? this._store.get(event.originBotId) : null;
      return {
        from: (from && from.name) || c.botName || null,
        handoff: typeof c.output === "string" ? lastJsonObject(c.output) : null,
        job: module.exports._ledgerOf.call(this, event && event.jobId),
      };
    } catch (_e) {
      return null;
    }
  },

  /** A job's ledger, or null. */
  _ledgerOf(jobId) {
    if (!jobId || !this._jobs || typeof this._jobs.get !== "function") {
      return null;
    }
    try {
      return ledgerOf(this._jobs.get(jobId));
    } catch (_e) {
      return null;
    }
  },

  /**
   * Whether a hand-on may start: on a team with handoffs, the bot that
   * finished must have left a handoff that can be read. When it can't, the
   * bot doesn't start and its step fails with one sentence (`why`: how the
   * step came about, as the job shows it).
   */
  _handOnGate(bot, event, why = null) {
    if (!bot || !event || !event.jobId || !event.originBotId) return true;
    if (!/\.completed$/.test(String(event.eventType))) return true;
    if (
      typeof this.usesHandoffs !== "function" ||
      !this.usesHandoffs(bot.workspaceId)
    ) {
      return true;
    }
    const ledger = module.exports._ledgerOf.call(this, event.jobId);
    if (!ledger) return true;
    // Past a step its dry run skips, the handoff is the bot's before it.
    const from = event.passedFrom || event.originBotId;
    const gate = gateFor(ledger, from, bot.name || "the next bot");
    if (gate.ok) return true;
    if (this._jobs && typeof this._jobs.blockStep === "function") {
      this._jobs.blockStep(event.jobId, {
        botId: bot.id,
        botName: bot.name,
        why,
        reason: gate.reason,
      });
    }
    return false;
  },

  /** What a step's bot is given (its prompt, or its program), kept on the step. */
  _noteGiven(jobId, jobStep, bot, prompt) {
    if (!jobStep || !this._jobs || typeof this._jobs.noteGiven !== "function") {
      return;
    }
    this._jobs.noteGiven(
      jobId,
      jobStep.id,
      runsProgram(bot)
        ? { program: bot.step }
        : { prompt: typeof prompt === "string" ? prompt : "" },
    );
  },
};
