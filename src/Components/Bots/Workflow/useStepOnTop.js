import { useLayoutEffect, useRef } from "react";

const GAP = 14; // above the step

/**
 * An opened step scrolls to the top of the line (bot-teams TEAM-018 AC29),
 * so what's in it doesn't open below the screen. A line that fits the
 * screen stays where it is. Under the last steps `spacer` makes the room.
 *
 * @param {string|null} openId  the open step; it scrolls when this changes
 * @returns {{ list, spacer }} refs for the scrolling list and its last child
 */
export function useStepOnTop(openId) {
  const list = useRef(null);
  const spacer = useRef(null);
  useLayoutEffect(() => {
    const el = list.current;
    const room = spacer.current;
    if (!el || !room) return;
    const from = el.scrollTop;
    room.style.height = "0px";
    const step = openId
      ? el.querySelector('[data-testid="workflow-step-block"][data-selected]')
      : null;
    if (!step || el.scrollHeight <= el.clientHeight) return;
    const top =
      from +
      (step.getBoundingClientRect().top -
        el.getBoundingClientRect().top +
        (el.scrollTop - from)) -
      GAP;
    const short = top + el.clientHeight - el.scrollHeight;
    if (short > 0) room.style.height = `${Math.ceil(short)}px`;
    el.scrollTop = from;
    const still =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el.scrollTo) el.scrollTo({ top, behavior: still ? "auto" : "smooth" });
  }, [openId]);
  return { list, spacer };
}

export default useStepOnTop;
