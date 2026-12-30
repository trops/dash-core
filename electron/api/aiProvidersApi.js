/**
 * aiProvidersApi.js — the AI providers the user has saved (DASH-356), as
 * mainApi.aiProviders. A key goes in through add and update and never comes
 * back. Handlers and answers: llm/aiProviderIpc.js.
 */
const { ipcRenderer } = require("electron");

const aiProvidersApi = {
  list: (appId) => ipcRenderer.invoke("ai-providers:list", appId),
  add: (appId, input) => ipcRenderer.invoke("ai-providers:add", appId, input),
  update: (appId, id, input) =>
    ipcRenderer.invoke("ai-providers:update", appId, id, input),
  refresh: (appId, id) => ipcRenderer.invoke("ai-providers:refresh", appId, id),
  remove: (appId, id) => ipcRenderer.invoke("ai-providers:remove", appId, id),
};

module.exports = aiProvidersApi;
