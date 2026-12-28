import { useEffect, useState } from "react";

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
