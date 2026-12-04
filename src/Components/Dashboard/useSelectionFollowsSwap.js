/**
 * useSelectionFollowsSwap.js — the edit panel names the widget a copy is
 * now (DASH-258).
 *
 * A selection records its widget (component, label) when it's made. A
 * remix swaps the copy for another widget (and Discard puts the old one
 * back) while it stays selected, so the panel kept naming — and offering
 * to change — the widget it was. When the selected copy's component
 * differs from the selection's, the selection takes the copy's.
 */
import { useEffect } from "react";
import { ComponentManager } from "../../ComponentManager";
import { pickWidgetDisplayName } from "../../utils/widgetIdentity";

/** The selection for the copy as it is now; the same one when it matches. */
export function selectionFor(sel, item, configOf) {
  if (!sel || !item || !item.component) return sel;
  if (sel.uuid !== item.uuid || sel.component === item.component) return sel;
  return {
    ...sel,
    component: item.component,
    label: pickWidgetDisplayName(item, configOf(item)),
  };
}

export function useSelectionFollowsSwap(target, selection, setSelection) {
  const item = target && target.item;
  useEffect(() => {
    if (!item || !selection || item.component === selection.component) return;
    setSelection((sel) =>
      selectionFor(sel, item, (it) =>
        ComponentManager.config(it.component, it),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);
}

export default useSelectionFollowsSwap;
