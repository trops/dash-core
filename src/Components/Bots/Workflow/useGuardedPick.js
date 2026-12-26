import React, { useCallback, useRef, useState } from "react";
import { ConfirmationModal } from "@trops/dash-react";

/**
 * useGuardedPick — what's picked in the Workflow, asking "Discard unsaved
 * changes?" before it leaves a check or the brief with unsaved changes
 * (bot-teams TEAM-018 AC23, AC34). Leaving the Workflow itself is the host's to ask
 * (`onDirtyChange`).
 *
 * @returns {{ sel, setSel, setDirty(dirty), jump(sel), dialog }}
 *   `jump` goes without asking.
 */
export function useGuardedPick(first, onDirtyChange = null) {
  const [sel, setNow] = useState(first);
  const [asked, setAsked] = useState(null); // { to }
  const dirty = useRef(false);
  const current = useRef(sel);
  current.current = sel;
  const host = useRef(onDirtyChange);
  host.current = onDirtyChange;

  const setDirty = useCallback((d) => {
    if (dirty.current === !!d) return;
    dirty.current = !!d;
    if (host.current) host.current(!!d);
  }, []);
  const jump = useCallback((to) => {
    current.current = to;
    setNow(to);
  }, []);
  const setSel = useCallback(
    (v) => {
      const to = typeof v === "function" ? v(current.current) : v;
      if (to === current.current) return;
      if (dirty.current) setAsked({ to });
      else jump(to);
    },
    [jump],
  );
  const dialog = asked ? (
    <ConfirmationModal
      isOpen
      setIsOpen={() => setAsked(null)}
      title="Discard unsaved changes?"
      message="Your changes here haven't been saved."
      confirmLabel="Discard"
      variant="danger"
      onConfirm={() => {
        setDirty(false);
        setAsked(null);
        jump(asked.to);
      }}
      onCancel={() => setAsked(null)}
    />
  ) : null;
  return { sel, setSel, setDirty, jump, dialog };
}
