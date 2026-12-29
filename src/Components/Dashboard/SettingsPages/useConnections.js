import { useEffect, useMemo, useState } from "react";
import {
  accountChanges,
  botAccountsToSave,
  botPickChanges,
  buildConnections,
} from "./connections";
import { shownBots } from "../../Bots/teamUtils";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/**
 * The dashboard's team (its bots) and Settings › AI (the main LLM: LLM
 * connectors need the Claude subscription), read once when the window
 * opens.
 */
function useTeam(workspaceId) {
  const [bots, setBots] = useState([]);
  const [ai, setAi] = useState(null);
  useEffect(() => {
    const b = botsApi();
    if (!b || workspaceId === undefined || workspaceId === null)
      return undefined;
    let alive = true;
    Promise.resolve(b.list ? b.list() : [])
      .then((list) => {
        // buildConnections picks this dashboard's team from them.
        if (alive) setBots(shownBots(list));
      })
      .catch(() => {});
    Promise.resolve(b.getSettings ? b.getSettings() : null)
      .then((st) => {
        if (alive) setAi((st && st.aiResolved) || null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [workspaceId]);
  return { bots, ai };
}

/**
 * useConnections — Dashboard settings › Connections' state (DASH-335): the
 * services (connections.js), what's staged (the dashboard's account per
 * service, each bot's own pick), and how many changes wait for Save. Both
 * are saved with the dashboard (onSaveAll's `accounts` and `botAccounts`).
 *
 * @param {object} workspace
 * @param {Array} bindings  the widgets' provider rows, staged picks applied
 * @param {object|Array} appProviders
 */
export function useConnections(workspace, bindings, appProviders) {
  const [accounts, setAccounts] = useState({});
  const [botPicks, setBotPicks] = useState({});
  const team = useTeam(workspace ? workspace.id : null);

  const services = useMemo(
    () =>
      buildConnections({
        workspace,
        bindings,
        bots: team.bots,
        appProviders,
        ai: team.ai,
        accounts,
        botPicks,
      }),
    [workspace, bindings, team.bots, team.ai, appProviders, accounts, botPicks],
  );
  const accountsToSave = accountChanges(services, accounts);
  // Only when something on Connections changed: then every listed bot's
  // picks are written, so Connections manages them from then on.
  const pickChanges = botPickChanges(services, botPicks);
  const changeCount = Object.keys(accountsToSave).length + pickChanges.length;

  return {
    services,
    accountsToSave,
    botAccountsToSave: changeCount ? botAccountsToSave(services) : {},
    changeCount,
    // Widgets on this dashboard that need an account and have none.
    widgetsMissing: services.reduce(
      (n, svc) => n + svc.widgets.filter((w) => w.needs).length,
      0,
    ),
    attention: services.some((svc) => svc.missing),
    // "Default for this dashboard": one account for the service.
    stageAccount(type, name) {
      setAccounts((prev) => ({ ...prev, [type]: name || "" }));
    },
    // A bot's own pick on this dashboard ("" follows the dashboard).
    stageBotPick(botId, type, value) {
      setBotPicks((prev) => ({
        ...prev,
        [botId]: { ...(prev[botId] || {}), [type]: value || "" },
      }));
    },
    discard() {
      setAccounts({});
      setBotPicks({});
    },
  };
}
