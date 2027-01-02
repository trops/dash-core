import React, { useSyncExternalStore } from "react";
import { BotAvatar as Character } from "bot-avatars";

/**
 * A bot's character (app-navigation PRD NAV-014): the one kept on the bot as
 * `avatar`, drawn still. The places that show a bot often have only its id,
 * so what each bot has is read once here and again when bots change.
 */

/** The characters to pick from, in the picker's order; plus "initials". */
export const CHARACTERS = [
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
export const INITIALS = "initials";

/** The colours any character can have; without one it has its own. */
export const CHARACTER_COLORS = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#facc15",
  green: "#22c55e",
  teal: "#14b8a6",
  blue: "#3b82f6",
  purple: "#8b5cf6",
  pink: "#ec4899",
  silver: "#b4bccb",
};

const known = new Set(CHARACTERS);
const watchers = new Set();
let byId = {};
let source = null;

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

async function read() {
  try {
    const [list, dashTeam] = await Promise.all([
      source.list(),
      source.listDashTeam ? source.listDashTeam() : [],
    ]);
    if (!Array.isArray(list)) return;
    const next = {};
    for (const b of [...list, ...(dashTeam || [])])
      if (b && b.avatar)
        next[b.id] = { avatar: b.avatar, avatarColor: b.avatarColor || null };
    if (JSON.stringify(next) === JSON.stringify(byId)) return;
    byId = next;
    watchers.forEach((tell) => tell());
  } catch (_e) {
    // Its initials show until the next change.
  }
}

function subscribe(tell) {
  watchers.add(tell);
  const api = botsApi();
  if (api && api.list && api !== source) {
    source = api;
    read();
    if (api.onListChanged) api.onListChanged(read);
  }
  return () => watchers.delete(tell);
}

/** The bot's { type, color }, or null: its initials (or icon) show instead. */
export function useCharacter(bot) {
  const kept = useSyncExternalStore(subscribe, () => byId);
  const its = bot && (bot.avatar ? bot : kept[bot.id]);
  return its && known.has(its.avatar)
    ? { type: its.avatar, color: its.avatarColor || null }
    : null;
}

// How a living one behaves (John, 2026-12-23): idle, it only looks at a
// cursor that comes near; working, it looks around; needing you, it hops.
const MOODS = {
  idle: { turn: 0, jumpEvery: 0 },
  working: { turn: 1.4, jumpEvery: 0, speed: 1.3 },
  needs: { turn: 1, jumpEvery: 3 },
  // Dash Lead on the first and home screens (John, 2027-01-01).
  hello: { turn: 1.2, jumpEvery: 8 },
};

/**
 * One character: still, or with a `mood` ("idle", "working", "needs",
 * "hello") alive.
 * The library stands still by itself for reduced motion and a hidden window.
 */
export const CharacterPicture = ({
  type,
  color = null,
  size = 28,
  mood = null,
}) => (
  <span
    aria-hidden="true"
    data-testid="bot-character"
    data-character={type}
    data-color={color || undefined}
    data-mood={mood || undefined}
    className="inline-grid flex-shrink-0"
    style={{
      width: size,
      height: size,
      placeItems: "center",
      verticalAlign: "top",
    }}
  >
    {/* A new one when it falls asleep, so it never stops mid-blink. */}
    <Character
      key={mood ? "alive" : "still"}
      type={type}
      color={CHARACTER_COLORS[color]}
      size={size}
      face="mouth"
      state="default"
      paused={!mood}
      interactive={!!mood}
      {...MOODS[mood]}
    />
  </span>
);

/** The bot's character; without one, what's inside (its initials). */
export const BotCharacter = ({
  bot,
  size = 28,
  mood = null,
  children = null,
}) => {
  const its = useCharacter(bot);
  return its ? (
    <CharacterPicture
      type={its.type}
      color={its.color}
      size={size}
      mood={mood}
    />
  ) : (
    children
  );
};

export default BotCharacter;
