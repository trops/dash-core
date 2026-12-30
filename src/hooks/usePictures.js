import { createContext, useEffect, useState } from "react";
import { picturesOf } from "../Components/Goals/jobTimeline";

/**
 * usePictures — the pictures kept on a job (bot-checks CHK-009), read from
 * the main process as data URLs: { [goalId/file]: url | null }. A kept
 * picture never changes, so each is read once (the last 60 are kept).
 */
const MAX_KEPT = 60;
const kept = new Map();

// One in a lead's conversation has no goal (lead workspace LW-PIC).
export const pictureKey = (p) => `${p.goalId || "talk"}/${p.file}`;

function read(p) {
  const key = pictureKey(p);
  if (kept.has(key)) return kept.get(key);
  const api = typeof window !== "undefined" && window.mainApi;
  const from = api && (p.goalId ? api.goals : api.bots);
  if (!from || typeof from.picture !== "function") return Promise.resolve(null);
  const got = Promise.resolve(
    p.goalId ? from.picture(p.goalId, p.file) : from.picture(p.file),
  ).catch(() => null);
  kept.set(key, got);
  got.then((url) => !url && kept.delete(key));
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value);
  return got;
}

/** The job on the screen, so a click on a picture can show all of them. */
export const JobPicturesContext = createContext(null);

const goalIdsOf = (job) =>
  ((job && job.steps) || [])
    .map((s) => s && (s.goalId || (s.reused && s.reused.goalId)))
    .filter(Boolean)
    .join(",");

/** Each record's pictures of one goal, in order. */
async function recordPictures(goals, id) {
  const goal = await Promise.resolve(goals.get(id)).catch(() => null);
  return ((goal && goal.tasks) || [])
    .flatMap((t) => (t && t.history) || [])
    .map((r) => picturesOf(r, id))
    .filter((p) => p.length);
}

/** Every picture a job's bots kept, in order (CHK-009 AC11). */
export function useAllJobPictures(job) {
  const [found, setFound] = useState([]);
  const ids = goalIdsOf(job);
  useEffect(() => {
    let live = true;
    const goals = typeof window !== "undefined" && window.mainApi?.goals;
    if (!ids || !goals || typeof goals.get !== "function") {
      setFound([]);
      return undefined;
    }
    Promise.all(ids.split(",").map((id) => recordPictures(goals, id))).then(
      (all) => live && setFound(all.flat(2)),
    );
    return () => {
      live = false;
    };
  }, [ids]);
  return found;
}

/**
 * The newest pictures a job's bots kept: what a stop for your OK shows
 * (lead-workspace PRD AC10f). The last step that has any, its last ones;
 * not the ones you gave with the request (LW-PIC-6).
 */
export function useJobPictures(job, skip = false) {
  const [found, setFound] = useState([]);
  const ids = skip ? "" : goalIdsOf(job);
  useEffect(() => {
    let live = true;
    const goals = typeof window !== "undefined" && window.mainApi?.goals;
    if (!ids || !goals || typeof goals.get !== "function") {
      setFound([]);
      return undefined;
    }
    (async () => {
      let last = [];
      for (const id of ids.split(",").reverse()) {
        const with_ = (await recordPictures(goals, id))
          .map((some) => some.filter((p) => !p.given))
          .filter((some) => some.length);
        last = with_[with_.length - 1] || [];
        if (last.length || !live) break;
      }
      if (live) setFound(last);
    })();
    return () => {
      live = false;
    };
  }, [ids]);
  return found;
}

export function usePictures(pictures) {
  const [urls, setUrls] = useState({});
  const list = pictures || [];
  const keys = list.map(pictureKey).join(",");
  useEffect(() => {
    let live = true;
    if (!keys) return undefined;
    Promise.all(
      list.map((p) => read(p).then((url) => [pictureKey(p), url || null])),
    ).then((all) => {
      if (live) setUrls(Object.fromEntries(all));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  return urls;
}
