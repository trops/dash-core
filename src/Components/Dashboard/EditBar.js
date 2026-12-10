import React, { useContext } from "react";
import { Button, Button3, SelectInput } from "@trops/dash-react";
import { ThemeContext } from "../../Context";
import {
  GAPS,
  MAX_COLUMNS,
  ROW_SIZES,
} from "../Layout/Builder/gridShapeOptions";

const value = (v) => (v && v.target ? v.target.value : v);

/**
 * EditBar — edit mode's bar (DASH-314, the EditMode board): "Editing
 * <dashboard>" (› the selected widget), the shown page grid's Columns,
 * Row height and Gap, how many changes wait, Cancel and Done (saves and
 * leaves edit mode). Theme tokens only.
 *
 * @param {{ cols: number, rowSize: string, gap: string }|null} gridShape
 * @param {(patch: { cols?, rowSize?, gap? }) => void} onGridChange
 */
export const EditBar = ({
  title,
  selectionLabel = null,
  gridShape = null,
  onGridChange = null,
  changeCount = 0,
  onCancel = null,
  onDone = null,
}) => {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const muted = `${currentTheme["text-neutral-medium"] || ""} dr-role-muted`;
  const strong = `${currentTheme["text-neutral-light"] || ""} dr-role-text`;
  const ctl = `flex flex-row items-center gap-1.5 text-sm whitespace-nowrap ${strong}`;
  const rowSizes = [
    ...ROW_SIZES.map((r) => ({ value: r.value, label: r.label })),
    ...(gridShape && gridShape.rowSize === "mixed"
      ? [{ value: "mixed", label: "Mixed" }]
      : []),
  ];
  return (
    <div
      role="toolbar"
      aria-label="Layout editing"
      className={`flex flex-row items-center justify-between gap-3 w-full rounded-xl border px-3.5 py-2.5 ${
        currentTheme["border-primary-medium"] || ""
      } ${currentTheme["bg-primary-very-dark"] || ""}`}
    >
      <div className="flex flex-row items-center gap-4 min-w-0">
        <strong className={`truncate min-w-0 ${strong}`}>
          {`Editing ${title}`}
          {selectionLabel ? (
            <span className={`font-normal ${muted}`}>
              {` › ${selectionLabel}`}
            </span>
          ) : null}
        </strong>
        {gridShape && onGridChange ? (
          <>
            <label className={ctl}>
              Columns
              <span className="block w-16">
                <SelectInput
                  ariaLabel="Columns"
                  value={String(gridShape.cols)}
                  options={Array.from({ length: MAX_COLUMNS }, (_, i) => ({
                    value: String(i + 1),
                    label: String(i + 1),
                  }))}
                  onChange={(v) => onGridChange({ cols: Number(value(v)) })}
                />
              </span>
            </label>
            <label className={ctl}>
              Row height
              <span className="block w-32">
                <SelectInput
                  ariaLabel="Row height"
                  value={gridShape.rowSize}
                  options={rowSizes}
                  onChange={(v) => {
                    const next = value(v);
                    if (next !== "mixed") onGridChange({ rowSize: next });
                  }}
                />
              </span>
            </label>
            <label className={ctl}>
              Gap
              <span className="block w-24">
                <SelectInput
                  ariaLabel="Gap"
                  value={gridShape.gap}
                  options={GAPS}
                  onChange={(v) => onGridChange({ gap: value(v) })}
                />
              </span>
            </label>
          </>
        ) : null}
      </div>
      <div className="flex flex-row items-center gap-2 flex-shrink-0">
        {changeCount > 0 ? (
          <span className={`text-xs ${muted}`}>
            {changeCount === 1 ? "1 change" : `${changeCount} changes`}
          </span>
        ) : null}
        {onCancel ? <Button3 title="Cancel" onClick={onCancel} /> : null}
        {onDone ? <Button title="Done" onClick={onDone} /> : null}
      </div>
    </div>
  );
};

export default EditBar;
