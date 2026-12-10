import React, { useContext } from "react";
import { Button2, Button3, ThemeContext } from "@trops/dash-react";

/**
 * The cells a widget at `own` ("r.c", spanning `span`) takes when its
 * corner is dragged to `target` ("r.c"): every cell from its top left to
 * the target, or null when that can't be done — the target is above or
 * left of it, inside what it already covers, or the stretch holds another
 * widget or another widget's span. (Growing only; a smaller span is Split
 * in the widget's panel.)
 * @returns {string[]|null} its own cell first
 */
export function resizeCells(grid, own, target, span = null) {
  if (!grid || !own || !target) return null;
  const [r0, c0] = String(own).split(".").map(Number);
  const [r1, c1] = String(target).split(".").map(Number);
  const sr = (span && span.row) || 1;
  const sc = (span && span.col) || 1;
  if (r1 < r0 || c1 < c0) return null;
  if (r1 < r0 + sr && c1 < c0 + sc) return null;
  const rows = Math.max(r1, r0 + sr - 1);
  const cols = Math.max(c1, c0 + sc - 1);
  const cells = [];
  for (let r = r0; r <= rows; r++) {
    for (let c = c0; c <= cols; c++) {
      const key = `${r}.${c}`;
      const mine = r < r0 + sr && c < c0 + sc;
      const cell = grid[key];
      if (!mine && cell && (cell.component || cell.hide)) return null;
      if (!mine || key === own) cells.push(key);
    }
  }
  // Its own cell first: the merge keeps it there.
  return [own, ...cells.filter((k) => k !== own)];
}

/**
 * EditCardFooter — a widget card's footer in edit mode (DASH-314, the
 * EditMode board): Settings and Wiring (its panel, at that section),
 * Remove, and the resize corner — drag it over the cells it should cover
 * (empty ones to its right or below) and it spans them.
 */
export const EditCardFooter = ({
  onSettings,
  onWiring = null,
  onRemove = null,
  onResizeTo = null,
  gridElementId = null,
}) => {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const stop = (fn) => (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (fn) fn();
  };
  const cellAt = (x, y) => {
    if (typeof document === "undefined" || !document.elementsFromPoint)
      return null;
    for (const el of document.elementsFromPoint(x, y)) {
      const cell = el.closest && el.closest("[data-cell]");
      if (!cell) continue;
      if (gridElementId && !cell.closest(`#${gridElementId}`)) continue;
      return cell.getAttribute("data-cell");
    }
    return null;
  };
  return (
    <div
      className="relative flex flex-row items-center gap-2 px-3 pb-3 pt-1"
      onClick={(e) => e.stopPropagation()}
    >
      <Button2 title="Settings" size="sm" onClick={stop(onSettings)} />
      {onWiring ? (
        <Button2 title="Wiring" size="sm" onClick={stop(onWiring)} />
      ) : null}
      {onRemove ? (
        <Button3 title="Remove" size="sm" danger onClick={stop(onRemove)} />
      ) : null}
      {onResizeTo ? (
        <span
          aria-hidden="true"
          data-testid="widget-resize-corner"
          title="Drag to make it bigger"
          className={`absolute right-1.5 bottom-1.5 h-3.5 w-3.5 border-r-2 border-b-2 rounded-br cursor-se-resize ${
            currentTheme["border-primary-medium"] || ""
          }`}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            const up = (ev) => {
              window.removeEventListener("pointerup", up);
              const target = cellAt(ev.clientX, ev.clientY);
              if (target) onResizeTo(target);
            };
            window.addEventListener("pointerup", up);
          }}
        />
      ) : null}
    </div>
  );
};

export default EditCardFooter;
