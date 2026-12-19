/**
 * workspaceEvents.js
 *
 * Main-process notifications about dashboards (workspaces): "a dashboard
 * was saved" (its lead, DASH-341) and "a dashboard was deleted", so the Bot Factory can unassign + pause that
 * dashboard's team (bot-teams TEAM-001). Covers every delete path (app IPC
 * and the Dash MCP `delete_dashboard` tool) because both go through
 * workspaceController.deleteWorkspaceForApplication.
 *
 * Pure: no Electron.
 */
"use strict";

const deletedListeners = new Set();
const savedListeners = new Set();

/** @returns {() => void} unsubscribe */
function onWorkspaceDeleted(fn) {
  deletedListeners.add(fn);
  return () => deletedListeners.delete(fn);
}

function emitWorkspaceDeleted(workspaceId) {
  for (const fn of deletedListeners) {
    try {
      fn(workspaceId);
    } catch (_e) {
      // A listener failure must never fail the delete itself.
    }
  }
}

/**
 * "A dashboard was saved" ({ id, name, created }): every dashboard has its
 * team lead (DASH-341), so a new one gets it however it was made.
 * @returns {() => void} unsubscribe
 */
function onWorkspaceSaved(fn) {
  savedListeners.add(fn);
  return () => savedListeners.delete(fn);
}

function emitWorkspaceSaved(info) {
  for (const fn of savedListeners) {
    try {
      fn(info);
    } catch (_e) {
      // A listener failure must never fail the save itself.
    }
  }
}

module.exports = {
  onWorkspaceDeleted,
  emitWorkspaceDeleted,
  onWorkspaceSaved,
  emitWorkspaceSaved,
};
