/**
 * botConnectionMethods.js — a run's connections for the bot controller,
 * spread into botController like botSkillMethods: starts them, and gives
 * the run their tools (a bot's, and a team lead's the user gave it).
 */
"use strict";

const {
  ensureBotServers,
  resolveBotTools,
  leftOutWarnings,
} = require("../bots/toolSources");
const { onePerType } = require("../../src/utils/serviceAccounts");

module.exports = {
  /**
   * The tools of a bot's own connections, started if they aren't running,
   * each call held to what the connection and the bot allow.
   * `reserved`: Dash's own tools, whose names a connection's never takes.
   */
  async _resolveProviderTools(bot, runOpts, reserved) {
    // One provider of each type (DASH-353), however a second one got here
    // (an edited file, a loaded profile, an older bot): the rest aren't
    // started, and get no tools and no git sign-in.
    const known = this._providerList();
    const { used, skipped } = onePerType(bot.mcpServers, known);
    const runBot = skipped.length ? { ...bot, mcpServers: used } : bot;
    if (this._mcp && this._mcp.startServer && this._providers) {
      const win = this._getMainWindow();
      const { failed } = await ensureBotServers({
        bot: runBot,
        connected: this._connectedServers(),
        getProvider: async (name) =>
          this._providers.getProvider(win, this._appId, name),
        startServer: (name, mcpConfig, credentials, workspaceId) =>
          this._mcp.startServer(
            win,
            name,
            mcpConfig,
            credentials,
            workspaceId,
            null,
            this._appId,
          ),
      });
      for (const f of failed) {
        this._runWarning(bot, runOpts, {
          type: "warning",
          // Short; the server's own error is the detail (shown under it).
          message: `${f.serverName} couldn't start, so its tools aren't available this run.`,
          provider: f.serverName,
          detail: f.message,
        });
      }
    }
    // Each provider's declared tools (Settings → Providers) are the ceiling;
    // the bot's toolSelections narrow within them.
    const { tools, toolServer, allowedFor, clashes } = resolveBotTools({
      bot: runBot,
      connected: this._connectedServers(),
      providerLimits: this._providerToolLimits(),
      reserved: reserved.map((tool) => tool.name),
    });
    for (const w of leftOutWarnings(skipped, clashes)) {
      this._runWarning(bot, runOpts, { type: "warning", ...w });
    }
    // Claude connectors from the user's Claude account: the bot's Claude
    // Code run reaches them itself; Dash says which and gates each call.
    const linked = await this._resolveConnectors(bot, runOpts);
    Object.assign(toolServer, linked.toolServer);
    // Remembered per bot so _callTool can hard-enforce the same whitelist.
    this._allowedByBot.set(bot.id, { ...allowedFor, ...linked.allowedFor });
    return {
      tools,
      toolServer,
      linked,
      runBot,
      leftOut: [
        ...skipped.map((s) => ({ provider: s.name, using: s.using })),
        ...clashes.map((c) => ({
          ...c,
          type: (known.find((p) => p.name === c.provider) || {}).type || null,
        })),
      ],
    };
  },
};
