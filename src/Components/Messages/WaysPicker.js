import React, { useState } from "react";
import { Button3, Caption, FontAwesomeIcon } from "@trops/dash-react";
import { AddWayDialog } from "./AddWayDialog";
import {
  forAsking,
  tickedWays,
  toggleWay,
  useMessageSettings,
} from "./messageWays";

const CHIP = {
  borderRadius: 8,
  padding: "5px 10px",
  fontSize: 12.5,
  border: "1px solid var(--hairline-strong)",
};

/**
 * Where a message goes (bot-teams TEAM-018 AC31): each way Dash can reach
 * you, ticked or not. The default is ticked until another is picked.
 * **+ Add new** opens "Add a way to reach you" over what's on screen and
 * comes back with the new one ticked.
 *
 * @param {string} label             "Ask me in", "Send it to"
 * @param {string[]|null} value      the ways picked; null: the default
 * @param {(value) => void} onChange
 * @param {boolean} [asking]  it asks for your OK: says where you answer
 */
export function WaysPicker({ label, value = null, onChange, asking = false }) {
  const saved = useMessageSettings();
  const settings = asking ? forAsking(saved) : saved;
  const [adding, setAdding] = useState(false);
  const on = tickedWays(value, settings);
  return (
    <div className="flex flex-col gap-1.5" data-testid="ways-picker">
      <span className="text-xs font-semibold">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap items-center gap-2"
      >
        {settings.ways.map((w) => {
          const ticked = on.includes(w.id);
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={ticked}
              onClick={() => onChange(toggleWay(value, w.id, settings))}
              className="flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2"
              style={{
                ...CHIP,
                background: ticked ? "var(--hairline-strong)" : "transparent",
                color: ticked ? "var(--text)" : "var(--text-2)",
              }}
            >
              <span aria-hidden="true" style={{ width: 11 }}>
                {ticked ? (
                  <FontAwesomeIcon icon="check" className="h-2.5 w-2.5" />
                ) : null}
              </span>
              {w.name}
              {w.id === settings.defaultWay ? (
                <span style={{ color: "var(--text-3)" }}>default</span>
              ) : null}
            </button>
          );
        })}
        <Button3 size="sm" title="+ Add new" onClick={() => setAdding(true)} />
      </div>
      {asking ? (
        <Caption>
          {saved.when.approval
            ? "It always shows in Dash too, where you answer it."
            : "Your Notifications settings don't send these: it only shows in Dash, unless you pick one here."}
        </Caption>
      ) : null}
      {adding ? (
        <AddWayDialog
          onClose={() => setAdding(false)}
          onAdded={(way, ways) => {
            setAdding(false);
            onChange(toggleWay(value, way.id, { ...settings, ways }));
          }}
        />
      ) : null}
    </div>
  );
}

export default WaysPicker;
