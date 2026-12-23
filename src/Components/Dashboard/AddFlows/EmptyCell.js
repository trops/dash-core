import React from "react";
import { ButtonIcon3, useDashTokens } from "@trops/dash-react";

/**
 * An empty cell while the dashboard is viewed (John, 2026-12-22): its dashed
 * border and a quiet +, since nobody has to fill every cell. The + does what Edit
 * layout does; the editor's empty cells have Add widget and Build with AI.
 *
 * @param {{ cellNumber: string, onEdit: () => void }} props
 */
export const EmptyCell = ({ cellNumber, onEdit }) => (
  <div
    className={`w-full h-full flex items-center justify-center rounded-xl border-2 border-dashed ${
      useDashTokens().hairline
    }`}
    data-testid="preview-empty-cell"
    data-cell-number={cellNumber}
  >
    <ButtonIcon3
      icon="plus"
      ariaLabel="Add to this empty cell"
      tooltip="Edit layout"
      onClick={onEdit}
    />
  </div>
);
