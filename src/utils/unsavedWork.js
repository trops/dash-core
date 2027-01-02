/**
 * unsavedWork.js — what the page still has to save before Dash closes or
 * restarts into another profile (dash-profiles PRD, US-6 step 2).
 *
 * Conversations are kept in the page and saved a moment after they change.
 * Dash could close in that moment, just after a bot's answer arrived, and
 * the answer was gone from its conversation. dash-electron's main process
 * calls `globalThis.__dashAllSaved()` in each window and waits for it.
 *
 * No React; AskStep and useWorkspacePlan register what they hold.
 */

const checks = new Set(); // () => boolean: true while something isn't saved
const held = new Set(); // promises that end in a save

/** `isUnsaved` is asked until it says no. Returns how to stop watching. */
export function watchUnsaved(isUnsaved) {
  checks.add(isUnsaved);
  return () => checks.delete(isUnsaved);
}

/** Dash waits for this work too, its screen closed or not. Returns it. */
export function holdUntilDone(promise) {
  const p = Promise.resolve(promise);
  held.add(p);
  const done = () => held.delete(p);
  p.then(done, done);
  return p;
}

/** Save a conversation; a failed save never breaks the screen. */
export function saveRecent(payload) {
  const bots = typeof window !== "undefined" && window.mainApi?.bots;
  if (!bots || !bots.saveCreateRecent) return Promise.resolve(null);
  return holdUntilDone(
    Promise.resolve(bots.saveCreateRecent(payload)).catch(() => null),
  );
}

const unsaved = () =>
  held.size > 0 ||
  [...checks].some((isUnsaved) => {
    try {
      return !!isUnsaved();
    } catch (_e) {
      return false;
    }
  });

/**
 * Resolves true once everything is saved, or false after `timeoutMs`: a
 * save that hangs never keeps Dash from closing.
 */
export async function allSaved({ timeoutMs = 5000, pollMs = 25 } = {}) {
  const until = Date.now() + timeoutMs;
  while (unsaved()) {
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return true;
}

globalThis.__dashAllSaved = allSaved;
