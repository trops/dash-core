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

/**
 * GridCellFrame — the frame around an occupied grid cell's widget, in BOTH
 * view and edit mode (create-entry phase 1c).
 *
 * The element tree is identical in both modes — only the slots' content and
 * the root's classes change — so the widget passed as `children` stays
 * mounted when the dashboard switches modes instead of being rebuilt (and
 * reconnecting its providers). Both modes are one WidgetChrome-style card
 * (DASH-290): edit mode shows the edit header and footer; view mode shows
 * the widget's title and its ⋯ menu (Pop out).
 *
 * Declared at module level on purpose: a component declared inside another
 * component's render is a new type on every render and remounts its subtree.
 *
 * @param {boolean} editing
 * @param {React.ReactNode} header  edit-mode header (WidgetCard.Header)
 * @param {React.ReactNode} footer  edit-mode footer (WidgetCard.Footer)
 * @param {Function} [onPopout]     view mode: pop the widget out (its ⋯)
 * @param {React.ReactNode} [badge] view mode: shown beside the title's menu
 * @param {object} [issueTarget]    this copy — { component, itemId,
 *   workspaceId } (itemId = widgetItemId(item)) — for its open issues
 *   (issues PRD): a problem-coloured edge, its problems chip beside the
 *   title in view mode (the card header has it while editing), and Retry
 *   from the Issues screens remounts just this copy.
 * @param {Function} [onSeeIssue]   view mode: the chip's "See what went wrong"
 * @param {React.ReactNode} children the cell body wrapping the widget — the
 *   same component type in both modes
 * @param {Function} [onSelect]     edit mode: select this widget (phase 1c)
 * @param {string}   [label]        the widget's name: view mode's title,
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
  const showPopout = !editing && typeof onPopout === "function";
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
  // One card around the widget in both modes, WidgetChrome's look
  // (DASH-290, the dash-react Screens/Main story): its surface, a hairline,
  // 12px corners, no line under the title. Theme tokens only (they follow
  // light/dark). The state — selected, related, a problem — is a 2px edge
  // drawn over the card's own; dimmed fades the whole card.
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
  // Viewing: the title and the widget's menu (WidgetChrome's header), with
  // its problems chip before the menu — never over the widget itself.
  const viewHeader = (
    <div
      className="flex flex-row items-center justify-between gap-2 px-4 pt-3 pb-1"
      data-testid="widget-frame-header"
    >
      <div
        className={`text-sm font-semibold truncate ${chrome.textColor || ""}`}
      >
        {label}
      </div>
      <div className="flex flex-row items-center gap-1 shrink-0">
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
          <OverflowMenu
            quiet
            ariaLabel={label ? `${label} widget menu` : "Widget menu"}
            items={[
              {
                label: "Pop out",
                icon: "arrow-up-right-from-square",
                onClick: () => onPopout(),
              },
            ]}
          />
        ) : null}
      </div>
    </div>
  );
  return (
    <div
      className={`dr-card relative flex flex-col w-full h-full min-h-0 overflow-hidden rounded-xl border ${chrome.backgroundColor || ""} ${hairline} ${fadeClass}`}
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
    >
      {editing ? header : viewHeader}
      {/* The same element in both modes, so the widget stays mounted. */}
      <div
        className={`relative flex-1 min-h-0 flex flex-col ${
          editing ? "" : "overflow-auto px-4 pb-4"
        }`}
      >
        <WidgetFrameContext.Provider value={true}>
          <React.Fragment key={`retry-${retryCount}`}>
            {children}
          </React.Fragment>
        </WidgetFrameContext.Provider>
      </div>
      {editing ? footer : null}
      {edge ? (
        <span
          aria-hidden="true"
          data-testid="widget-frame-edge"
          className={`pointer-events-none absolute inset-0 rounded-xl ${edge}`}
        />
      ) : null}
    </div>
  );
}
