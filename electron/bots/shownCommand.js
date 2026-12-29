/**
 * shownCommand.js — a command as it will run, for the person asked to turn
 * it on: the team's values filled in ("npm test", not "{repo.testCmd}").
 * With several rows in a table, each one's, joined with "or". What only a
 * job knows ({item.id}, {workspace.dir}) stays as it is.
 */
"use strict";

const { fill, settingTexts } = require("./teamValues");

function shownCommand(command, team, { home = null } = {}) {
  let out = fill(String(command || ""), settingTexts(team, { home }).text);
  for (const t of (team && team.declared) || []) {
    if (!t || t.type !== "table" || !out.includes(`{${t.name}.`)) continue;
    const rows = ((team.values || {})[t.name] || []).filter(Boolean);
    const each = rows.map((row) => {
      const cells = {};
      for (const [k, v] of Object.entries(row))
        if (v !== "" && v != null) cells[`${t.name}.${k}`] = String(v);
      return fill(out, cells);
    });
    if (each.length) out = [...new Set(each)].join(" or ");
  }
  return out;
}

module.exports = { shownCommand };
