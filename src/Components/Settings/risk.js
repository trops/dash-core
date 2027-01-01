import React from "react";
import { StatusBadge } from "@trops/dash-react";

/**
 * How risky a setting is, in three plain levels (John, 2026-12-24):
 *   safe     only reads, or keeps you in charge
 *   careful  changes things in Dash, or starts work
 *   risky    can't be undone, runs new code, or acts without asking you
 * The level is the current choice's, never the setting's: a switch or a box
 * passes its level only while it's in the state to think about, and "safe"
 * shows nothing (John, 2027-01-01).
 */
export const RISK_LEVELS = {
  safe: { label: "Safe", state: "success" },
  careful: { label: "Be careful", state: "warning" },
  risky: { label: "Risky", state: "error" },
};

/** The level's badge, beside a setting's name; none for a safe choice. */
export const RiskTag = ({ level }) => {
  const risk = level === "safe" ? null : RISK_LEVELS[level];
  return risk ? (
    <StatusBadge
      size="xs"
      state={risk.state}
      label={risk.label}
      dot={false}
      data-testid={`risk-${level}`}
    />
  ) : null;
};

/** A setting's name with its level beside it. */
export const RiskLabel = ({ level, children }) => (
  <span className="inline-flex flex-row flex-wrap items-center gap-2">
    <span>{children}</span>
    <RiskTag level={level} />
  </span>
);

/** What could go wrong, under a risky setting. */
export const RiskWhy = ({ text }) =>
  text ? (
    <span className="text-xs pt-0.5" style={{ color: "var(--danger-text)" }}>
      {text}
    </span>
  ) : null;

// A bot's choices (its Tools & access page).
export const APPROVAL_RISK = {
  "ask-every": "safe",
  ask: "safe",
  allow: "risky",
  unattended: "risky",
};
export const BUILTIN_RISK = {
  none: "safe",
  "read-only": "safe",
  all: "careful",
};
