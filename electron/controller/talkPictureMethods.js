/**
 * talkPictureMethods.js — pictures in a lead's conversation (lead workspace
 * LW-PIC): keeping one as it's added, showing it again, and asking a team's
 * lead or the Dash Lead something with pictures. `this` is the bot
 * controller.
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

const str = (v) => (typeof v === "string" && v.length <= 128 ? v : null);

const methods = {
  /** Set up with the bots' folder and box; follows the saved conversations. */
  _setupTalkPictures(host) {
    const root = host && host.paths && host.paths.botsRoot;
    this._talkPictures = createConversationPictures({
      dir: root ? path.join(root, "conversation-pictures") : null,
      box: (host && host.secretBox) || null,
    });
    const entries = () => Object.values(this._recent.all());
    try {
      this._talkPictures.sweep(entries());
    } catch (err) {
      console.error("[botController] Pictures couldn't be tidied:", err);
    }
    this._recent.onChange(() => this._talkPictures.follow(entries()));
  },

  /** The pictures a bot's current run was given: a bot it asks gets them. */
  _picturesGiven(botId) {
    const entry = this._runVia && this._runVia.get(botId);
    return (entry && entry.images) || null;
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
    const images = files.map((f) => this._talkPictures.read(f)).filter(Boolean);
    if (!images.length || images.length < files.length)
      return {
        status: "failed",
        error: "A picture isn't kept any more. Add it again.",
      };
    const bot = this._store.get(botId);
    const question = String(text || "");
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

module.exports = { methods, registerTalkPictureHandlers };
