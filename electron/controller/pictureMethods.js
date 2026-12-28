/**
 * pictureMethods.js — the pictures a job keeps (bot-checks CHK-009): which
 * ones a job has, for its bots (see_pictures) and its reviewers, and one
 * picture for the app to show. electron/goals/pictures.js reads and keeps
 * them. `this` is the bot controller.
 */
"use strict";

const { GOALS_PICTURE } = require("../events/goalEvents");
const { picturesOfGoals } = require("../goals/pictures");
const goalController = require("./goalController");

const talk = require("./talkPictureMethods");

const LIVE = ["running", "checking"];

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

  /** Every picture kept on a job, oldest first, or on one goal alone. */
  _picturesOfJob(jobId, goalId = null) {
    const store = goalController.store();
    if (!store) return [];
    const job = jobId && this._jobs ? this._jobs.get(jobId) : null;
    const ids = ((job && job.steps) || []).map((s) => s.goalId);
    if (goalId) ids.push(goalId);
    return picturesOfGoals(
      [...new Set(ids.filter(Boolean))].map((id) => store.getGoal(id)),
    );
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

module.exports = { methods, registerPictureHandlers };
