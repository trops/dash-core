import { useEffect, useState } from "react";
import { botsApi } from "./notificationPlaces";

const EMPTY = [];
const RUN_LIMIT = 50;

/**
 * Every bot's latest runs, newest first, kept current (split from
 * BotNotificationsPanel, DASH-291).
 */
export function useRecentRuns() {
  const [runs, setRuns] = useState(EMPTY);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.listRecentRuns) return undefined;
    let alive = true;
    const load = () =>
      Promise.resolve(b.listRecentRuns(RUN_LIMIT))
        .then((r) => alive && setRuns(Array.isArray(r) ? r : EMPTY))
        .catch(() => {});
    load();
    const ids = [];
    if (b.onStream)
      ids.push(
        b.onStream(({ event } = {}) => {
          const t = event && event.type;
          if (t === "done" || t === "error") load();
        }),
      );
    return () => {
      alive = false;
      for (const id of ids) if (b.removeListener) b.removeListener(id);
    };
  }, []);
  return runs;
}

export default useRecentRuns;
