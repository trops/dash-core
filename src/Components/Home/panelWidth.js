import React, { useState } from "react";

/** A side panel's width: dragged at its edge and kept for next time. */
export function usePanelWidth(key, { start, min, max }) {
  const clamp = (w) => Math.min(max, Math.max(min, Math.round(w)));
  const [saved, setSaved] = useState(
    () => Number(window.localStorage.getItem(key)) || null,
  );
  const change = (w) => {
    const next = w === null ? null : clamp(w);
    setSaved(next);
    if (next === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, String(next));
  };
  return [clamp(saved || start), change, { min, max }];
}

/** The edge you drag. Double-click puts the width back. */
export const WidthGrip = ({ label, side, width, range, onChange }) => {
  const step = side === "left" ? -16 : 16;
  return (
    <div
      className="dash-grip"
      data-side={side}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      tabIndex={0}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.parentElement.getBoundingClientRect();
        onChange(
          side === "left" ? box.right - e.clientX : e.clientX - box.left,
        );
      }}
      onDoubleClick={() => onChange(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onChange(width + step);
        if (e.key === "ArrowLeft") onChange(width - step);
      }}
    />
  );
};
