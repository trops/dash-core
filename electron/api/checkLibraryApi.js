/**
 * checkLibraryApi.js — preload-side IPC for the workflow checks library
 * (bot-checks PRD CHK-007, DASH-350). Exposed to the renderer as
 * mainApi.checkLibrary. Changes arrive on "check-library-changed".
 */
const { ipcRenderer } = require("electron");
const {
  CHECK_LIBRARY_LIST,
  CHECK_LIBRARY_SAVE,
  CHECK_LIBRARY_REMOVE,
  CHECK_LIBRARY_DRAFT,
  CHECK_LIBRARY_PUT_ON_STEP,
  CHECK_LIBRARY_UNINSTALL,
  CHECK_LIBRARY_CHANGED,
} = require("../events/checkLibraryEvents");

const checkLibraryApi = {
  /** Every check: yours, then packages', then built-ins, each with `used`. */
  list: () => ipcRenderer.invoke(CHECK_LIBRARY_LIST),
  /** Make or change one of yours: { check } or { error }. */
  save: (check) => ipcRenderer.invoke(CHECK_LIBRARY_SAVE, { check }),
  /** Delete one of yours; its steps are left with no check. */
  remove: (id) => ipcRenderer.invoke(CHECK_LIBRARY_REMOVE, { id }),
  /** Describe it: the Dash Lead writes it once ({ draft } or { error }). */
  draft: (ask, { changes = [], current = null } = {}) =>
    ipcRenderer.invoke(CHECK_LIBRARY_DRAFT, { ask, changes, current }),
  /**
   * Put a library check on a bot's check step: { botId, index, insert?,
   * libraryId, values? }.
   */
  putOnStep: (opts) => ipcRenderer.invoke(CHECK_LIBRARY_PUT_ON_STEP, opts),
  /** Uninstall a registry check package; its steps are left with no check. */
  uninstallPackage: (id) => ipcRenderer.invoke(CHECK_LIBRARY_UNINSTALL, { id }),
  onChanged: (callback) => {
    const fn = () => callback();
    ipcRenderer.on(CHECK_LIBRARY_CHANGED, fn);
    return () => ipcRenderer.removeListener(CHECK_LIBRARY_CHANGED, fn);
  },
};

module.exports = checkLibraryApi;
