/**
 * pictureMethods.js — the pictures a job keeps (bot-checks CHK-009): which
 * ones a job has, for its bots (see_pictures) and its reviewers, and one
 * picture for the app to show. electron/goals/pictures.js reads and keeps
 * them. `this` is the bot controller.
 */
"use strict";

const { GOALS_PICTURE } = require("../events/goalEvents");
const {
  namedPictures,
  picturesOfGoals,
  readNamed,
} = require("../goals/pictures");
const goalController = require("./goalController");

const stepMethods = require("./botStepMethods");
const talk = require("./talkPictureMethods");

const LIVE = ["running", "checking"];

/**
 * The pictures a working bot's setup just took. They're kept with its work
 * when it answers; until then they're read where they are.
 */
function justTaken(ctl, job, botId) {
  const step = ((job && job.steps) || [])
    .filter((s) => s.botId === botId)
    .pop();
  if (!step || step.goalId) return [];
  const list = namedPictures(stepMethods.setupPictures(ctl, job.id, botId));
  if (!list.length) return [];
  const bot = ctl.resolvedBot(botId, { jobId: job.id }) || {};
  const ws = ctl._jobs.workspaceOf(job.id);
  const roots = [ws && ws.dir, ...(bot.projects || [])].filter(Boolean);
  return list.map((p) => ({
    label: p.label,
    note: p.note,
    by: bot.name || "Dash",
    read: () => {
      const got = readNamed(p, roots);
      return got.error
        ? null
        : { mimeType: got.mimeType, data: got.data.toString("base64") };
    },
  }));
}

const methods = {
  ...talk.methods, // pictures in a lead's conversation (LW-PIC)

  /** The job a bot is working on now, or null. */
  _jobOfRun(botId, goalId = null) {
    if (!this._jobs) return null;
    const known = goalId && this._jobs.jobForGoal(goalId);
    if (known) return known;
    const job = this._jobs
      .list()
      .find((j) =>
        (j.steps || []).some(
          (s) => s.botId === botId && LIVE.includes(s.status),
        ),
      );
    return job ? job.id : null;
  },

  /**
   * Every picture kept on a job, oldest first, or on one goal alone. For
   * the bot working on it (`botId`), the ones its setup just took too.
   */
  _picturesOfJob(jobId, goalId = null, botId = null) {
    const store = goalController.store();
    if (!store) return [];
    const job = jobId && this._jobs ? this._jobs.get(jobId) : null;
    // A reused step's are kept with the try that made them.
    const ids = ((job && job.steps) || []).map(
      (s) => s.goalId || (s.reused && s.reused.goalId),
    );
    if (goalId) ids.push(goalId);
    const kept = picturesOfGoals(
      [...new Set(ids.filter(Boolean))].map((id) => store.getGoal(id)),
    );
    return botId ? [...kept, ...justTaken(this, job, botId)] : kept;
  },
};

/** `handle(channel, fn)` is ipcMain.handle. */
function registerPictureHandlers(handle, ctl) {
  talk.registerTalkPictureHandlers(handle, ctl);
  handle(GOALS_PICTURE, (_e, msg) => {
    const store = goalController.store();
    const got = store && store.readPicture(msg && msg.goalId, msg && msg.file);
    return got ? `data:${got.mimeType};base64,${got.data}` : null;
  });
}

module.exports = {
  methods,
  again: talk.again,
  given: talk.given,
  forget: talk.forget,
  registerPictureHandlers,
};
