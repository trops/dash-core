/**
 * dataFolders.js — where each kind of a profile's data is kept.
 *
 * A profile has its own data folder (Electron's userData). Some kinds can
 * be another profile's instead (docs/requirements/prd/dash-profiles.md,
 * US-6 step 3): then Dash reads and writes them in that profile's folder.
 * Only one profile is open at a time, so both use the same files and there
 * is nothing to copy or keep in step.
 *
 * The app says which at start, before anything opens a file:
 *   globalThis.__dashDataFolders = { connections: "/…", … }
 * A kind it doesn't name is the open profile's own.
 *
 *   connections  providers, AI providers, connector accounts, their keys
 *                and sign-ins
 *   skills       skills and saved checks
 *   themes
 *   widgets
 *   account      the Dash account's sign-in
 *   computer     never a profile's: the list of AI models, downloaded
 *                build libraries
 */
"use strict";

const path = require("path");

const KINDS = [
  "connections",
  "skills",
  "themes",
  "widgets",
  "account",
  "computer",
];

/** Files beside the dashboards' (<folder>/Dashboard/<appId>/) that can be shared. */
const KIND_OF_FILE = {
  "providers.json": "connections",
  "provider-holds.json": "connections",
  "connection-tools.json": "connections",
  "themes.json": "themes",
};

/** The other folder a kind is in; undefined when it's the open profile's own. */
function sharedFolder(kind) {
  if (!KINDS.includes(kind)) throw new Error(`Unknown kind of data: ${kind}`);
  const shared = globalThis.__dashDataFolders;
  return (shared && shared[kind]) || undefined;
}

/** The folder a kind is in. */
function dataFolder(kind, app) {
  return (
    sharedFolder(kind) || (app || require("electron").app).getPath("userData")
  );
}

/** One app's file beside its dashboards, wherever its kind is. */
function appFile(appId, filename, app = require("electron").app) {
  const kind = KIND_OF_FILE[filename];
  const root = kind ? dataFolder(kind, app) : app.getPath("userData");
  return path.join(root, "Dashboard", appId, filename);
}

module.exports = { KINDS, KIND_OF_FILE, dataFolder, sharedFolder, appFile };
