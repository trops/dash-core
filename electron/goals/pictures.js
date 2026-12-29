/**
 * pictures.js — the pictures a job keeps as proof (bot-checks CHK-009): a
 * drawing, how a screen was, how it is now. A check's command or a bot's
 * handoff names them:
 *
 *   "pictures": [{ "label": "Before", "path": "pictures/before.png",
 *                  "note": "Nothing happens." }]
 *
 * A picture is read once, when the step's record is written, only from
 * inside the folders given (links followed first), and only when its bytes
 * are a PNG, JPEG, GIF or WebP. A copy is kept with the goal, so what a try
 * showed stays as it was.
 *
 * No Electron.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { sniffImage } = require("../mcp/builtinServers/imageSniff");

const MAX_PICTURES = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const FILE = /^pic_[a-z0-9]{6,40}$/;

const line = (v, n) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "";

/** The pictures a handoff or a check's proof names: { label, path, note }. */
function namedPictures(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((p) => p && typeof p === "object" && !Array.isArray(p))
    .map((p) => ({
      label: line(p.label, 40) || "Picture",
      path: line(p.path, 1000),
      note: line(p.note, 200),
    }))
    .filter((p) => p.path)
    .slice(0, MAX_PICTURES);
}

/**
 * The pictures a user gave with a request (lead workspace LW-PIC-6), as a
 * job keeps them: [{ mimeType, data (base64) }] → { label, data (Buffer) }.
 */
function givenPictures(images) {
  return (Array.isArray(images) ? images : [])
    .slice(0, MAX_PICTURES)
    .map((p) => {
      const data = Buffer.from(String((p && p.data) || ""), "base64");
      const kind = data.length <= MAX_BYTES && sniffImage(data);
      return kind ? { data, ...kind } : null;
    })
    .filter(Boolean)
    .map((p, i) => ({
      ...p,
      label: i ? `Your picture ${i + 1}` : "Your picture",
      given: true,
    }));
}

const inside = (file, root) => {
  const rel = path.relative(root, file);
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
};

const realRoots = (roots) =>
  (Array.isArray(roots) ? roots : [])
    .filter((r) => typeof r === "string" && path.isAbsolute(r))
    .map((r) => {
      try {
        return fs.realpathSync(r);
      } catch (_e) {
        return null;
      }
    })
    .filter(Boolean);

/**
 * Read one named picture. A relative path is looked for in each folder.
 * @returns {{ data: Buffer, mimeType, width?, height? } | { error: string }}
 */
function readNamed(picture, roots) {
  const said = `The picture "${picture.label}" (${picture.path})`;
  const folders = realRoots(roots);
  const tries = path.isAbsolute(picture.path)
    ? [picture.path]
    : folders.map((r) => path.join(r, picture.path));
  for (const file of tries) {
    let real;
    try {
      real = fs.realpathSync(file);
    } catch (_e) {
      continue;
    }
    if (!folders.some((r) => inside(real, r)))
      return { error: `${said} isn't inside the job's folders.` };
    try {
      const stat = fs.statSync(real);
      if (!stat.isFile()) return { error: `${said} isn't a file.` };
      if (stat.size > MAX_BYTES)
        return { error: `${said} is over 5 MB, the most Dash keeps.` };
      const data = fs.readFileSync(real);
      const kind = sniffImage(data);
      if (!kind)
        return { error: `${said} isn't a PNG, JPEG, GIF or WebP picture.` };
      return { data, ...kind };
    } catch (_e) {
      return { error: `${said} couldn't be read.` };
    }
  }
  return { error: `${said} isn't there.` };
}

/** What's wrong with the pictures a step names, one line each. */
function pictureProblems(value, roots) {
  return namedPictures(value)
    .map((p) => readNamed(p, roots).error)
    .filter(Boolean);
}

/**
 * The pictures of a job's steps, newest of each name last:
 * [{ goalId, file, label, note, by, round }]. Of one bot's tries (or one
 * check's), only the latest picture with a name counts.
 */
function picturesOfGoals(goals) {
  const latest = new Map();
  for (const goal of goals || []) {
    for (const task of (goal && goal.tasks) || []) {
      for (const r of task.history || []) {
        for (const p of r.pictures || []) {
          // One a reviewer only looked at is kept on its own step.
          if (p.goalId) continue;
          // One you gave is the same one with every bot that was shown it.
          const key = p.given
            ? `given|${p.label}`
            : `${goal.id}|${r.stepId}|${p.label}`;
          latest.delete(key);
          const steps = (goal.flow && goal.flow.steps) || [];
          const step = steps.find((s) => s.id === r.stepId);
          latest.set(key, {
            goalId: goal.id,
            file: p.file,
            label: p.label,
            note: p.note || "",
            by: p.given
              ? "the user"
              : r.botName || (step && step.name) || "Dash",
            round: r.round || 1,
            ...(p.given ? { given: true } : {}),
          });
        }
      }
    }
  }
  return [...latest.values()];
}

module.exports = {
  MAX_PICTURES,
  FILE,
  givenPictures,
  namedPictures,
  readNamed,
  pictureProblems,
  picturesOfGoals,
};
