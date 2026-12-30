import { useCallback, useContext, useEffect, useState } from "react";
import { AppContext } from "../../../Context/App/AppContext";
import { choiceOf, isOwnServer } from "./ownModels";

const CHANGED = "dash:ai-providers-changed";

const api = () =>
  (typeof window !== "undefined" &&
    window.mainApi &&
    window.mainApi.aiProviders) ||
  null;

function useAppId() {
  const { credentials } = useContext(AppContext) || {};
  return (credentials && credentials.appId) || null;
}

/**
 * useAiProviders — the user's own model servers (DASH-360), for Settings and
 * the model pickers: list, and add, change, look again and remove. Each of
 * those answers { ok, provider? } or { ok: false, code, error, usedBy? }, and
 * every open list reads again.
 */
export function useAiProviders() {
  const appId = useAppId();
  const [servers, setServers] = useState([]);

  useEffect(() => {
    if (!api() || !appId) return undefined;
    let live = true;
    const load = async () => {
      const res = await api()
        .list(appId)
        .catch(() => null);
      if (live && res && res.ok) setServers(res.providers.filter(isOwnServer));
    };
    load();
    window.addEventListener(CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, load);
    };
  }, [appId]);

  const ask = useCallback(
    async (what, ...args) => {
      const res = await api()[what](appId, ...args);
      window.dispatchEvent(new Event(CHANGED));
      return res;
    },
    [appId],
  );

  return {
    servers,
    available: !!api() && !!appId,
    add: useCallback(
      (input) => ask("add", { type: "own-model", ...input }),
      [ask],
    ),
    update: useCallback((id, input) => ask("update", id, input), [ask]),
    refresh: useCallback((id) => ask("refresh", id), [ask]),
    remove: useCallback((id) => ask("remove", id), [ask]),
  };
}

/**
 * Which of those servers' models can't do a job, and why:
 * { [choice]: reason }. The main process decides (bots/providerFits.js).
 * @param {object} asked  { bot } as it would be saved, or { job }
 * @param {object[]} servers
 */
export function useOwnModelFits(asked, servers) {
  const appId = useAppId();
  const [why, setWhy] = useState({});
  const key = JSON.stringify(asked);
  const has = servers.length > 0;

  useEffect(() => {
    if (!has || !appId || !api() || !api().fits) return undefined;
    let live = true;
    const wait = setTimeout(async () => {
      const res = await api()
        .fits(appId, JSON.parse(key))
        .catch(() => null);
      if (!live || !res || !res.ok) return;
      setWhy(
        Object.fromEntries(
          res.refused.map((r) => [choiceOf(r.provider, r.model), r.reason]),
        ),
      );
    }, 50);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [appId, has, key, servers]);

  return why;
}
