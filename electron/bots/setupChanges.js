/**
 * setupChanges.js — what changed in a bot's connections and skills since the
 * last message of a conversation. Each message already runs with the current
 * ones, but the bot still has the old skill's text and old failures in its
 * conversation, and would go by those unless it's told.
 */
"use strict";

/**
 * A run's connections and skills, kept with the conversation.
 * @param {{ tools: object[], resolveServer: Function, connectors?: object[],
 *   names: string[], providers: object[], skills: object[] }} args
 * @returns {{ connections: Object, skills: Object }}
 */
function setupOf({
  tools = [],
  resolveServer = () => null,
  connectors = [],
  names = [],
  providers = [],
  skills = [],
}) {
  const connections = {};
  for (const name of names) {
    const p = providers.find((x) => x && x.name === name);
    const linked = connectors.find((c) => c && c.provider === name);
    const own = tools
      .map((t) => t && t.name)
      .filter((t) => t && resolveServer(t) === name);
    connections[name] = {
      changedAt: (p && p.setupChangedAt) || null,
      // A Claude connector with no limit: its tools aren't listed (null).
      tools: linked
        ? Array.isArray(linked.allowed)
          ? [...linked.allowed].sort()
          : null
        : own.sort(),
    };
  }
  const known = {};
  for (const s of skills) known[s.name] = s.hash;
  return { connections, skills: known };
}

const keysOf = (o) => Object.keys(o || {});

/**
 * What to tell the bot, or null when nothing changed.
 * @param {object|null} before  setupOf at the conversation's last message
 * @param {object|null} now
 * @param {{ preloaded?: string[] }} [opts]  skills whose text is in the
 *   bot's instructions, so there's nothing to load again
 */
function changesNote(before, now, { preloaded = [] } = {}) {
  if (!before || !now) return null;
  const lines = [];
  for (const name of keysOf(now.connections)) {
    const was = (before.connections || {})[name];
    const is = now.connections[name];
    if (!was) {
      lines.push(`- You now have the connection "${name}".`);
      continue;
    }
    if (was.changedAt !== is.changedAt) {
      lines.push(
        `- The connection "${name}" was updated (its key or settings) and restarted. What failed with it before may work now: try it again.`,
      );
    }
    if (!was.tools || !is.tools) continue;
    const added = is.tools.filter((t) => !was.tools.includes(t));
    const gone = was.tools.filter((t) => !is.tools.includes(t));
    if (added.length)
      lines.push(`- "${name}" now also has: ${added.join(", ")}.`);
    if (gone.length)
      lines.push(`- "${name}" no longer has: ${gone.join(", ")}.`);
  }
  for (const name of keysOf(before.connections)) {
    if (!(name in now.connections)) {
      lines.push(`- You no longer have the connection "${name}".`);
    }
  }
  for (const name of keysOf(now.skills)) {
    const was = (before.skills || {})[name];
    const inPrompt = preloaded.includes(name);
    if (!was) {
      lines.push(`- You now have the skill "${name}".`);
    } else if (was !== now.skills[name]) {
      lines.push(
        inPrompt
          ? `- The skill "${name}" was changed. Its new text is in your instructions; don't go by the earlier one.`
          : `- The skill "${name}" was changed. If you need it, load it again with use_skill; don't go by the text you loaded earlier.`,
      );
    }
  }
  for (const name of keysOf(before.skills)) {
    if (!(name in now.skills)) {
      lines.push(`- You no longer have the skill "${name}".`);
    }
  }
  if (!lines.length) return null;
  return [
    "<dash_note>",
    "From Dash, not the user. Since your last message in this conversation:",
    ...lines,
    "</dash_note>",
  ].join("\n");
}

module.exports = { setupOf, changesNote };
