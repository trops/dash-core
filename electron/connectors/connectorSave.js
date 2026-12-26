/**
 * connectorSave.js — the parts of saving a provider that differ for an app
 * connected through OpenConnector (DASH-351): its key goes there, never into
 * providers.json.
 */
"use strict";

const providerLink = require("./providerLink");

/** One a loaded profile brought, with no key here yet. */
const isWaiting = (p) =>
  !!p && !!p.needsSetup && providerLink.isNewAccount(p.mcpConfig);

/** Whether one of these has its account: nothing left to set up. */
const isConnected = (mcpConfig) =>
  providerLink.isConnectorTransport(mcpConfig) && !!mcpConfig.connectionId;

/**
 * A save that sends a key to OpenConnector, or null when it's an ordinary
 * save.
 * @param {object} controller  providerController
 * @param {any[]} args  saveProvider's own
 */
function saveKey(controller, args) {
  const [win, appId, name, type, credentials, cls, mcpConfig] = args;
  const [allowedTools, wsConfig, isDefaultForType, renamedFrom] = args.slice(7);
  if (providerLink.isNewAccount(mcpConfig)) {
    // One a profile brought keeps waiting for its key through other saves
    // (a new name, its tools).
    const typed = Object.values(credentials || {}).some(Boolean);
    const waits = () =>
      controller
        .listProviderSummaries(win, appId)
        .providers.some(
          (p) => p.name === (renamedFrom || name) && p.waitingForKey,
        );
    if (!typed && waits()) return null;
    return providerLink.saveNewAccount({
      appId,
      name,
      mcpConfig,
      credentials,
      allowedTools,
      isDefaultForType,
    });
  }
  // A new key for one: checked first, then the rest is saved without it.
  if (!providerLink.isKeyChange(mcpConfig, credentials)) return null;
  return providerLink
    .replaceAccountKey(mcpConfig, credentials)
    .then(() =>
      controller.saveProvider(
        win,
        appId,
        name,
        type,
        {},
        cls,
        mcpConfig,
        allowedTools,
        wsConfig,
        isDefaultForType,
        renamedFrom,
        true,
      ),
    )
    .catch((err) => ({ error: true, message: err.message }));
}

module.exports = { isWaiting, isConnected, saveKey };
