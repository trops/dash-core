import React, { useEffect, useRef, useState } from "react";
import {
  Button3,
  StatusBadge,
  Tooltip,
  useStatusTokens,
} from "@trops/dash-react";
import { initialsOf } from "../AppPages/botSummary";
import { BotFace } from "../Bots/BotFace";
import { dockLeadName, dockLeadState } from "./plannerRailView";

// How near the cursor wakes the idle ones, and how long they stay awake
// after it's gone. Moving pictures cost the processor, so nothing moves for
// nobody: not while the cursor is elsewhere, nor another app is in front.
const NEAR = 280;
const AWAKE_MS = 1500;

function useAwake(ref) {
  const [near, setNear] = useState(false);
  const [front, setFront] = useState(() => document.hasFocus());
  useEffect(() => {
    let timer = null;
    const move = (e) => {
      const box = ref.current && ref.current.getBoundingClientRect();
      if (!box || e.clientX < box.left - NEAR) return;
      clearTimeout(timer);
      timer = setTimeout(() => setNear(false), AWAKE_MS);
      setNear(true);
    };
    const focus = () => setFront(true);
    const blur = () => setFront(false);
    window.addEventListener("mousemove", move);
    window.addEventListener("focus", focus);
    window.addEventListener("blur", blur);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("focus", focus);
      window.removeEventListener("blur", blur);
    };
  }, [ref]);
  return { near: near && front, front };
}

const moodOf = (lead, awake) => {
  if (awake.front && lead.needs) return "needs";
  if (awake.front && lead.running) return "working";
  return awake.near ? "idle" : null;
};

// A line under the first, and over the Dash Lead when it's last.
const lineAfter = (leads, i) =>
  i < leads.length - 1 &&
  (i === 0 || (leads[i + 1].key === "role:dashlead" && i > 0));

const DockLead = ({ lead, selected, pulse, awake, onClick }) => {
  const tokens = useStatusTokens();
  const name = dockLeadName(lead);
  const state = dockLeadState(lead);
  return (
    <Tooltip
      side="left"
      content={
        state ? (
          <>
            {name}
            <br />
            <span style={{ opacity: 0.7 }}>{state}</span>
          </>
        ) : (
          name
        )
      }
    >
      <span
        className={`relative flex flex-shrink-0 ${pulse ? "animate-pulse" : ""}`}
        data-pulse={pulse ? "true" : "false"}
        data-testid="lead-dock-lead"
        data-selected={selected ? "true" : "false"}
        style={{
          borderRadius: 10,
          background: selected ? "var(--accent-soft)" : undefined,
          border: `1px solid ${selected ? "var(--accent)" : "transparent"}`,
        }}
      >
        <Button3
          ariaLabel={`${selected ? "Close" : "Open"} ${name}`}
          padding="p-0"
          onClick={onClick}
        >
          <span
            className="flex flex-col items-center justify-center"
            style={{ width: 56, height: 66 }}
          >
            <BotFace
              bot={{ id: lead.botId, name: lead.name, role: "lead" }}
              size={46}
              mood={moodOf(lead, awake)}
            />
            <span
              className="dr-role-muted"
              style={{ fontSize: 11, lineHeight: "14px", fontWeight: 600 }}
            >
              {initialsOf(lead.dashboard || lead.name)}
            </span>
          </span>
        </Button3>
        {lead.running ? (
          <span
            role="img"
            aria-label="Running"
            data-testid="lead-dock-running"
            className={`absolute rounded-full pointer-events-none ${tokens.info.solidBg}`}
            style={{
              width: 12,
              height: 12,
              right: 4,
              top: 38,
              border: "2px solid var(--raised)",
            }}
          />
        ) : null}
        {lead.needs > 0 ? (
          <span
            className="absolute pointer-events-none"
            style={{ top: -3, right: -3 }}
            data-testid="lead-dock-count"
          >
            <StatusBadge dot={false} state="warning" size="xs">
              {String(lead.needs)}
            </StatusBadge>
          </span>
        ) : null}
      </span>
    </Tooltip>
  );
};

/**
 * LeadDock — the thin right sidebar on every screen (lead-workspace.md
 * Release 7c, John 2026-12-23; 7b's one icon before it): every team's lead,
 * the shown dashboard's at the top. A blue dot while work runs on its
 * dashboard, a number for what needs you there. The Dash Lead is last. A lead opens the panel on
 * its chat; the one shown closes it.
 *
 * @param {object[]} leads  dockLeads()
 * @param {string|null} selected  the `key` of the lead the open panel is on
 * @param {boolean} [pulse]  something new arrived while the panel was
 *   closed (Release 7 decision 4): the top lead pulses briefly
 * @param {(lead: object) => void} onPick
 */
export const LeadDock = ({
  leads = [],
  selected = null,
  pulse = false,
  onPick,
}) => {
  const ref = useRef(null);
  const awake = useAwake(ref);
  return (
    <div
      ref={ref}
      aria-label="Team leads"
      data-testid="lead-dock"
      className="flex-shrink-0 flex flex-col items-center h-full overflow-y-auto overflow-x-hidden"
      style={{
        width: 70,
        gap: 9,
        paddingTop: 8,
        paddingBottom: 8,
        background: "var(--raised)",
        borderLeft: "1px solid var(--hairline)",
        scrollbarWidth: "none",
      }}
    >
      {leads.map((lead, i) => (
        <React.Fragment key={lead.key}>
          <DockLead
            lead={lead}
            selected={lead.key === selected}
            pulse={i === 0 && pulse}
            awake={awake}
            onClick={() => onPick(lead)}
          />
          {lineAfter(leads, i) ? (
            <span
              aria-hidden="true"
              className="flex-shrink-0"
              style={{ width: 24, height: 1, background: "var(--hairline)" }}
            />
          ) : null}
        </React.Fragment>
      ))}
    </div>
  );
};

export default LeadDock;
