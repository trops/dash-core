import React, { useContext, useEffect, useRef, useState } from "react";
import {
  ThemeContext,
  getStylesForItem,
  themeObjects,
  useStatusTokens,
} from "@trops/dash-react";
import { OverflowMenu } from "../../AppPages/ManageLayout";
import { WidgetFrameContext } from "./widgetFrameContext";
import { useWidgetIssues, isIssueOfWidget } from "../../../hooks/useIssues";
import { WidgetIssueChip } from "../../Issues/WidgetIssueChip";
import { RETRY_WIDGET_EVENT } from "../../Issues/issueActions";
import { EDIT_CARD_STYLE } from "./editModeStyle";

/**
 * GridCellFrame — the frame around an occupied grid cell's widget, in BOTH
 * view and edit mode (create-entry phase 1c).
 *
 * The element tree is identical in both modes — only the slots' content and
 * the root's classes change — so the widget passed as `children` stays
 * mounted when the dashboard switches modes instead of being rebuilt (and
 * reconnecting its providers). Viewing it's bare (DASH-290): the widget
 * draws itself; the frame only overlays its ⋯ menu (Pop out, on hover or
 * focus), the problems chip and the problem edge. Editing it's one
 * WidgetChrome-style card with the edit header and footer.
 *
 * Declared at module level on purpose: a component declared inside another
 * component's render is a new type on every render and remounts its subtree.
 *
 * @param {boolean} editing
 * @param {React.ReactNode} header  edit-mode header (WidgetCard.Header)
 * @param {React.ReactNode} footer  edit-mode footer (WidgetCard.Footer)
 * @param {Function} [onPopout]     view mode: pop the widget out (its ⋯)
 * @param {Array}    [menuItems]    view mode: its ⋯ menu (DASH-314, the
 *   WidgetMenu board: Settings, Events, Pop out, Move or resize…, Remove
 *   from dashboard), OverflowMenu items; without it, just Pop out
 * @param {React.ReactNode} [badge] view mode: shown at the top right
 * @param {object} [issueTarget]    this copy — { component, itemId,
 *   workspaceId } (itemId = widgetItemId(item)) — for its open issues
 *   (issues PRD): a problem-coloured edge, its problems chip at the top
 *   right in view mode (the card header has it while editing), and Retry
 *   from the Issues screens remounts just this copy.
 * @param {Function} [onSeeIssue]   view mode: the chip's "See what went wrong"
 * @param {React.ReactNode} children the cell body wrapping the widget — the
 *   same component type in both modes
 * @param {Function} [onSelect]     edit mode: select this widget (phase 1c)
 * @param {string}   [label]        the widget's name: its ⋯ menu's label,
 *   and the frame's name for screen readers while editing
 * @param {boolean}  [selected]     edit mode: this widget is selected
 * @param {boolean}  [related]      edit mode: connected to the selection
 * @param {boolean}  [dimmed]       edit mode: unrelated to a selected bot
 */
