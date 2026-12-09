import React, { useEffect, useRef, useState } from "react";
import {
  Button2,
  Button3,
  Caption,
  DropdownPanel,
  FontAwesomeIcon,
  MenuItem2,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import { OverflowMenu } from "../../AppPages/ManageLayout";

/**
 * The Workflow screen's header (the board's top row, DASH-307): "← <the
 * dashboard>" back, "Workflows /", the workflow's name with its menu (a
 * dashboard has one workflow: its team), and On / Paused — a click pauses
 * or resumes the whole team. At the right, the team's actions the old team
 * view had (the board has no place for them): Setup & test, + Add bot and
 * ⋯ (budget, export, publish).
 */
export function WorkflowHeader({
  dashboardName,
  wfName,
  trigText,
  paused,
  hasBots,
  onTogglePause,
  onBack,
  onPick,
  onSetup,
  onAddBot,
  menuItems = [],
}) {
  const t = useDashTokens();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  // A click outside the menu or Escape closes it.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target))
        setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  const status = (
    <StatusBadge
      dot={false}
      state={paused ? "warning" : "success"}
      label={paused ? "Paused" : "On"}
    />
  );
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 px-6 py-3"
      style={{ borderBottom: "1px solid var(--hairline)", minHeight: 66 }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Button3
          onClick={onBack || undefined}
          ariaLabel={`Back to ${dashboardName}`}
        >
          <span className="inline-flex items-center gap-1.5">
            <FontAwesomeIcon icon="arrow-left" className="h-3 w-3" />
            {dashboardName}
          </span>
        </Button3>
        <Caption>Workflows /</Caption>
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="Workflows"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className={`flex items-center gap-2 rounded-lg px-2 py-1 border border-transparent dr-heading ${t.text}`}
            style={{ fontSize: 18, fontWeight: 600 }}
          >
            <span>{wfName}</span>
            <FontAwesomeIcon
              icon="chevron-down"
              className="h-3 w-3 dr-role-muted"
            />
          </button>
          {/* dash-react's menu panel: a solid surface in dark and light. */}
          <DropdownPanel
            isOpen={menuOpen}
            onClose={() => setMenuOpen(false)}
            position="absolute left-0 top-full mt-1"
            align="left"
            width="w-80"
          >
            <span className="block px-2.5 pt-1.5 pb-0.5" role="presentation">
              <Caption>{`${dashboardName}'s workflows`}</Caption>
            </span>
            <MenuItem2
              onClick={() => {
                setMenuOpen(false);
                if (onPick) onPick();
              }}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="flex flex-col min-w-0 text-left">
                  <span className={`text-sm ${t.text}`}>{wfName}</span>
                  <Caption>
                    {trigText.replace(/ · or when you ask$/, "")}
                  </Caption>
                </span>
                {status}
              </span>
            </MenuItem2>
          </DropdownPanel>
        </div>
        <button
          type="button"
          className="rounded-full"
          aria-label={paused ? "Resume the workflow" : "Pause the workflow"}
          title={
            paused ? "Paused: resume the workflow" : "On: pause the workflow"
          }
          onClick={onTogglePause}
          disabled={!hasBots}
          data-testid="workflow-status"
        >
          {status}
        </button>
      </div>
      {/* The team's actions the old team view had (kept, DASH-307). */}
      <div className="flex items-center gap-2">
        {hasBots ? (
          <Button2 title="Setup & test" size="sm" onClick={onSetup} />
        ) : null}
        <Button3 title="+ Add bot" size="sm" onClick={onAddBot} />
        <OverflowMenu ariaLabel="More team actions" items={menuItems} />
      </div>
    </div>
  );
}
