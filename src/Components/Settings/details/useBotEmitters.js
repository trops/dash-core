import { useEffect, useState } from "react";
import { getBotEmitters, getLeadSources } from "./eventCatalog";

/**
 * A dashboard's bots as listener sources (bot-teams TEAM-012) — the same
 * list in Dashboard Config › Listeners and a widget's Configure › Listeners.
 * Null until loaded (or while `enabled` is false), so bot wiring isn't
 * judged before the bots are known; [] when they can't be read.
 *
 * @param {string|number|null} workspaceId
 * @param {boolean} [enabled]
 */
export function useBotEmitters(workspaceId, enabled = true) {
  return useBotSources(workspaceId, enabled).botEmitters;
}

const LOADING = { botEmitters: null, leads: [] };

/** The same, with the dashboard's lead (getLeadSources) beside them. */
export function useBotSources(workspaceId, enabled = true) {
  const [sources, setSources] = useState(LOADING);
  useEffect(() => {
    const bots = typeof window !== "undefined" && window.mainApi?.bots;
    if (!enabled || !bots || !bots.list || workspaceId == null) {
      return undefined;
    }
    let alive = true;
    Promise.all([
      bots.list(),
      bots.listToolSources ? bots.listToolSources() : Promise.resolve([]),
    ])
      .then(([list, tools]) => {
        if (alive)
          setSources({
            botEmitters: getBotEmitters(list, tools, workspaceId),
            leads: getLeadSources(list, workspaceId),
          });
      })
      .catch(() => {
        if (alive) setSources({ botEmitters: [], leads: [] });
      });
    return () => {
      alive = false;
    };
  }, [enabled, workspaceId]);
  return sources;
}
