import React, { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FontAwesomeIcon,
  ListRow,
  Sidebar,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";

import { NOT_IN_A_FOLDER, UNCATEGORIZED } from "../../utils/dashboardFolders";
import { dragProps, dropProps } from "../../utils/moveDashboard";

/** The rows the nav's arrow keys move between (DashSidebar moveFocus). */
export const NAV_ROW = "dash-nav-row";

// The collapsed nav with nothing made yet.
export const NO_DASHBOARDS = {
  key: "empty",
  label: "Dashboards",
  icon: "table-cells-large",
  dashboards: [],
};
// Everything filed: somewhere to drop a dashboard to take it out.
export const EMPTY_UNCATEGORIZED = {
  key: NOT_IN_A_FOLDER,
  label: UNCATEGORIZED,
  icon: "table-cells-large",
  dashboards: [],
};

const MENU_HEIGHT = 520;
const KEY = "dash.nav.openFolders";
const read = () => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY));
    // An older nav saved a list here; it starts over.
    return saved && !Array.isArray(saved) ? saved : {};
  } catch (e) {
    return {};
  }
};

/**
 * Which folders are open in the nav, remembered on this computer. The one
 * with the shown dashboard opens by itself until the user closes it.
 *
 * @param {string|null} shownKey  the folder the shown dashboard is in
 * @returns {[(key) => boolean, (key, open) => void]}  isOpen, setOpen
 */
export function useOpenFolders(shownKey) {
  const [open, setOpen] = useState(read);
  const save = (next) => {
    setOpen(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch (e) {
      /* remembered until the window closes */
    }
  };
  useEffect(() => {
    // Kept open once shown, so opening a dashboard in another folder
    // doesn't fold this one away.
    if (shownKey && open[shownKey] === undefined)
      save({ ...open, [shownKey]: true });
  }, [shownKey, open]);
  const isOpen = (key) => open[key] ?? key === shownKey;
  return [isOpen, (key, next) => save({ ...open, [key]: next })];
}

const icon = (name) => (
  <FontAwesomeIcon icon={name} fixedWidth className="h-3.5 w-3.5" />
);
/** Lines a dashboard up with its folder's name. */
export const IN_FOLDER = <span aria-hidden="true" className="w-3.5" />;

/** A dashboard's row, dragged onto a folder to move it there. */
export const DragRow = ({ ws, onDrag, children }) => (
  <div {...dragProps(ws, onDrag)} data-testid="nav-dashboard-drag">
    {children}
  </div>
);

/**
 * A folder in the open nav: its icon and name; a click opens or closes it.
 * A dashboard dropped anywhere on it (`onDropDashboard(id)`) moves there; it's
 * outlined while one is over it.
 */
export function NavFolder({
  group,
  open,
  onToggle,
  onDropDashboard,
  badge = null,
  children,
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      data-testid={`nav-folder-${group.key}`}
      data-drop={over ? "over" : undefined}
      className="rounded-md"
      style={
        over
          ? { outline: "1.5px solid var(--accent, currentColor)" }
          : undefined
      }
      {...dropProps({ onOver: setOver, onDrop: onDropDashboard })}
    >
      <Sidebar.Group>
        <Sidebar.Item
          className={NAV_ROW}
          icon={icon(group.icon)}
          onClick={onToggle}
          badge={
            <span className="flex items-center gap-2">
              {/* What needs you inside, while it's closed. */}
              {open ? null : badge}
              <span role="img" aria-label={open ? "open" : "closed"}>
                <FontAwesomeIcon
                  icon={open ? "chevron-down" : "chevron-right"}
                  className="h-2.5 w-2.5"
                />
              </span>
            </span>
          }
        >
          <span style={{ whiteSpace: "normal" }}>{group.label}</span>
        </Sidebar.Item>
        {open ? children : null}
      </Sidebar.Group>
    </div>
  );
}

/**
 * A folder in the collapsed nav: its icon, which opens a menu beside the bar
 * with only its dashboards, and All dashboards (Settings › Dashboards).
 * Escape or a click outside closes it.
 */
export function FolderMenu({
  group,
  activeWorkspaceId,
  attention,
  onOpen,
  onOpenAll,
}) {
  const anchorRef = useRef(null);
  const panelRef = useRef(null);
  const [open, setOpen] = useState(false);
  const { currentTheme } = useContext(ThemeContext) || {};
  const panel = getStylesForItem(themeObjects.DROPDOWN_PANEL, currentTheme, {});
  const divider = getStylesForItem(
    themeObjects.DROPDOWN_PANEL_DIVIDER,
    currentTheme,
    {},
  );
  const muted = (currentTheme || {})["text-neutral-medium"] || "";
  const needs = (ws) => attention[String(ws.id)] || 0;
  const { label, dashboards } = group;

  // Focus goes back to the folder's icon when the menu closes…
  const close = () => {
    setOpen(false);
    const button =
      anchorRef.current && anchorRef.current.querySelector("button");
    if (button) button.focus();
  };
  // …and to its first row when it opens.
  useEffect(() => {
    if (!open) return undefined;
    const first = panelRef.current && panelRef.current.querySelector("button");
    if (first) first.focus();
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const rect =
    open && anchorRef.current
      ? anchorRef.current.getBoundingClientRect()
      : null;
  const top = rect
    ? Math.max(8, Math.min(rect.top, window.innerHeight - MENU_HEIGHT - 8))
    : 0;

  return (
    <div ref={anchorRef}>
      <Sidebar.Item
        className={NAV_ROW}
        icon={icon(group.icon)}
        active={open || dashboards.some((ws) => ws.id === activeWorkspaceId)}
        attention={dashboards.some((ws) => needs(ws) > 0)}
        attentionLabel="A dashboard needs you"
        onClick={() => (open ? close() : setOpen(true))}
      >
        {label}
      </Sidebar.Item>
      {open && rect
        ? createPortal(
            <>
              <div
                className="fixed inset-0"
                style={{ zIndex: 9998 }}
                onClick={close}
              />
              <div
                ref={panelRef}
                role="dialog"
                aria-label={label}
                data-testid="nav-dashboards-menu"
                className={`fixed w-72 flex flex-col rounded-lg border shadow-xl ${panel.borderColor || ""} ${panel.backgroundColor || ""} ${panel.textColor || ""}`}
                style={{
                  zIndex: 9999,
                  left: rect.right + 8,
                  top,
                  maxHeight: MENU_HEIGHT,
                }}
              >
                <span className="px-3 pt-3 pb-1 text-sm font-semibold">
                  {label}
                </span>
                <div className="flex-1 min-h-0 overflow-y-auto px-1 pb-1">
                  <div className="flex flex-col gap-0.5">
                    {dashboards.map((ws) => (
                      <ListRow
                        key={ws.id}
                        selected={ws.id === activeWorkspaceId}
                        onClick={() => {
                          close();
                          onOpen(ws);
                        }}
                        title={ws.name || "Untitled"}
                        meta={needs(ws) > 0 ? `${needs(ws)} need you` : null}
                      />
                    ))}
                    {dashboards.length ? null : (
                      <span className={`text-sm px-2 py-1 ${muted}`}>
                        No dashboards yet.
                      </span>
                    )}
                  </div>
                </div>
                <div className={`border-t p-1 ${divider.borderColor || ""}`}>
                  <ListRow
                    onClick={() => {
                      close();
                      onOpenAll();
                    }}
                    title="All dashboards"
                    testId="menu-all-dashboards"
                  />
                </div>
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}
