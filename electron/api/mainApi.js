/**
 * mainApi.js
 *
 * Factory for creating the main API object exposed to the renderer via contextBridge.
 * All APIs are included by default. Additional template-specific APIs
 * can be added via the extensions parameter.
 *
 * Usage in template's preload.js:
 *
 *   const { defaultMainApi } = require("@trops/dash-core/electron");
 *   contextBridge.exposeInMainWorld("mainApi", defaultMainApi);
 */
const { ipcRenderer, shell } = require("electron");

// Listeners added with mainApi.on, by the id it returns.
let _nextListenerId = 0;
const _listeners = new Map();
const secureStoreApi = require("./secureStoreApi");
const workspaceApi = require("./workspaceApi");
const layoutApi = require("./layoutApi");
const dataApi = require("./dataApi");
const settingsApi = require("./settingsApi");
const dialogApi = require("./dialogApi");
const widgetApi = require("./widgetApi");
const providerApi = require("./providerApi");
const mcpApi = require("./mcpApi");
const registryApi = require("./registryApi");
const themeApi = require("./themeApi");
const algoliaApi = require("./algoliaApi");
const openaiApi = require("./openaiApi");
const menuItemsApi = require("./menuItemsApi");
const llmApi = require("./llmApi");
const dashboardConfigApi = require("./dashboardConfigApi");
const dashboardRatingsApi = require("./dashboardRatingsApi");
const registryAuthApi = require("./registryAuthApi");
const sessionApi = require("./sessionApi");
const notificationApi = require("./notificationApi");
const issuesApi = require("./issuesApi");
const goalsApi = require("./goalsApi");
const skillsApi = require("./skillsApi");
const connectorsApi = require("./connectorsApi");
const aiProvidersApi = require("./aiProvidersApi");
const checkLibraryApi = require("./checkLibraryApi");
const stepBuilderApi = require("./stepBuilderApi");
const flowsApi = require("./flowsApi");
const schedulerApi = require("./schedulerApi");
const themeFromUrlApi = require("./themeFromUrlApi");
const webSocketApi = require("./webSocketApi");
const mcpDashServerApi = require("./mcpDashServerApi");
const publisherKeyApi = require("./publisherKeyApi");
const onboardingApi = require("./onboardingApi");
const exportApi = require("./exportApi");
const profileApi = require("./profileApi");

// Events constants
const events = require("../events");

/**
 * Create the main API object with core APIs and optional extensions.
 *
 * @param {Object} extensions - Additional API namespaces to merge (e.g., { algolia: algoliaApi })
 * @returns {Object} The complete mainApi object
 */
function createMainApi(extensions = {}) {
  const mainApi = {
    // the main application identifier to STORE the data in the application folder.
    appId: null,

    setAppId: (appId) => {
      console.log("setting appId in the api ", appId);
      mainApi.appId = appId;
    },

    // keep these for general use
    // → an id for removeListener: across the contextBridge a function
    // arrives as a new copy on each call, so removing it by the function
    // never matches the one added.
    on: (event, fn) => {
      ipcRenderer.addListener(event, fn);
      const id = String(++_nextListenerId);
      _listeners.set(id, { event, fn });
      return id;
    },
    removeAllListeners: (name = null) => {
      // can remove all listeners for event
      if (name) ipcRenderer.removeAllListeners(name);
    },
    removeListener: (name, idOrFn) => {
      const entry = _listeners.get(idOrFn);
      if (entry) {
        _listeners.delete(idOrFn);
        return ipcRenderer.removeListener(entry.event, entry.fn);
      }
      return ipcRenderer.removeListener(name, idOrFn);
    },

    // Core APIs
    secureStoreApi: secureStoreApi,
    workspace: workspaceApi,
    layout: layoutApi,
    themes: themeApi,
    data: { appId: null, ...dataApi },
    settings: settingsApi,
    dialog: dialogApi,
    widgets: widgetApi,
    providers: providerApi,
    mcp: mcpApi,
    registry: registryApi,

    // The running app's version (Settings › App info). The app registers
    // the "app:get-version" handler (dash-electron public/electron.js).
    app: {
      getVersion: () => ipcRenderer.invoke("app:get-version"),
      // macOS: open System Settings › Privacy & Security › Local Network
      // (a server on the local network was blocked). The address is fixed
      // in the main process — the renderer never names one.
      openLocalNetworkSettings: () =>
        ipcRenderer.invoke("app:open-local-network-settings"),
    },

    shell: {
      openPath: (path) => shell.openPath(path),
      // Opens the file's folder with the file selected; never opens it.
      showItemInFolder: (path) => shell.showItemInFolder(String(path || "")),
      openExternal: (url) => {
        if (
          typeof url === "string" &&
          (url.startsWith("http://") || url.startsWith("https://"))
        ) {
          return shell.openExternal(url);
        }
      },
    },

    // Copy buttons (DASH-183): Electron's clipboard, which needs no
    // permission. navigator.clipboard asks for "clipboard-sanitized-write",
    // and the app's permission handler refuses all but notifications, so
    // its writeText fails and nothing was copied.
    // Electron 44 removed `clipboard` from renderers, preloads included
    // (DASH-352), so the copy happens in the main process: the app
    // registers "clipboard:write-text" (dash-electron public/electron.js).
    // Resolves true when copied; rejects when the app has no handler, and
    // copyText (utils/copyText.js) then tries the next way.
    clipboard: {
      writeText: (text) =>
        ipcRenderer.invoke(
          "clipboard:write-text",
          String(text == null ? "" : text),
        ),
    },

    // included these in the bridge
    events: { ...events },

    publicEvents: events.public,

    pathPlugins: "",

    // LLM
    llm: llmApi,

    // APIs previously in template
    algolia: algoliaApi,
    openai: openaiApi,
    menuItems: menuItemsApi,
    dashboardConfig: dashboardConfigApi,
    dashboardRatings: dashboardRatingsApi,
    registryAuth: registryAuthApi,
    publisherKey: publisherKeyApi,
    onboarding: onboardingApi,
    export: exportApi,
    profiles: profileApi,
    session: sessionApi,
    notifications: notificationApi,
    issues: issuesApi,
    goals: goalsApi,
    skills: skillsApi,
    // Connector gateway spike (DASH-351); handlers only with the flag on.
    connectors: connectorsApi,
    // The AI providers bots run on (DASH-356); not connections.
    aiProviders: aiProvidersApi,
    // The workflow checks library (DASH-350).
    checkLibrary: checkLibraryApi,
    stepBuilder: stepBuilderApi,
    flows: flowsApi,
    scheduler: schedulerApi,
    themeFromUrl: themeFromUrlApi,
    webSocket: webSocketApi,
    mcpDashServer: mcpDashServerApi,

    widgetEvent: {
      // meta.workspaceId = the publishing dashboard (bot subscriptions use it).
      publish: (eventType, content, meta) => {
        const workspaceId = meta && meta.workspaceId;
        ipcRenderer.send(
          "widget-event:publish",
          workspaceId
            ? { eventType, content, workspaceId }
            : { eventType, content },
        );
      },
      getLastEvents: () => ipcRenderer.invoke("widget-event:get-last-events"),
    },

    // Merge template-specific extensions
    ...extensions,
  };

  return mainApi;
}

/**
 * Default mainApi for simple migration — includes only core APIs.
 * Templates that don't need extensions can use this directly.
 */
const defaultMainApi = createMainApi();

module.exports = { createMainApi, defaultMainApi };
