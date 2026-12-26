/**
 * providerLink.js — links a Dash provider to its connected account
 * (DASH-351). mcpController asks for a transport and gets the client side of
 * an in-memory MCP server (actionToolsServer.js).
 *
 * The provider in providers.json holds `mcpConfig: { transport:
 * "openconnector", service, connectionId, connectionName }` and no secret;
 * the key or sign-in stays in OpenConnector's encrypted store.
 *
 * What a link may do comes from the SAVED provider, looked up by name, never
 * from the start call: a widget can send any config through startServer and
 * must not reach another account with it. The provider's allowed tools are
 * read again on every call, so a change in Settings counts at once.
 */
"use strict";

const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
const { createActionToolsServer } = require("./actionToolsServer");
const {
  tokenPolicyFor,
  allowedActionsOf,
  openAccountId,
} = require("./connectorTokenPolicy");

const TRANSPORT = "openconnector";

const isConnectorTransport = (mcpConfig) =>
  !!mcpConfig && mcpConfig.transport === TRANSPORT;

/**
 * @param {{ client: object,
 *   findProvider: (appId: string, name: string) => object|null }} deps
 */
function createProviderLinks({ client, findProvider }) {
  const actionsByService = new Map();
  const liveTokens = new Set();
  let cleaned = null;

  function savedProvider(appId, name) {
    const p = appId && name ? findProvider(appId, name) : null;
    if (!p || !isConnectorTransport(p.mcpConfig)) {
      throw new Error(`"${name}" isn't a connected account on this Mac.`);
    }
    return p;
  }

  async function actionsOf(service) {
    if (!actionsByService.has(service)) {
      const list = await client.listActions(service);
      actionsByService.set(service, Array.isArray(list) ? list : []);
    }
    return actionsByService.get(service);
  }

  /** The client side of a new link. Closing it revokes its token. */
  async function createTransport({ serverName, appId }) {
    const { service, connectionId } = savedProvider(
      appId,
      serverName,
    ).mcpConfig;

    // Once per launch: tokens a crash left behind stop working.
    cleaned = cleaned || client.revokeLeftovers(liveTokens);
    try {
      await cleaned;
    } catch (err) {
      cleaned = null;
      throw err;
    }

    const needsNoKey = connectionId === openAccountId(service);
    const connections = needsNoKey ? [] : await client.listConnections();
    if (!needsNoKey && !connections.some((c) => c && c.id === connectionId)) {
      throw new Error(
        `"${serverName}" needs its key or sign-in added on this Mac.`,
      );
    }

    const actions = await actionsOf(service);
    let token = null;
    let policyKey = null;
    let syncing = Promise.resolve();

    /** Keep the token to what the provider allows now. → allowed actions */
    async function sync() {
      const p = savedProvider(appId, serverName);
      if (p.mcpConfig.connectionId !== connectionId) {
        throw new Error(`"${serverName}" was connected again; restart it.`);
      }
      const policy = tokenPolicyFor({
        service,
        connectionId,
        actions,
        allowedTools: p.allowedTools,
      });
      const key = JSON.stringify(policy);
      if (!token) {
        token = await client.createToken(serverName, policy);
        liveTokens.add(token.id);
      } else if (key !== policyKey) {
        await client.updateToken(token.id, policy);
      }
      policyKey = key;
      return allowedActionsOf(actions, p.allowedTools);
    }
    // One at a time, so two calls never make two tokens.
    const listAllowed = () => {
      const next = syncing.then(sync, sync);
      syncing = next.catch(() => {});
      return next;
    };

    await listAllowed();
    const server = createActionToolsServer({
      serverName,
      listAllowed,
      run: (action, input) =>
        client.runAs(
          token.token,
          needsNoKey ? null : connectionId,
          action.id,
          input,
        ),
    });
    server.onclose = () => {
      if (!token) return;
      const { id } = token;
      liveTokens.delete(id);
      client.revokeToken(id).catch(() => {});
    };
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    return clientSide;
  }

  /**
   * Its provider was deleted: delete the stored key or sign-in too, unless
   * another provider still uses it (a rename saves the new name first).
   */
  async function forget(mcpConfig, remaining = []) {
    if (!isConnectorTransport(mcpConfig)) return false;
    const { service, connectionId, connectionName } = mcpConfig;
    const used = remaining.some(
      (p) =>
        p &&
        isConnectorTransport(p.mcpConfig) &&
        p.mcpConfig.connectionId === connectionId,
    );
    if (used || !connectionId || !connectionName) return false;
    await client.disconnect(service, connectionName);
    return true;
  }

  /**
   * The add-provider form's test, before anything is saved: checks the key
   * with the service and lists its actions. The account is removed again;
   * saving connects it for good. Nothing can be run through it.
   */
  async function createTestTransport({ serverName, service, credentials }) {
    const { apiKey, ...extra } = credentials;
    const actions = await actionsOf(service);
    const account = await client.connectWithApiKey(service, apiKey, extra);
    const made = (await client.listConnections()).find(
      (c) => c && c.id === account.id,
    );
    const alias = (made || account).connectionName || (made || account).alias;
    await client.disconnect(service, alias);
    const server = createActionToolsServer({
      serverName,
      listAllowed: async () => actions,
      run: async () => ({
        ok: false,
        status: 400,
        body: { message: "Save the connection first." },
      }),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    return clientSide;
  }

  /** A new key for its account, as typed on the connection's page. */
  async function replaceKey({ service, connectionId }, credentials) {
    const { apiKey, ...extra } = credentials;
    if (!apiKey) throw new Error("Type the key too.");
    await client.replaceApiKey(service, connectionId, apiKey, extra);
  }

  return { createTransport, createTestTransport, forget, replaceKey };
}

// The one set setupConnectorIpc makes.
let links = null;
const setProviderLinks = (l) => {
  links = l;
};

/** For mcpController: refused in an app that never set connectors up. */
async function createConnectorTransport({
  serverName,
  appId,
  mcpConfig,
  credentials,
}) {
  if (!links)
    throw new Error("This version of Dash can't connect apps this way.");
  // A key typed and not saved yet, for a new account or one's new key.
  if (isConnectorTransport(mcpConfig) && credentials && credentials.apiKey) {
    return links.createTestTransport({
      serverName,
      service: mcpConfig.service,
      credentials,
    });
  }
  return links.createTransport({ serverName, appId });
}

/** A connector config with no account yet: what the add form sends. */
const isNewAccount = (mcpConfig) =>
  isConnectorTransport(mcpConfig) && !mcpConfig.connectionId;

/** Saving a connected account with something typed in its Sign-in. */
const isKeyChange = (mcpConfig, credentials) =>
  isConnectorTransport(mcpConfig) &&
  !!mcpConfig.connectionId &&
  Object.values(credentials || {}).some(Boolean);

/** Its new key goes to OpenConnector, never into providers.json. */
const replaceAccountKey = async (mcpConfig, credentials) => {
  if (!links)
    throw new Error("This version of Dash can't connect apps this way.");
  await links.replaceKey(mcpConfig, credentials);
};

/** The connectors as MCP catalog rows; [] in a build without the helper. */
const connectorCatalog = () => (links && links.entries) || [];

/** For providerController.saveProvider: a new account's key goes to
 * OpenConnector, never into providers.json. Answers as saveProvider does. */
async function saveNewAccount({ mcpConfig, credentials, ...rest }) {
  if (!links) {
    return {
      error: true,
      message: "This version of Dash can't connect apps this way.",
    };
  }
  try {
    const { apiKey, ...extra } = credentials || {};
    await links.connect({
      ...rest,
      // Everything the app can do; each bot asks before it changes anything.
      allowedTools: rest.allowedTools || "all",
      service: mcpConfig.service,
      apiKey,
      extra,
    });
    return { success: true, providerName: rest.name };
  } catch (err) {
    return { error: true, message: err.message };
  }
}

/** For providerController.deleteProvider: never throws, logs no config. */
function forgetConnectedAccount(mcpConfig, remaining) {
  if (!links || !isConnectorTransport(mcpConfig)) return;
  links.forget(mcpConfig, remaining).catch((err) => {
    console.warn(`[connectors] couldn't remove an account: ${err.message}`);
  });
}

module.exports = {
  TRANSPORT,
  isNewAccount,
  isKeyChange,
  replaceAccountKey,
  connectorCatalog,
  saveNewAccount,
  forgetConnectedAccount,
  isConnectorTransport,
  createProviderLinks,
  setProviderLinks,
  createConnectorTransport,
};
