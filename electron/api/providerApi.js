/**
 * providerApi.js
 *
 * Handle provider (credentials) management - save, load, list providers
 * Communicates with main process via IPC to handle encryption and file storage
 */
const { ipcRenderer } = require("electron");
const {
  PROVIDER_SAVE,
  PROVIDER_LIST,
  PROVIDER_LIST_SUMMARIES,
  PROVIDER_GET,
  PROVIDER_DELETE,
  PROVIDER_APPROVE_RUN,
  PROVIDER_MARK_SET_UP,
} = require("../events");

const providerApi = {
  /**
   * saveProvider
   * Save a new provider with encrypted credentials to providers.json
   * Promise-based version
   *
   * @param {String} appId - the appId specified in the dash initialization
   * @param {String} providerName - user-defined name (e.g., "Algolia Production")
   * @param {String} providerType - provider type (e.g., "algolia", "slack")
   * @param {Object} credentials - credentials object (shape depends on provider type)
   * @param {String} providerClass - "credential" (default) or "mcp"
   * @param {Object} mcpConfig - MCP server config (only for providerClass "mcp")
   * @param {String[]|null} allowedTools - optional list of allowed tool names (MCP only)
   * @param {Object} wsConfig - WebSocket config (only for providerClass "websocket")
   * @returns {Promise}
   */
  saveProvider: (
    appId,
    providerName,
    providerType,
    credentials,
    providerClass = "credential",
    mcpConfig = null,
    allowedTools = null,
    wsConfig = null,
    // `undefined` (not `false`) means "don't touch the existing flag".
    // The controller uses this to distinguish "caller didn't pass a
    // value, preserve what's on disk" from "caller explicitly unset it".
    isDefaultForType = undefined,
    // The old name when this save renames the provider (its sign-in moves).
    renamedFrom = null,
  ) =>
    ipcRenderer.invoke(PROVIDER_SAVE, {
      appId,
      providerName,
      providerType,
      credentials,
      providerClass,
      mcpConfig,
      allowedTools,
      wsConfig,
      isDefaultForType,
      renamedFrom,
    }),

  /**
   * listProviders
   * Get list of all available providers with decrypted credentials
   * Promise-based version
   *
   * @param {String} appId - the appId specified in the dash initialization
   * @returns {Promise<Array>} Array of provider objects with name, type, credentials
   */
  listProviders: (appId) => ipcRenderer.invoke(PROVIDER_LIST, { appId }),

  /** The user's providers and their approved tools, nothing decrypted. */
  listSummaries: (appId) =>
    ipcRenderer.invoke(PROVIDER_LIST_SUMMARIES, { appId }),

  /**
   * getProvider
   * Get a specific provider by name with decrypted credentials
   * Promise-based version
   *
   * @param {String} appId - the appId specified in the dash initialization
   * @param {String} providerName - the provider name to retrieve
   * @returns {Promise<Object>} Provider object with name, type, credentials
   */
  getProvider: (appId, providerName) =>
    ipcRenderer.invoke(PROVIDER_GET, { appId, providerName }),

  /**
   * deleteProvider
   * Delete a provider from providers.json
   * Promise-based version
   *
   * @param {String} appId - the appId specified in the dash initialization
   * @param {String} providerName - the provider name to delete
   * @returns {Promise}
   */
  deleteProvider: (appId, providerName) =>
    ipcRenderer.invoke(PROVIDER_DELETE, { appId, providerName }),

  /**
   * A program that came with a loaded profile runs only after the user
   * OKs it (Providers › Allow). → { success } | { error, message }
   */
  approveRun: (appId, providerName) =>
    ipcRenderer.invoke(PROVIDER_APPROVE_RUN, { appId, providerName }),

  /** Signed in on this Mac: a provider from a profile is set up now. */
  markSetUp: (appId, providerName) =>
    ipcRenderer.invoke(PROVIDER_MARK_SET_UP, { appId, providerName }),

  /** Dash learned which tools a connection has: list them again. */
  onToolsNoted: (callback) => {
    const heard = () => callback();
    ipcRenderer.on("provider:tools-noted", heard);
    return () => ipcRenderer.removeListener("provider:tools-noted", heard);
  },

  /**
   * listProvidersForApplication
   * Get list of all available providers with decrypted credentials
   * Event-listener-based version for use with ElectronDashboardApi
   *
   * @param {String} appId - the appId specified in the dash initialization
   */
  listProvidersForApplication: (appId) => {
    ipcRenderer
      .invoke(PROVIDER_LIST, { appId })
      .then((result) => {
        // Emit the event for ElectronDashboardApi to listen to
        ipcRenderer.send("PROVIDER_LIST_COMPLETE", result);
      })
      .catch((error) => {
        ipcRenderer.send("PROVIDER_LIST_ERROR", {
          error: error.message,
        });
      });
  },

  /**
   * saveProviderForApplication
   * Save a new provider with encrypted credentials to providers.json
   * Event-listener-based version for use with ElectronDashboardApi
   */
  saveProviderForApplication: (
    appId,
    providerName,
    providerType,
    credentials,
  ) => {
    ipcRenderer
      .invoke(PROVIDER_SAVE, {
        appId,
        providerName,
        providerType,
        credentials,
      })
      .then((result) => {
        ipcRenderer.send("PROVIDER_SAVE_COMPLETE", result);
      })
      .catch((error) => {
        ipcRenderer.send("PROVIDER_SAVE_ERROR", {
          error: error.message,
        });
      });
  },

  /**
   * getProviderForApplication
   * Get a specific provider by name with decrypted credentials
   * Event-listener-based version for use with ElectronDashboardApi
   */
  getProviderForApplication: (appId, providerName) => {
    ipcRenderer
      .invoke(PROVIDER_GET, { appId, providerName })
      .then((result) => {
        ipcRenderer.send("PROVIDER_GET_COMPLETE", result);
      })
      .catch((error) => {
        ipcRenderer.send("PROVIDER_GET_ERROR", {
          error: error.message,
        });
      });
  },

  /**
   * deleteProviderForApplication
   * Delete a provider from providers.json
   * Event-listener-based version for use with ElectronDashboardApi
   */
  deleteProviderForApplication: (appId, providerName) => {
    ipcRenderer
      .invoke(PROVIDER_DELETE, { appId, providerName })
      .then((result) => {
        ipcRenderer.send("PROVIDER_DELETE_COMPLETE", result);
      })
      .catch((error) => {
        ipcRenderer.send("PROVIDER_DELETE_ERROR", {
          error: error.message,
        });
      });
  },
};

module.exports = providerApi;
