/**
 * leadAvatars.js — the character a lead starts with (app-navigation PRD
 * NAV-014): one no other bot has, kept on the bot as `avatar`. The user
 * picks another, or "initials", in the bot's settings.
 */
"use strict";

// The bot-avatars characters, in the picker's order
// (src/Components/Bots/BotCharacter.js draws them).
const AVATARS = [
  "clover",
  "flower",
  "triangle",
  "square",
  "blob",
  "ghost",
  "circle",
  "drop",
  "star",
  "droid",
  "mech",
  "alien",
  "hexagon",
  "cat",
  "cloud",
  "pill",
  "pebble",
  "puddle",
];

/** The first character fewest bots have: an unused one while there is one. */
function freeAvatar(bots) {
  const used = {};
  for (const b of Array.isArray(bots) ? bots : [])
    if (b && b.avatar) used[b.avatar] = (used[b.avatar] || 0) + 1;
  const count = (a) => used[a] || 0;
  return AVATARS.reduce((best, a) => (count(a) < count(best) ? a : best));
}

module.exports = { AVATARS, freeAvatar };
