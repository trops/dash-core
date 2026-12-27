import React, { useContext, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Button,
  Button2,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { placeBox, visibleBounds } from "../AppPages/menuPlacement";
import { useWidgetIssues } from "../../hooks/useIssues";
import { countText, errorText, problemsText } from "./issueText";
import { IssueDot, useRetryWidget } from "./IssueParts";

/** Open the Issues page on an issue (where there's no panel to open). */
export function openIssueOnPage(issue) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:open-page", {
      detail: { page: "issues", issueId: (issue && issue.id) || null },
    }),
  );
}

const CARD_WIDTH = 320;

/**
 * Where the open card goes: on the page itself, not inside the widget's cell,
 * so the sidebar, the next widget or a narrow cell never cuts it off. It
 * follows the chip while the dashboard scrolls or the window changes size.
 */
function useCardPlace(open, chipRef, cardRef, align) {
  const [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return undefined;
    }
    const update = () => {
      const chip = chipRef.current;
      if (!chip) return;
      // A cell being edited clips its content: what counts is the room the
      // dashboard has around the cell.
      const cell = chip.closest('[data-testid="widget-frame"]') || chip;
      setPlace(
        placeBox({
          anchor: chip.getBoundingClientRect(),
          box: {
            width: CARD_WIDTH,
            height: cardRef.current ? cardRef.current.offsetHeight : 0,
          },
          bounds: visibleBounds(cell),
          window: { width: window.innerWidth, height: window.innerHeight },
          prefer: align,
        }),
      );
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, align, chipRef, cardRef]);
  return place;
}

/**
 * WidgetIssueChip — a red "N problem(s)" chip on a widget copy with open
 * issues (issues PRD). Hover or click shows the newest one: what failed,
 * the error, "See what went wrong" (the widget's panel at Problems, or the
 * Issues page) and Retry. Nothing when the copy has no open issues.
 *
 * @param {string} component     the widget's component name
 * @param {*}      itemId        widgetItemId(its layout item): uuid, else id
 * @param {*}      workspaceId   its dashboard
 * @param {Function} [onSee]     (issue) => open its panel at Problems
 */
export const WidgetIssueChip = ({
  component,
  itemId = null,
  workspaceId = null,
  onSee = null,
  // "right": the card opens leftward (a chip at a cell's top right), as far
  // as there's room.
  align = "left",
  className = "",
}) => {
  const issues = useWidgetIssues(component, itemId, workspaceId);
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const chipRef = useRef(null);
  const cardRef = useRef(null);
  const place = useCardPlace(open, chipRef, cardRef, align);
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const { muted, strong, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const newest = issues[0];
  const { retry, note } = useRetryWidget(newest);
  if (!issues.length) return null;
  const count = countText(newest);
  const err = errorText(newest);
  const see = () => {
    setOpen(false);
    pinned.current = false;
    if (onSee) onSee(newest);
    else openIssueOnPage(newest);
  };
  return (
    <span
      ref={chipRef}
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => {
        if (!pinned.current) setOpen(false);
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        data-testid="widget-issue-chip"
        aria-label={`${problemsText(issues.length)} — see what went wrong`}
        aria-expanded={open}
        onClick={() => {
          // A click pins the card open — even when hovering opened it
          // first; a second click closes it.
          const pin = !pinned.current;
          pinned.current = pin;
          setOpen(pin);
        }}
        className={`inline-flex flex-row items-center gap-1.5 h-6 px-2.5 rounded-full border text-xs font-semibold cursor-pointer ${status.error.border} ${status.error.bg} ${status.error.text}`}
      >
        <IssueDot severity={newest.severity} />
        {problemsText(issues.length)}
      </button>
      {open
        ? createPortal(
            // The padding is the gap to the chip, so moving the mouse across it
            // doesn't close the card.
            <div
              ref={cardRef}
              className="fixed z-50 py-1"
              style={{
                width: CARD_WIDTH,
                left: place ? place.left : 0,
                top: place ? place.top : 0,
                visibility: place ? undefined : "hidden",
              }}
            >
              <div
                role="tooltip"
                data-testid="widget-issue-card"
                className={`flex flex-col gap-1.5 p-3 rounded-lg border shadow-lg text-left ${hairline} ${
                  currentTheme["bg-neutral-very-dark"] || ""
                } dr-role-surface`}
              >
                <span className="flex flex-row items-center gap-2">
                  <IssueDot severity={newest.severity} />
                  <span className={`text-sm font-semibold ${strong}`}>
                    {newest.title}
                  </span>
                </span>
                {err || count ? (
                  <span className={`text-xs ${muted}`}>
                    {[
                      err && count && !/[.!?]$/.test(err) ? `${err}.` : err,
                      count ? `${count}.` : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                ) : null}
                <span className="flex flex-row gap-2 pt-0.5">
                  <Button title="See what went wrong" size="sm" onClick={see} />
                  <Button2 title="Retry" size="sm" onClick={() => retry()} />
                </span>
                {note ? (
                  <span role="status" className={`text-xs ${muted}`}>
                    {note}
                  </span>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </span>
  );
};

export default WidgetIssueChip;
