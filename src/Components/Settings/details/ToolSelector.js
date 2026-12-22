import React from "react";
import { Button3, Caption, Checkbox, SectionLabel } from "@trops/dash-react";

/** Tools by name, A to Z. */
export const byName = (a, b) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/**
 * ToolSelector — checkbox list for selecting which MCP tools are allowed.
 *
 * @param {Array} tools - Array of { name, description } tool objects
 * @param {string[]} selectedTools - Currently selected tool names
 * @param {Function} onSelectionChange - Callback with updated selectedTools array
 */
export const ToolSelector = ({
  tools = [],
  selectedTools = [],
  onSelectionChange,
}) => {
  if (!tools || tools.length === 0) return null;

  const allSelected = selectedTools.length === tools.length;

  const handleToggleAll = () => {
    if (allSelected) {
      onSelectionChange([]);
    } else {
      onSelectionChange(tools.map((t) => t.name));
    }
  };

  const handleToggle = (toolName) => {
    if (selectedTools.includes(toolName)) {
      onSelectionChange(selectedTools.filter((t) => t !== toolName));
    } else {
      onSelectionChange([...selectedTools, toolName]);
    }
  };

  // The board's tool step (Settings New Provider, DASH-342): "Allowed
  // tools" with Select all / Deselect all, what ticking means, the tools as
  // checkboxes in two columns, A to Z down each (John, 2026-12-22: all the
  // "get" ones together), and how many are ticked.
  return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      <div className="flex flex-row items-center justify-between">
        <SectionLabel text="Allowed tools" />
        <Button3
          title={allSelected ? "Deselect all" : "Select all"}
          size="sm"
          onClick={handleToggleAll}
        />
      </div>
      <Caption>Widgets and bots can use only the tools ticked here.</Caption>
      <div
        className="grid grid-cols-2 gap-1 flex-1 min-h-0 overflow-y-auto"
        style={{
          gridAutoFlow: "column",
          gridTemplateRows: `repeat(${Math.ceil(tools.length / 2)}, auto)`,
        }}
      >
        {[...tools].sort(byName).map((tool) => (
          <Checkbox
            key={tool.name}
            label={tool.name}
            checked={selectedTools.includes(tool.name)}
            onChange={() => handleToggle(tool.name)}
          />
        ))}
      </div>
      <Caption>
        {selectedTools.length} of {tools.length} tools selected
      </Caption>
    </div>
  );
};
