/**
 * flag.js — the one place the connector gateway spike (DASH-351) checks
 * whether it is on. Off (the default), Dash behaves exactly as before:
 * nothing in electron/connectors runs, and no IPC is registered.
 */
"use strict";

const FLAG = "DASH_EXPERIMENTAL_CONNECTORS";

/** @param {NodeJS.ProcessEnv} [env] */
function connectorsEnabled(env = process.env) {
  return env[FLAG] === "1";
}

module.exports = { FLAG, connectorsEnabled };
