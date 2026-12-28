/**
 * goalPictures.js — the pictures kept with a goal (bot-checks CHK-009), and
 * the ones a reviewer looked at. Part of goalStore.js, which gives it the
 * goal's folder and its sealed reads and writes.
 *
 * No Electron.
 */
"use strict";

const path = require("path");
const { FILE, MAX_PICTURES, namedPictures, readNamed } = require("./pictures");

function createGoalPictures({
  evidenceDir,
  hasGoal,
  hasTask,
  newId,
  readRecord,
  writeRecord,
}) {
  // taskId → the job's pictures its reviewer looked at: kept on its verdict,
  // so it shows what it judged.
  const seen = new Map();

  /**
   * Keep copies of the pictures a step names in the goal's evidence folder,
   * sealed like its records. One that can't be read is left out (the check
   * that ran before the record said so).
   * @param {{ list: Array, roots: string[] }} given
   */
  function keepPictures(goalId, given) {
    const kept = [];
    for (const p of namedPictures(given && given.list)) {
      const got = readNamed(p, given.roots);
      if (got.error) continue;
      const file = newId("pic");
      try {
        writeRecord(path.join(evidenceDir(goalId), `${file}.json`), {
          mimeType: got.mimeType,
          data: got.data.toString("base64"),
        });
      } catch (_e) {
        continue;
      }
      kept.push({
        file,
        label: p.label,
        ...(p.note ? { note: p.note } : {}),
        ...(got.width ? { width: got.width, height: got.height } : {}),
      });
    }
    return kept.length ? { pictures: kept } : {};
  }

  /** A reviewer looked at these: [{ goalId, file, label, note }]. */
  function sawPictures(taskId, list) {
    if (!hasTask(taskId)) return;
    const was = seen.get(taskId) || [];
    const fresh = (list || []).filter(
      (p) => !was.some((w) => w.file === p.file),
    );
    seen.set(
      taskId,
      [...was, ...fresh].slice(-MAX_PICTURES).map((p) => ({
        goalId: p.goalId,
        file: p.file,
        label: p.label,
        ...(p.note ? { note: p.note } : {}),
      })),
    );
  }

  /** What the reviewer of this step looked at, once. */
  function takeSeen(taskId, step) {
    const list = seen.get(taskId);
    seen.delete(taskId);
    return list && step && step.kind === "bot" && step.judgment
      ? { pictures: list }
      : {};
  }

  /** A kept picture: { mimeType, data (base64) }, or null. */
  function readPicture(goalId, file) {
    if (!hasGoal(goalId) || !FILE.test(file || "")) return null;
    try {
      return readRecord(path.join(evidenceDir(goalId), `${file}.json`));
    } catch (_e) {
      return null;
    }
  }

  return { keepPictures, sawPictures, takeSeen, readPicture };
}

module.exports = { createGoalPictures };
