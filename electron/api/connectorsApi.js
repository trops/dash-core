/**
 * connectorsApi.js — renderer side of the connector gateway (DASH-351).
 * Only `actions` has a screen (a connection's Tools it may use); the rest is
 * for the DevTools console and the demo script. Nothing it returns contains
 * a token or key.
 */
const { ipcRenderer } = require("electron");

const connectorsApi = {
  status: () => ipcRenderer.invoke("connectors:status"),
  start: () => ipcRenderer.invoke("connectors:start"),
  runAction: (actionId, input) =>
    ipcRenderer.invoke("connectors:run-action", actionId, input),
  connect: (input) => ipcRenderer.invoke("connectors:connect", input),
  actions: (service) => ipcRenderer.invoke("connectors:actions", service),
};

module.exports = connectorsApi;