export function GridCellFrame({
  editing,
  header = null,
  footer = null,
  onPopout = null,
  menuItems = null,
  badge = null,
  issueTarget = null,
  onSeeIssue = null,
  onSelect = null,
  label = "",
  selected = false,
  related = false,
  dimmed = false,
  children,
}) {
  const target = issueTarget || {};
  const issues = useWidgetIssues(
    target.component || null,
    target.itemId ?? null,
    target.workspaceId ?? null,
  );
  const hasIssues = issues.length > 0;
  // Retry (Issues screens): this copy alone remounts — its error boundary
  // and its calls start over.
  const [retryCount, setRetryCount] = useState(0);
  const targetRef = useRef(target);
  targetRef.current = target;
  useEffect(() => {
    if (!target.component || typeof window === "undefined") return undefined;
    const onRetry = (e) => {
      const d = (e && e.detail) || {};
      const t = targetRef.current;
      const mine = isIssueOfWidget(
        {
          asset: {
            kind: "widget",
            component: d.component,
            itemId: d.itemId,
            workspaceId: d.workspaceId,
          },
        },
        t.component,
        t.itemId ?? null,
        t.workspaceId ?? null,
      );
      if (!mine) return;
      d.handled = true;
      setRetryCount((n) => n + 1);
    };
    window.addEventListener(RETRY_WIDGET_EVENT, onRetry);
    return () => window.removeEventListener(RETRY_WIDGET_EVENT, onRetry);
  }, [target.component]);
  const viewItems =
    Array.isArray(menuItems) && menuItems.length
      ? menuItems
      : typeof onPopout === "function"
        ? [{ label: "Pop out", onClick: () => onPopout() }]
        : [];
  const showPopout = !editing && viewItems.length > 0;
  const canSelect = editing && typeof onSelect === "function";
  const state = !editing
    ? undefined
    : selected
      ? "selected"
      : related
        ? "related"
        : dimmed
          ? "dimmed"
          : undefined;
  const currentTheme = (useContext(ThemeContext) || {}).currentTheme || {};
  const status = useStatusTokens();
  // Viewing, the frame is bare (DASH-290, John's call): no card, padding or
  // title of its own — a widget draws its own content and Panel, and the
  // dashboard can read as one space. It only adds what isn't decoration,
  // as overlays that take no room: the ⋯ menu (Pop out) at the top right on
  // hover or keyboard focus, the problems chip, and the problem edge.
  // Editing, it's one WidgetChrome-style card (12px corners, a hairline, no
  // line under the header) with the edit header. Theme tokens only (they
  // follow light/dark). Selected / related / a problem are a 2px edge drawn
  // over it; dimmed fades the whole card.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const chrome = getStylesForItem(themeObjects.WIDGET_CHROME, currentTheme, {});
  const hairline = `${currentTheme["border-neutral-dark"] || ""} dr-role-hairline`;
  const edge =
    state === "selected"
      ? `border-2 ${currentTheme["border-primary-medium"] || ""}`
      : state === "related"
        ? `border-2 ${status.success.accentBorder}`
        : hasIssues
          ? `border-2 ${status.error.accentBorder}`
          : "";
  const fadeClass = state === "dimmed" ? "opacity-50" : "";
  const menuShown = hovered || focused;
  // Viewing: the problems chip and the ⋯, in one row at the top right,
  // never over the widget's own title at the left.
  const viewCorner =
    hasIssues || badge || showPopout ? (
      <span
        className="absolute top-1 right-1 z-10 flex flex-row items-center gap-1"
        data-testid="widget-frame-corner"
      >
        {badge}
        {hasIssues ? (
          <WidgetIssueChip
            align="right"
            component={target.component}
            itemId={target.itemId ?? null}
            workspaceId={target.workspaceId ?? null}
            onSee={onSeeIssue}
          />
        ) : null}
        {showPopout ? (
          <span
            className={`dr-row-actions transition-opacity ${
              menuShown ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            data-testid="widget-frame-menu"
          >
            <OverflowMenu
              quiet
              ariaLabel={label ? `${label} widget menu` : "Widget menu"}
              items={viewItems}
            />
          </span>
        ) : null}
      </span>
    ) : null;
  return (
    <div
      className={
        editing
          ? `relative flex flex-col w-full h-full min-h-0 overflow-hidden rounded-xl border ${chrome.backgroundColor || ""} ${hairline} ${fadeClass}`
          : "relative flex flex-col w-full h-full min-h-0"
      }
      // Editing: the EditMode board's card (DASH-319), a solid surface
      // with a dashed accent edge (not dr-card: its !important solid
      // hairline would win over the dash).
      style={editing ? EDIT_CARD_STYLE : undefined}
      data-state={state}
      data-testid="widget-frame"
      role={canSelect ? "group" : undefined}
      aria-label={canSelect ? label || undefined : undefined}
      tabIndex={canSelect ? 0 : undefined}
      onClick={canSelect ? () => onSelect() : undefined}
      onKeyDown={
        canSelect
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect();
              }
            }
          : undefined
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      {editing ? header : null}
      {/* The same element in both modes, so the widget stays mounted. */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {/* Editing, the card has the widget's name and edge, so what's
            drawn in its place (the guard's Paused / Stopped) leaves out its
            own; viewing, the frame is bare and they keep theirs. */}
        <WidgetFrameContext.Provider value={!!editing}>
          <React.Fragment key={`retry-${retryCount}`}>
            {children}
          </React.Fragment>
        </WidgetFrameContext.Provider>
      </div>
      {editing ? footer : viewCorner}
      {edge ? (
        <span
          aria-hidden="true"
          data-testid="widget-frame-edge"
          className={`pointer-events-none absolute inset-0 ${
            editing ? "rounded-xl" : "rounded-lg"
          } ${edge}`}
        />
      ) : null}
    </div>
  );
}
