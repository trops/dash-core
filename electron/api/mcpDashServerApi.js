/**
 * mcpDashServerApi.js
 *
 * IPC preload bridge for the hosted MCP Dash server.
 * Allows the renderer process to start/stop/query the MCP server.
 */
const { ipcRenderer } = require("electron");
const {
  MCP_DASH_SERVER_START,
  MCP_DASH_SERVER_STOP,
  MCP_DASH_SERVER_STATUS,
  MCP_DASH_SERVER_GET_TOKEN,
  MCP_DASH_SERVER_LIST_TOOLS,
  MCP_DASH_SERVER_SET_TOOL_ON,
  MCP_OTHER_COMPUTERS_GET,
  MCP_OTHER_COMPUTERS_SET_ON,
  MCP_OTHER_COMPUTERS_ADD,
  MCP_OTHER_COMPUTERS_REMOVE,
  MCP_OTHER_COMPUTERS_NEW_KEY,
  MCP_OTHER_COMPUTERS_GET_KEY,
} = require("../events");

const mcpDashServerApi = {
  /**
   * Start the MCP Dash server.
   * @param {number} [port] - Optional port override
   * @returns {Promise<{ success, port?, url?, error? }>}
   */
  startServer: (port) => ipcRenderer.invoke(MCP_DASH_SERVER_START, { port }),

  /**
   * Stop the MCP Dash server.
   * @returns {Promise<{ success, error? }>}
   */
  stopServer: () => ipcRenderer.invoke(MCP_DASH_SERVER_STOP, {}),

  /**
   * Get current server status.
   * @returns {Promise<{ running, enabled, port, connectionCount, uptime, toolCount, resourceCount }>}
   */
  getStatus: () => ipcRenderer.invoke(MCP_DASH_SERVER_STATUS, {}),

  /**
   * Get or create the bearer token for authentication.
   * @returns {Promise<string>}
   */
  getToken: () => ipcRenderer.invoke(MCP_DASH_SERVER_GET_TOKEN, {}),

  /**
   * Every tool the server offers, with its switch (DASH-37).
   * @returns {Promise<Array<{ name, description, group, groupLabel, on, defaultOff }>>}
   */
  listTools: () => ipcRenderer.invoke(MCP_DASH_SERVER_LIST_TOOLS, {}),

  /**
   * Turn one tool on or off; resolves to the new list.
   * @param {string} name
   * @param {boolean} on
   */
  setToolOn: (name, on) =>
    ipcRenderer.invoke(MCP_DASH_SERVER_SET_TOOL_ON, { name, on }),

  /**
   * Other computers that may ask team leads questions (DASH-371).
   * @returns {Promise<{ on, running, listening, problem, moved, url,
   *   certificate, computers: Array<{ id, name, address, lastUsedAt }> }>}
   *   `problem`: null | "port" | "network" | "failed". Never a key.
   */
  getOtherComputers: () => ipcRenderer.invoke(MCP_OTHER_COMPUTERS_GET, {}),

  /** Let them connect or not; resolves to the new state. */
  setOtherComputersOn: (on) =>
    ipcRenderer.invoke(MCP_OTHER_COMPUTERS_SET_ON, { on }),

  /** @returns {Promise<{ ok, field?, error?, state }>} */
  addOtherComputer: (name, address) =>
    ipcRenderer.invoke(MCP_OTHER_COMPUTERS_ADD, { name, address }),

  /** Its access ends at once; resolves to the new state. */
  removeOtherComputer: (id) =>
    ipcRenderer.invoke(MCP_OTHER_COMPUTERS_REMOVE, { id }),

  /** Its old key stops working at once; resolves to the new state. */
  newOtherComputerKey: (id) =>
    ipcRenderer.invoke(MCP_OTHER_COMPUTERS_NEW_KEY, { id }),

  /** One computer's key, for Copy key: `{ token }`, null when unreadable. */
  getOtherComputerKey: (id) =>
    ipcRenderer.invoke(MCP_OTHER_COMPUTERS_GET_KEY, { id }),

  /**
   * Subscribe to state-change notifications fired after any mutating
   * MCP tool call (create_*, add_*, apply_*, remove_*, update_*,
   * move_*, configure_*, set_*, delete_*, install_*). The callback
   * receives { toolName }. Use this to refresh renderer state (theme,
   * dashboards, widgets, providers) so MCP-driven changes are
   * reflected in the UI without requiring a manual reload.
   *
   * @param {(payload: { toolName: string }) => void} callback
   * @returns {() => void} unsubscribe function
   */
  onStateChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on("dash-mcp:state-changed", handler);
    return () => ipcRenderer.removeListener("dash-mcp:state-changed", handler);
  },
};

module.exports = mcpDashServerApi;
