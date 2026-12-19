import React, { useEffect, useRef, useState } from "react";

/**
 * GutterSizePicker — the layout editor's compact size picker (the old
 * editor's, kept by the owner for DASH-331: "more compact with S, G 1, 2,
 * 3"). A small button shows the row's or column's size ("S", "G", "1x",
 * "1/3"); it opens a row of choices beside it. Names are the old ones, so
 * nothing a user (or a test) finds by name moved: the button is "Row
 * sizing (click to change)" / "Column sizing (click to change)", each
 * choice is its label. Drawn in the board's look: Aurora variables (the
 * raised surface, the strong hairline, 8px corners), so a theme colours it.
 *
 * @param {"row"|"col"} kind
 * @param {{value, label}[]} options
 * @param {string} value      the current choice
 * @param {boolean} changed   not the default size (drawn in the strong text)
 * @param {(value) => void} onPick
 */
const SURFACE = {
  background: "var(--raised)",
  borderColor: "var(--hairline-strong)",
};

export const GutterSizePicker = ({
  kind = "row",
  options,
  value,
  changed = false,
  onPick,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const isRow = kind === "row";
  const current = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        style={SURFACE}
        aria-expanded={open}
        title={`${isRow ? "Row" : "Column"} sizing (click to change)`}
        className={`h-7 min-w-[28px] px-1.5 flex items-center justify-center rounded-lg border text-xs font-mono font-semibold select-none transition-colors ${
          changed || open ? "dr-role-text" : "dr-role-muted"
        }`}
        onClick={() => setOpen((o) => !o)}
      >
        {current.label}
      </button>
      {open && (
        <div
          role="group"
          aria-label={`${isRow ? "Row" : "Column"} size`}
          className="absolute z-50 flex flex-row gap-0.5 p-1 rounded-lg border shadow-xl"
          style={
            isRow
              ? {
                  ...SURFACE,
                  left: "100%",
                  top: "50%",
                  transform: "translateY(-50%)",
                  marginLeft: 4,
                }
              : {
                  ...SURFACE,
                  top: "100%",
                  left: "50%",
                  transform: "translateX(-50%)",
                  marginTop: 4,
                }
          }
        >
          {options.map((o) => {
            const active = o.value === current.value;
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={active}
                title={o.label}
                className={`h-7 px-2 rounded-md text-xs font-mono font-semibold whitespace-nowrap transition-colors ${
                  active ? "dr-role-text" : "dr-role-muted"
                }`}
                style={active ? { background: "var(--accent-soft)" } : null}
                onClick={() => {
                  setOpen(false);
                  onPick(o.value);
                }}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
