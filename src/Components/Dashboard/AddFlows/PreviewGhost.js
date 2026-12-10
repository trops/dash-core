import React, { useContext } from "react";
import { Tag3, ThemeContext, useDashTokens } from "@trops/dash-react";

/**
 * The lead's "Preview on dashboard" (DASH-315, the AddViaLead board): the
 * suggested widget drawn in the dashboard's first empty cell, dashed, with
 * "Preview" — its name and the lines the lead wrote for it (the plan's
 * `sample`). Nothing is added until Add.
 *
 * @param {{ name: string, lines?: string[] }} ghost
 */
export const PreviewGhost = ({ ghost }) => {
  const t = useDashTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const lines = Array.isArray(ghost && ghost.lines) ? ghost.lines : [];
  return (
    <div
      className={`w-full h-full box-border flex flex-col gap-1.5 rounded-xl border-2 border-dashed px-4 py-3.5 ${
        currentTheme["border-primary-medium"] || ""
      } ${t.accentSoft}`}
      data-testid="preview-ghost"
      aria-label={`Preview of ${(ghost && ghost.name) || "a widget"}`}
    >
      <div className="flex flex-row items-center justify-between gap-2">
        <strong className={`text-sm ${t.text}`}>{ghost && ghost.name}</strong>
        <Tag3 text="Preview" />
      </div>
      {lines.slice(0, 6).map((l, i) => (
        <span key={i} className={`text-xs ${t.text}`}>
          {l}
        </span>
      ))}
    </div>
  );
};

export default PreviewGhost;
