/**
 * appPaths.js
 *
 * Paths to an app's data files: <userData>/Dashboard/<appId>/<file>.
 * A kind a profile shares can be in another profile's folder (dataFolders.js).
 */
const { app } = require("electron");
const path = require("path");
const { appFile } = require("./dataFolders");

const appName = "Dashboard";

function getAppDataDir(appId) {
  return path.join(app.getPath("userData"), appName, appId);
}

function getAppFilePath(appId, filename) {
  return appFile(appId, filename);
}

module.exports = { getAppDataDir, getAppFilePath };
