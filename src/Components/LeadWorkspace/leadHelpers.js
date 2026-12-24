/**
 * leadHelpers — the Lead conversation's small helpers (split from
 * LeadWorkspace, DASH-291).
 */
import { useEffect, useState } from "react";
import { MAKE_KINDS } from "./workspaceStart";

export const EMPTY = [];

/**
 * The rail's suggestion chips show only when a new question is what the
 * box would send (DASH-292): not while a plan asks something or waits for
 * its yes, nor while a built widget waits for a look (a reply there is an
 * answer or a fix).
 */
export function railChipsShown({
  rail = false,
  next = null,
  plan = null,
  planChange = false,
  previewWaiting = null,
  answering = false,
  walking = false,
} = {}) {
  if (!rail) return false;
  if (next === "question" || (next === "nothing" && plan)) return false;
  return !planChange && !previewWaiting && !answering && !walking;
}
export const TICK_MS = 60000;
export const SIDE_MIN = 320;
export const SIDE_MAX = 900;
export const expandedWidth = (width) =>
  Math.max(
    Math.round((typeof window !== "undefined" ? window.innerWidth : 1600) / 2),
    width,
  );
// Narrower than this (frames 35, 36): the left column folds to ☰ and
// Outputs becomes a button that slides over the conversation.
export const NARROW_AT = 1100;

/** The window's width, live. */
export function useWindowWidth() {
  const [w, setW] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1600,
  );
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}
export const WORK_ROLES = ["scout", "planner", "builder", "checker"];
// A conversation's build in its Recents row (release 3b, frame 8).
export const BUILT_TAG = {
  building: "Building",
  built: "Built",
  ready: "Ready to look at",
  problems: "Built, with problems",
  waiting: "Built, waiting",
  stopped: "Stopped",
  interrupted: "Interrupted",
  removed: "Removed",
};

export function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/** Recent's entries, live (questions are the conversations). */
export function useRecentEntries() {
  const [entries, setEntries] = useState(EMPTY);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.listCreateRecent) return undefined;
    let alive = true;
    const load = () =>
      Promise.resolve(b.listCreateRecent())
        .then((l) => {
          if (!alive) return;
          setEntries(Array.isArray(l) ? l : EMPTY);
          setNow(Date.now());
        })
        .catch(() => {});
    load();
    const id = b.onCreateRecent ? b.onCreateRecent(load) : null;
    return () => {
      alive = false;
      if (id != null && b.removeListener) b.removeListener(id);
    };
  }, []);
  return { entries, now };
}

/** The start of a conversation: who this is, and a few things to ask. */
export function startText(contact) {
  if (!contact) return { title: "", text: "", starters: [] };
  // What the team can make, a card each (Create — one place to start).
  if (contact.kind === "dashlead") {
    return {
      title: "What should we make?",
      text: "Describe it in your own words. The team plans it with you, and nothing is made until you say yes.",
      starters: [],
      kinds: MAKE_KINDS,
    };
  }
  const first = contact.members[0];
  return {
    title: `Ask ${contact.name}`,
    text: contact.members.length
      ? `${contact.name} knows what this dashboard's ${contact.members.length === 1 ? "bot does" : `${contact.members.length} bots do`}, and asks ${contact.members.length === 1 ? "it" : "them"} for you.`
      : `${contact.name} is ready — this dashboard has no bots yet.`,
    starters: [
      "What did my bots do today?",
      "Is anything waiting on me?",
      ...(first ? [`Ask ${first.name} to run now`] : []),
    ],
  };
}

// At the preview: words that keep it, and words that change nothing.
export const LOOKS_GOOD =
  /^\s*(looks? (good|great|fine|perfect)|lgtm|keep it|add it|put it in|ship it)[\s.!]*$/i;
export const PLEASANTRY =
  /^\s*(thanks?( you)?|thx|ty|ok(ay)?|cool|nice|great|perfect|awesome|good|neat)[\s.!]*$/i;
