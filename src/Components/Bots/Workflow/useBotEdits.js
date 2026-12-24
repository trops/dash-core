import { useCallback, useMemo, useRef, useState } from "react";
import { botsApi } from "./useCheckStep";

/**
 * useBotEdits — a bot's settings changed in its step panel (its checks'
 * order, tries, turns; TEAM-018 AC18): they show at once and save one after
 * another, so quick clicks each build on the one before instead of on the
 * list still loading. Once the last one is saved, the saved bots show again.
 *
 * @param {object[]} saved      the team's bots as saved
 * @param {() => Promise} refresh  loads them again
 * @param {(message: string) => void} onError  a save that was refused
 * @returns {{ bots, edit(id, patch) }}
 */
export function useBotEdits(saved, refresh, onError) {
  const [edits, setEdits] = useState({});
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);

  const bots = useMemo(
    () =>
      Object.keys(edits).length
        ? saved.map((b) => (edits[b.id] ? { ...b, ...edits[b.id] } : b))
        : saved,
    [saved, edits],
  );

  const edit = useCallback(
    (id, patch) => {
      const b = botsApi();
      if (!b) return Promise.resolve();
      waiting.current += 1;
      setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
      queue.current = queue.current.then(async () => {
        try {
          await b.save({ id, ...patch });
        } catch (err) {
          if (onError) onError((err && err.message) || String(err));
        }
        waiting.current -= 1;
        if (waiting.current) return;
        if (refresh) await refresh();
        if (!waiting.current) setEdits({});
      });
      return queue.current;
    },
    [refresh, onError],
  );

  return { bots, edit };
}

export default useBotEdits;
