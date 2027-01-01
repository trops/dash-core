/**
 * talkPictureMethods.js — pictures in a lead's conversation (lead workspace
 * LW-PIC): keeping one as it's added, showing it again, and asking a team's
 * lead or the Dash Lead something with pictures; and the ones a job was
 * started with (LW-PIC-6). `this` is the bot controller.
 */
"use strict";

const path = require("path");
const {
  BOTS_KEEP_PICTURE,
  BOTS_PICTURE,
  BOTS_ASK_WITH_PICTURES,
} = require("../events/botEvents");
const {
  createConversationPictures,
  MAX_PICTURES,
} = require("../bots/conversationPictures");

const goalController = require("./goalController");
const ledgerMethods = require("./botLedgerMethods");
const { runsProgram } = require("../bots/programBot");
const { isLead } = require("../bots/teamLeads");

const { picturesOfGoals } = require("../goals/pictures");

const str = (v, most = 128) =>
  typeof v === "string" && v.length <= most ? v : null;

/** Run a job's first bot again: its words, and what it was started with. */
function again(ctl, job, prompt) {
  const has = typeof ctl._picturesForRerun === "function";
  return { prompt, images: has ? ctl._picturesForRerun(job) : null };
}

/**
 * What a job's step gives its bot, noted on the step: the prompt, and a
 * line about the user's pictures for a bot that isn't shown them. Returns
 * the prompt.
 */
function given(ctl, jobId, jobStep, bot, prompt, opts) {
  const line =
    jobStep && typeof ctl._picturesNote === "function"
      ? ctl._picturesNote(jobId, bot, opts.images)
      : "";
  const all = [prompt, line].filter(Boolean).join("\n\n");
  const told = line ? all : prompt;
  ledgerMethods._noteGiven.call(ctl, jobId, jobStep, bot, told);
  return told;
}

/** A job was deleted: so are the pictures it was given (LW-PIC-6). */
function forget(ctl, job) {
  if (!job) return;
  const store = goalController.store();
  for (const steps of [job, ...(job.tries || [])].map((t) => t.steps))
    for (const s of steps || [])
      if (store && s.goalId) store.dropGiven(store.getGoal(s.goalId));
  ctl._followPictures();
}

const methods = {
  /** Set up with the bots' folder and box; follows the saved conversations. */
  _setupTalkPictures(host) {
    const root = host && host.paths && host.paths.botsRoot;
    this._talkPictures = createConversationPictures({
      dir: root ? path.join(root, "conversation-pictures") : null,
      box: (host && host.secretBox) || null,
    });
    // Once the jobs are read: theirs are kept too (LW-PIC-6).
    this.whenJobsReady(() => {
      try {
        this._talkPictures.sweep(this._showsPictures());
      } catch (err) {
        console.error("[botController] Pictures couldn't be tidied:", err);
      }
    });
    this._recent.onChange(() => this._followPictures());
  },

  /** What keeps a picture: a saved conversation, or a job started with it. */
  _showsPictures() {
    const jobs = this._jobs.list().filter((j) => j.pictures);
    const asShown = (j) => ({ pictures: j.pictures.map((file) => ({ file })) });
    return [
      ...Object.values(this._recent.all()),
      ...jobs.map((j) => ({ conversation: { messages: [asShown(j)] } })),
    ];
  },

  /** A conversation or a job went: so do pictures nothing shows any more. */
  _followPictures() {
    if (this._jobs) this._talkPictures.follow(this._showsPictures());
  },

  /** The pictures a bot's current run was given: a bot it asks gets them. */
  _picturesGiven(botId) {
    const entry = this._runVia && this._runVia.get(botId);
    return (entry && entry.images) || null;
  },

  /** Pictures of a conversation, by name: [{ mimeType, data, file }]. */
  _readTalkPictures(files) {
    return (files || [])
      .map((file) => {
        const got = this._talkPictures && this._talkPictures.read(file);
        return got ? { ...got, file } : null;
      })
      .filter(Boolean);
  },

  /**
   * What a job run again was started with: the copies its earlier tries
   * kept, else the conversation's. Null when it had none.
   */
  _picturesForRerun(job) {
    const store = goalController.store();
    const tries = [...((job && job.tries) || [])].reverse();
    for (const steps of [job.steps, ...tries.map((t) => t.steps)]) {
      const goals = (steps || [])
        .map((s) => s.goalId || (s.reused && s.reused.goalId))
        .filter(Boolean)
        .map((id) => store && store.getGoal(id));
      const images = picturesOfGoals(goals)
        .filter((p) => p.given)
        .map((p) => store.readPicture(p.goalId, p.file))
        .filter(Boolean);
      if (images.length) return images;
    }
    const images = this._readTalkPictures(job && job.pictures);
    return images.length ? images : null;
  },

  /**
   * A job's step starts: note what the user gave with it, and say so to a
   * later bot, which isn't shown them. Returns the line to add, or "".
   */
  _picturesNote(jobId, bot, images) {
    if (!jobId || isLead(bot)) return "";
    if (images && images.length) {
      this._jobs.notePictures(jobId, images);
      return "";
    }
    if (runsProgram(bot)) return "";
    const n = this._picturesOfJob(jobId).filter((p) => p.given).length;
    if (!n) return "";
    return `The user gave ${n === 1 ? "a picture" : `${n} pictures`} with this job: look at ${n === 1 ? "it" : "them"} with your see_pictures tool (its name may start with a prefix, as in mcp__bot-mcp__see_pictures).`;
  },

  /**
   * Ask a team's lead, or the Dash Lead, with pictures. Same runs as
   * without: only the pictures go along.
   */
  askWithPictures(msg) {
    const { botId, text } = msg || {};
    const files = (
      Array.isArray(msg && msg.pictures) ? msg.pictures : []
    ).slice(0, MAX_PICTURES);
    const given = this._readTalkPictures(files);
    const images = given.map(({ mimeType, data }) => ({ mimeType, data }));
    if (!images.length || images.length < files.length)
      return {
        status: "failed",
        error: "A picture isn't kept any more. Add it again.",
      };
    const bot = this._store.get(botId);
    const question = String(text || "");
    // Start job on the lead's offer: a run of the workflow's bot.
    if (msg.start) return this.run(botId, question, {}, given);
    const continueConversation = !!msg.continueConversation;
    const conversationId = str(msg.conversationId);
    if (bot && bot.role === "dashlead")
      return this.run(
        botId,
        question,
        { continueConversation, planId: conversationId },
        images,
      );
    return this.askLead(botId, question, {
      continueConversation,
      via: "create",
      conversationId,
      // What was typed: its job is named for it.
      ...(str(msg.shown, 10000) ? { shown: msg.shown } : {}),
      images,
    });
  },
};

/** `handle(channel, fn)` is ipcMain.handle. */
function registerTalkPictureHandlers(handle, ctl) {
  handle(BOTS_KEEP_PICTURE, (_e, msg) =>
    ctl._talkPictures.keep(msg && msg.dataUrl),
  );
  handle(BOTS_PICTURE, (_e, msg) => {
    const got = ctl._talkPictures.read(msg && msg.file);
    return got ? `data:${got.mimeType};base64,${got.data}` : null;
  });
  handle(BOTS_ASK_WITH_PICTURES, (_e, msg) => ctl.askWithPictures(msg));
}

module.exports = {
  methods,
  again,
  given,
  forget,
  registerTalkPictureHandlers,
};
