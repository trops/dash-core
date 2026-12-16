/**
 * checkLibraryEvents.js — IPC channels for the workflow checks library
 * (bot-checks PRD CHK-006, DASH-350).
 */
const CHECK_LIBRARY_LIST = "check-library-list";
const CHECK_LIBRARY_SAVE = "check-library-save";
const CHECK_LIBRARY_REMOVE = "check-library-remove";
const CHECK_LIBRARY_DRAFT = "check-library-draft";
const CHECK_LIBRARY_PUT_ON_STEP = "check-library-put-on-step";
const CHECK_LIBRARY_UNINSTALL = "check-library-uninstall-package";
const CHECK_LIBRARY_CHANGED = "check-library-changed";

module.exports = {
  CHECK_LIBRARY_LIST,
  CHECK_LIBRARY_SAVE,
  CHECK_LIBRARY_REMOVE,
  CHECK_LIBRARY_DRAFT,
  CHECK_LIBRARY_PUT_ON_STEP,
  CHECK_LIBRARY_UNINSTALL,
  CHECK_LIBRARY_CHANGED,
};
