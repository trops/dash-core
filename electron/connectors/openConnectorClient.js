/**
 * openConnectorClient.js — the OpenConnector calls Dash makes (DASH-351
 * spike, E2): connect an account, list a service's actions, and make, change
 * and revoke the limited token each Dash provider runs with.
 *
 * Goes through the host, which adds the admin token itself. Only
 * `createToken` returns a secret, for providerLink.js, which keeps it in
 * memory. Errors carry OpenConnector's message, never the request.
 */
"use strict";

const TOKEN_PREFIX = "dash:";

function fail(res, what) {
  const b = res && res.body;
  const message =
    (b && b.error && b.error.message) ||
    (b && b.message) ||
    `HTTP ${res.status}`;
  const err = new Error(`${what}: ${message}`);
  err.code = (b && ((b.error && b.error.code) || b.errorCode)) || null;
  err.status = res.status;
  return err;
}

const seg = encodeURIComponent;

/** @param {{ ensureStarted: Function, request: Function }} host */
function createOpenConnectorClient(host) {
  async function call(what, pathname, opts) {
    await host.ensureStarted();
    const res = await host.request(pathname, opts);
    if (!res.ok) throw fail(res, what);
    const b = res.body;
    return b && b.success === true && "data" in b ? b.data : b;
  }

  const admin = (what, pathname, opts = {}) =>
    call(what, pathname, { ...opts, admin: true });

  return {
    /** Checked with the service before it's saved. → { id, status, … } */
    connectWithApiKey: (service, apiKey, extra) =>
      admin(
        `Couldn't connect ${service}`,
        `/v1/connections/${seg(service)}/connect/api-key`,
        { method: "POST", body: { apiKey, ...(extra ? { extra } : {}) } },
      ),

    listConnections: () => admin("Couldn't list accounts", "/v1/connections"),

    disconnect: async (service, connectionName) =>
      admin(
        `Couldn't disconnect ${service}`,
        `/api/connections/${seg(service)}`,
        {
          method: "DELETE",
          body: { connectionName },
        },
      ),

    // The catalog answers to the runtime token, not the admin one.
    listActions: (service) =>
      call(
        `Couldn't read ${service}'s actions`,
        `/v1/actions?service=${seg(service)}`,
      ),

    createToken: async (name, policy) => {
      const made = await admin("Couldn't make a token", "/api/runtime-tokens", {
        method: "POST",
        body: { name: TOKEN_PREFIX + name, ...policy },
      });
      return { id: made.record.id, token: made.token };
    },

    updateToken: (id, policy) =>
      admin("Couldn't change a token", `/api/runtime-tokens/${seg(id)}`, {
        method: "PUT",
        body: policy,
      }),

    revokeToken: (id) =>
      admin("Couldn't revoke a token", `/api/runtime-tokens/${seg(id)}`, {
        method: "DELETE",
      }),

    /** Tokens a crash left behind: nothing holds them, so none should work. */
    revokeLeftovers: async (keep = new Set()) => {
      const list = await admin("Couldn't list tokens", "/api/runtime-tokens");
      const old = (Array.isArray(list) ? list : []).filter(
        (t) => t && String(t.name).startsWith(TOKEN_PREFIX) && !keep.has(t.id),
      );
      for (const t of old) {
        await admin(
          "Couldn't revoke a token",
          `/api/runtime-tokens/${seg(t.id)}`,
          {
            method: "DELETE",
          },
        );
      }
      return old.length;
    },

    /** One action, as the provider: its own token, its own account. */
    runAs: async (token, connectionId, actionId, input) => {
      await host.ensureStarted();
      return host.request(`/v1/actions/${seg(actionId)}`, {
        method: "POST",
        body: { input },
        token,
        headers: { "x-oo-connector-app-id": connectionId },
      });
    },
  };
}

module.exports = { createOpenConnectorClient, TOKEN_PREFIX };
