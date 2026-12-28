/**
 * conversationPictures.js — the pictures a user gives a team's lead (lead
 * workspace LW-PIC): kept beside the conversation that shows them, sealed
 * like bot answers, and gone when no conversation shows them any more.
 *
 * No Electron: the folder and the box are given.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { sniffImage } = require("../mcp/builtinServers/imageSniff");

const MAX_PICTURES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const FILE = /^pic_[a-z0-9]{6,40}$/;
// One added but never sent is kept this long.
const UNSENT_MS = 24 * 60 * 60 * 1000;

const newId = () =>
  `pic_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** The picture files the saved conversations show: Set of names. */
function filesShown(entries) {
  const files = new Set();
  for (const e of entries || []) {
    const messages = (e && e.conversation && e.conversation.messages) || [];
    for (const m of messages)
      for (const p of (m && m.pictures) || [])
        if (p && p.file) files.add(p.file);
  }
  return files;
}

/**
 * @param {{ dir: string|null, box?: { seal, open }, now?: () => number }} deps
 */
function createConversationPictures({ dir, box = null, now = Date.now }) {
  const pathOf = (file) => path.join(dir, `${file}.json`);
  let shown = new Set();

  const drop = (file) => {
    try {
      fs.unlinkSync(pathOf(file));
    } catch (_e) {
      // Gone already.
    }
  };

  /** Keep one picture from its data URL: { file } or { error }. */
  function keep(dataUrl) {
    const m = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=]+)$/.exec(
      typeof dataUrl === "string" ? dataUrl : "",
    );
    const data = m ? Buffer.from(m[1], "base64") : null;
    if (data && data.length > MAX_BYTES)
      return { error: "That picture is over 5 MB, the most Dash can send." };
    const kind = data && sniffImage(data);
    if (!kind)
      return { error: "Dash can only send PNG, JPEG, GIF and WebP pictures." };
    if (!dir) return { error: "Dash couldn't keep that picture." };
    const file = newId();
    const json = JSON.stringify({
      mimeType: kind.mimeType,
      data: data.toString("base64"),
    });
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        pathOf(file),
        JSON.stringify({ v: 1, sealed: box ? box.seal(json) : json }),
        { mode: 0o600 },
      );
    } catch (_e) {
      return { error: "Dash couldn't keep that picture." };
    }
    return { file };
  }

  /** A kept picture: { mimeType, data (base64) }, or null. */
  function read(file) {
    if (!dir || !FILE.test(file || "")) return null;
    try {
      const { sealed } = JSON.parse(fs.readFileSync(pathOf(file), "utf8"));
      const json = box ? box.open(sealed) : sealed;
      return json ? JSON.parse(json) : null;
    } catch (_e) {
      return null;
    }
  }

  /** The conversations changed: delete what they no longer show. */
  function follow(entries) {
    const next = filesShown(entries);
    for (const file of shown) if (!next.has(file)) drop(file);
    shown = next;
  }

  /** At startup: delete what no conversation shows and was never sent. */
  function sweep(entries) {
    shown = filesShown(entries);
    let names = [];
    try {
      names = dir ? fs.readdirSync(dir) : [];
    } catch (_e) {
      names = [];
    }
    for (const name of names) {
      const file = name.replace(/\.json$/, "");
      if (!FILE.test(file) || shown.has(file)) continue;
      try {
        if (now() - fs.statSync(pathOf(file)).mtimeMs > UNSENT_MS) drop(file);
      } catch (_e) {
        // Gone already.
      }
    }
  }

  return { keep, read, follow, sweep };
}

module.exports = { createConversationPictures, filesShown, MAX_PICTURES };
