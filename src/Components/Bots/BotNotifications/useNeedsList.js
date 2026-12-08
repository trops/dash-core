import { useEffect, useMemo, useState } from "react";
import {
  canDismiss,
  isDismissed,
  readDismissed,
  withDismissed,
  writeDismissed,
} from "./dismissedNeeds";

// How long the Undo line stays after a dismissal.
const UNDO_MS = 8000;

/** What the Undo line says after dismissing `items`. */
export function dismissedText(items) {
  const list = items || [];
  // Plans and bots waiting for their test stay in Recents.
  const inRecents = (n) => n.kind === "plan" || n.kind === "test";
  const plans = list.filter(inRecents).length;
  if (list.length === 1) {
    const n = list[0];
    return inRecents(n)
      ? `Dismissed “${String(n.title || "").replace(/^A plan is ready: /, "")}”. It's still in Recents.`
      : `Dismissed “${n.title}”. Its run is still in Activity.`;
  }
  const where =
    plans === list.length
      ? "They're still in Recents."
      : plans
        ? "Plans are still in Recents, runs in Activity."
        : "Their runs are still in Activity.";
  return `Cleared ${list.length}. ${where}`;
}

/**
 * Needs you, as shown (split from BotNotificationsPanel, DASH-291): every
 * item from useNeedsYou less the ones answered here (for a moment, until
 * the lists catch up) and the ones taken off with × (Undo for the last).
 * Kept by whoever shows the count (the panel, the Planner rail), so the
 * count is right while the list itself is hidden.
 *
 * @param {object[]} allNeeds  useNeedsYou's `needs`
 * @returns {{ needs, dismissable, dismiss, undoDismiss, undoLine,
 *   answered: (id) => void, newestAt }}
 */
export function useNeedsList(allNeeds) {
  const [answeredIds, setAnsweredIds] = useState({});
  const [dismissed, setDismissed] = useState(() => readDismissed());
  const [undoLine, setUndoLine] = useState(null);
  useEffect(() => {
    if (!undoLine) return undefined;
    const t = setTimeout(() => setUndoLine(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undoLine]);
  const needs = useMemo(
    () =>
      (allNeeds || []).filter(
        (n) => !answeredIds[n.id] && !isDismissed(n, dismissed),
      ),
    [allNeeds, answeredIds, dismissed],
  );
  // × and Clear all: off the list (not deleted), with Undo.
  const dismiss = (items) => {
    const list = (items || []).filter(canDismiss);
    if (!list.length) return;
    const next = withDismissed(dismissed, list);
    setUndoLine({ text: dismissedText(list), prev: dismissed });
    setDismissed(next);
    writeDismissed(next);
  };
  const undoDismiss = () => {
    if (!undoLine) return;
    setDismissed(undoLine.prev);
    writeDismissed(undoLine.prev);
    setUndoLine(null);
  };
  return {
    needs,
    dismissable: needs.filter(canDismiss),
    dismiss,
    undoDismiss,
    undoLine,
    answered: (id) => setAnsweredIds((a) => ({ ...a, [id]: true })),
    newestAt: needs.reduce((max, n) => Math.max(max, n.at), 0),
  };
}

export default useNeedsList;
