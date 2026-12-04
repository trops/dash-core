/**
 * botGrants.js — Privacy & Security's bots (DASH-96).
 *
 * The grant store holds widgets' grants and bots' "Always allow" grants
 * (keyed by bot id, electron/bots/rememberGrant.js) side by side. A bot has
 * no manifest, so read as a widget every bot tool looked stale. This splits
 * them: widget rows go on as before; each bot grant becomes a bot entry
 * with its name, or flagged when its bot no longer exists.
 *
 * Pure.
 */

const BOT_ID_RE = /^bot_/;

const hasServers = (granted) =>
  !!(
    granted &&
    granted.servers &&
    typeof granted.servers === "object" &&
    Object.keys(granted.servers).length
  );

/**
 * @param {object[]} rows   widgetMcp.listAll() rows: { widgetId, granted, … }
 * @param {object[]} bots   the user's bots and the Dash team's ({ id, name })
 * @returns {{ widgetRows: object[], botGrants: { botId, name, exists,
 *   servers: string[] }[] }} bot entries by name, the deleted ones last
 */
export function splitBotGrants(rows = [], bots = []) {
  const byId = new Map(
    (bots || []).filter((b) => b && b.id).map((b) => [String(b.id), b]),
  );
  const widgetRows = [];
  const botGrants = [];
  for (const row of rows || []) {
    const id = row && row.widgetId != null ? String(row.widgetId) : "";
    const bot = byId.get(id);
    if (!bot && !BOT_ID_RE.test(id)) {
      widgetRows.push(row);
      continue;
    }
    // A bot with nothing granted has nothing to show here.
    if (!hasServers(row.granted)) continue;
    botGrants.push({
      botId: id,
      name: bot ? bot.name || id : id,
      exists: !!bot,
      servers: Object.keys(row.granted.servers).sort(),
    });
  }
  botGrants.sort((a, b) =>
    a.exists !== b.exists
      ? a.exists
        ? -1
        : 1
      : String(a.name).localeCompare(String(b.name)),
  );
  return { widgetRows, botGrants };
}

/** "Spool Designer will ask again before using these tools." */
export function askAgainText(name) {
  return `${name || "This bot"} will ask again before using these tools.`;
}

/** The list's selection key for a bot. */
export const botKey = (botId) => `bot:${botId}`;

export default splitBotGrants;
