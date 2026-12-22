import React from "react";
import { Button3, Checkbox, SectionLabel } from "@trops/dash-react";
import { byName } from "./ToolSelector";

/** What a tool does to your account: Read-only / Changes things / Deletes. */
export function toolKind(tool) {
  if (tool && tool.destructive) return { state: "error", label: "Deletes" };
  if (tool && tool.readOnly) return { state: "neutral", label: "Read-only" };
  return { state: "warning", label: "Changes things" };
}

/**
 * An LLM connector's tools, grouped by what they do (Read-only, Changes
 * things, Deletes), A to Z, each a checkbox ticked when bots may use it, with
 * Read-only only and Select all (the board's, DASH-342). Shared by adding
 * one and the Providers detail's "Tools it may use" (DASH-298).
 *
 * @param {object[]} tools  the connector's tools
 * @param {Set<string>} picked
 * @param {(next: Set<string>) => void} onChange
 */
export const ConnectorToolList = ({ tools = [], picked, onChange }) => {
  const toggle = (name, on) => {
    const next = new Set(picked);
    if (on) next.add(name);
    else next.delete(name);
    onChange(next);
  };
  const groups = ["Read-only", "Changes things", "Deletes"]
    .map((label) => ({
      label,
      tools: tools.filter((t) => toolKind(t).label === label).sort(byName),
    }))
    .filter((g) => g.tools.length);
  return (
    <section className="flex flex-col gap-3" data-testid="connector-tools">
      <div className="flex flex-row items-center gap-2">
        <Button3
          title="Read-only only"
          size="sm"
          onClick={() =>
            onChange(
              new Set(tools.filter((t) => t.readOnly).map((t) => t.name)),
            )
          }
        />
        <Button3
          title="Select all"
          size="sm"
          onClick={() => onChange(new Set(tools.map((t) => t.name)))}
        />
      </div>
      {groups.map((g) => (
        <div key={g.label} role="list" className="flex flex-col gap-1">
          <SectionLabel text={g.label} />
          {g.tools.map((t) => (
            <div role="listitem" key={t.name}>
              <Checkbox
                label={t.name}
                checked={picked.has(t.name)}
                onChange={(on) => toggle(t.name, on)}
              />
            </div>
          ))}
        </div>
      ))}
    </section>
  );
};
