import React, { useState } from "react";
import { Button3, Caption, FontAwesomeIcon } from "@trops/dash-react";
import { SwitchRow } from "../Settings/AppSettingsPage";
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
 * @param {(on) => void} [onDashOnly]  a stop: its OK can be given by a reply
 *   (AC31a), unless `dashOnly`
 */
export function WaysPicker({
  label,
  value = null,
  onChange,
  asking = false,
  dashOnly = false,
  onDashOnly = null,
}) {
  const saved = useMessageSettings();
  const settings = asking ? forAsking(saved) : saved;
  const [adding, setAdding] = useState(false);
  const on = tickedWays(value, settings);
  const ticked = settings.ways.filter((w) => on.includes(w.id));
  // Where a reply is an OK: replies are on there, and whose is known.
  const answered = onDashOnly
    ? ticked.filter((w) => w.replies && w.replies.user).map((w) => w.name)
    : [];
  const tells = ticked.filter((w) => w.kind !== "mac").map((w) => w.name);
  return (
    <div className="flex flex-col gap-1.5" data-testid="ways-picker">
      <span className="text-xs font-semibold">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap items-center gap-2"
      >
        {settings.ways.map((w) => {
          const picked = on.includes(w.id);
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={picked}
              onClick={() => onChange(toggleWay(value, w.id, settings))}
              className="flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2"
              style={{
                ...CHIP,
                background: picked ? "var(--hairline-strong)" : "transparent",
                color: picked ? "var(--text)" : "var(--text-2)",
              }}
            >
              <span aria-hidden="true" style={{ width: 11 }}>
                {picked ? (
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
            ? answered.length && !dashOnly
              ? `Reply "approved" in ${answered.join(" or ")}, or approve it in Dash.`
              : "It always shows in Dash too, where you answer it."
            : "Your Notifications settings don't send these: it only shows in Dash, unless you pick one here."}
        </Caption>
      ) : null}
      {onDashOnly ? (
        <div className="pt-1" data-testid="dash-only">
          <SwitchRow
            label="Must be approved in Dash"
            description={
              tells.length
                ? `${tells.join(" and ")} still tell${tells.length > 1 ? "" : "s"} you, but you have to open Dash to approve this step.`
                : "You have to open Dash to approve this step."
            }
            checked={dashOnly}
            onChange={onDashOnly}
          />
        </div>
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
