import { useCallback, useEffect, useState } from "react";
/**
 * Dashboard settings' staged edits that aren't a bot's own fields: a team's
 * tasks via MCP. They wait with the page's other edits and are saved by the
 * footer's Save (or dropped by Discard).
 */

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const WAIT_DEFAULT = "4";

/**
 * A team's tasks via MCP, staged: { takes, asks, wait } (Dashboard
 * settings › Team, DASH-338; was the lead's When it runs).
 */
export function useTeamTasksDraft(workspaceId, enabled) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [passphraseSet, setPassphraseSet] = useState(true);
  // On for all teams in Settings: this team's own switch waits its turn.
  const [allTeams, setAllTeams] = useState(false);
  const load = useCallback(async () => {
    const api = botsApi();
    if (!enabled || !api || workspaceId == null) return;
    const mcp = api.getMcpBotSettings
      ? await Promise.resolve(api.getMcpBotSettings()).catch(() => null)
      : null;
    setAllTeams(!!(mcp && mcp.allTeams));
    const s = api.getTeamSettings
      ? await Promise.resolve(api.getTeamSettings(workspaceId)).catch(
          () => null,
        )
      : null;
    const h = api.getApprovalWaitHours
      ? await Promise.resolve(api.getApprovalWaitHours(workspaceId)).catch(
          () => null,
        )
      : null;
    const next = {
      takes: !!(s && s.takesMcpTasks),
      asks: !!(s && s.asksTaskPassphrase),
      wait:
        h != null && ["1", "4", "12", "24"].includes(String(h))
          ? String(h)
          : WAIT_DEFAULT,
    };
    setSaved(next);
    setDraft((d) => d || next);
    if (api.getTaskPassphraseState) {
      Promise.resolve(api.getTaskPassphraseState())
        .then((p) => setPassphraseSet(!p || !!p.set))
        .catch(() => {});
    }
  }, [workspaceId, enabled]);
  useEffect(() => {
    load();
  }, [load]);
  const changed =
    saved && draft
      ? ["takes", "asks", "wait"].filter((k) => draft[k] !== saved[k])
      : [];
  const save = async () => {
    const api = botsApi();
    if (!api || !changed.length) return;
    if (changed.includes("takes") && api.setTakesMcpTasks)
      await api.setTakesMcpTasks(workspaceId, draft.takes);
    if (changed.includes("asks") && api.setAsksTaskPassphrase)
      await api.setAsksTaskPassphrase(workspaceId, draft.asks);
    if (changed.includes("wait") && api.setApprovalWaitHours) {
      const res = await api.setApprovalWaitHours(
        workspaceId,
        Number(draft.wait),
      );
      if (res && res.error) throw new Error(res.error);
    }
    setSaved(draft);
  };
  const value = draft || { takes: false, asks: false, wait: WAIT_DEFAULT };
  return {
    loaded: !!draft,
    value: allTeams ? { ...value, takes: true } : value,
    allTeams,
    set: (k, v) => setDraft((d) => ({ ...(d || {}), [k]: v })),
    passphraseSet,
    // Back to what's saved (the window's Discard).
    discard: () => setDraft(saved),
    pending: changed.length
      ? Object.fromEntries(changed.map((k) => [k, draft[k]]))
      : {},
    count: changed.length,
    save,
  };
}
