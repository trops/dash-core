import React, { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ButtonIcon3,
  ChatAvatar,
  ConfirmationModal,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  Sidebar,
  StatusBadge,
  SubHeading3,
  ThemeContext,
  getStylesForItem,
  themeObjects,
  useSidebar,
  useStatusTokens,
} from "@trops/dash-react";
import { Popover, Transition } from "@headlessui/react";
import { AppContext } from "../../Context/App/AppContext";
import { ListGroupLabel } from "../AppPages/ManageLayout";
import { WidthGrip, usePanelWidth } from "../Home/panelWidth";
import {
  NOT_IN_A_FOLDER,
  dashboardsIn,
  newestFirst,
  sortedFolders,
} from "../../utils/dashboardFolders";

/** "John Giatropoulos" → "JG"; one word → its first two letters. */
export const initialsOf = (name) => {
  const words = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
};

const CollapsibleContent = ({ children }) => {
  const { collapsed } = useSidebar();
  return collapsed ? null : children;
};

/**
 * The nav's dashboards, grouped by folder (DASH-292 keeps what the folders
 * in the old nav did): one group per folder with dashboards in it, A–Z,
 * then Not in a folder; newest changed first in each. With one group only
 * it's just "Dashboards". `query` keeps the dashboards whose name has it.
 */
export function dashboardGroups(workspaces = [], menuItems = [], query = "") {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  const keep = (list) =>
    newestFirst(
      q ? list.filter((ws) => (ws.name || "").toLowerCase().includes(q)) : list,
    );
  const groups = sortedFolders(menuItems)
    .map((f) => ({
      key: String(f.id),
      label: f.name || "Untitled",
      dashboards: keep(dashboardsIn(f.id, workspaces, menuItems)),
    }))
    .filter((g) => g.dashboards.length);
  const loose = keep(dashboardsIn(NOT_IN_A_FOLDER, workspaces, menuItems));
  if (loose.length) {
    groups.push({
      key: NOT_IN_A_FOLDER,
      label: "Not in a folder",
      dashboards: loose,
    });
  }
  if (groups.length === 1) groups[0] = { ...groups[0], label: "Dashboards" };
  return groups;
}

const SETTINGS_LOOK = "Something in Settings needs a look";

// Arrow keys move between the nav's rows (the search box, then each
// dashboard, + New dashboard, Settings).
const NAV_ROW = "dash-nav-row";
function moveFocus(root, from, step) {
  if (!root) return;
  const rows = [...root.querySelectorAll(`input[type="search"], .${NAV_ROW}`)];
  const i = rows.indexOf(from);
  const next = rows[i + step];
  if (next) next.focus();
}

/**
 * DashSidebar — the app's left nav (DASH-292, the Main mockup): Dash, a
 * search box, every dashboard as a plain text list grouped by folder with
 * what needs you on each, + New dashboard, and Settings at the bottom.
 * The Manage pages (Bots, Jobs, Providers, Skills, Widgets, Issues,
 * Themes) and app settings are in Settings; there are no tabs.
 *
 * Search: typing keeps the dashboards whose name has it; Enter opens the
 * first, ↓/↑ move through the list, Esc clears. With nothing matching,
 * Enter (or "Search everything") opens the ⌘K palette, which still opens
 * from anywhere.
 *
 * @param {object[]} workspaces
 * @param {object[]} menuItems  the folders
 * @param {*} activeWorkspaceId  the dashboard shown
 * @param {object} attention  { [dashboardId]: count } — what needs you
 * @param {boolean} settingsAttention  a dot on Settings (Issues, setup)
 */
export const DashSidebar = ({
  collapsed,
  onCollapsedChange,
  workspaces = [],
  menuItems = [],
  activeWorkspaceId = null,
  attention = {},
  settingsAttention = false,
  authStatus = "loading",
  authProfile = null,
  onOpenWorkspace,
  onNewDashboard,
  // The + beside Dash (screen map mark 64): the Create window.
  onCreate = null,
  onOpenSettings,
  onOpenCommandPalette,
  onSignIn,
  onSignOut,
}) => {
  const { themeVariant, changeThemeVariant } = useContext(ThemeContext);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  const [width, setWidth, range] = usePanelWidth("dash:nav-width", {
    start: 272,
    min: 200,
    max: 480,
  });
  const groups = dashboardGroups(workspaces, menuItems, query);
  const matches = groups.flatMap((g) => g.dashboards);
  const searching = query.trim() !== "";

  const open = (ws) => {
    if (ws && onOpenWorkspace) onOpenWorkspace(ws);
  };
  const searchAll = () => onOpenCommandPalette && onOpenCommandPalette();

  const onSearchKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!searching) return;
      if (matches.length) {
        open(matches[0]);
        setQuery("");
      } else searchAll();
    } else if (e.key === "Escape" && searching) {
      e.preventDefault();
      setQuery("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      moveFocus(rootRef.current, e.target, 1);
    }
  };
  const onListKey = (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(rootRef.current, e.target, e.key === "ArrowDown" ? 1 : -1);
    }
  };

  const badge = (ws) => {
    const n = attention[String(ws.id)] || 0;
    return n > 0 ? (
      <StatusBadge dot={false} state="warning" size="xs">
        {String(n)}
      </StatusBadge>
    ) : null;
  };

  return (
    <div
      className="flex h-full flex-shrink-0"
      style={{ "--rail-w": `${width}px` }}
    >
      <Sidebar
        collapsed={collapsed}
        onCollapsedChange={onCollapsedChange}
        width="w-52"
        collapsedWidth="w-12"
        // dr-rail: a raised region with a hairline edge (layout rule 1).
        className="dr-rail"
      >
        <div
          ref={rootRef}
          onKeyDown={onListKey}
          className="flex flex-col flex-1 min-h-0"
          data-testid="dash-nav"
        >
          {collapsed ? null : (
            <WidthGrip
              label="Sidebar width"
              side="right"
              width={width}
              range={range}
              onChange={setWidth}
            />
          )}
          <Sidebar.Header>
            {/* The account menu and Collapse sidebar are in the footer,
              beside Settings (John, 2026-12-14; DASH-308 had them here). */}
            <div className="relative flex items-center justify-between gap-2 px-2 pb-3">
              <CollapsibleContent>
                {/* The board's brand: "Dash" across the nav's width. */}
                <div className="flex-1 min-w-0">
                  <SubHeading3
                    padding={false}
                    title="Dash"
                    className="font-bold w-full"
                  />
                </div>
                {onCreate ? (
                  <ButtonIcon3
                    icon="plus"
                    variant="outline"
                    ariaLabel="Make something"
                    tooltip="Make something: a dashboard, widget, bot, theme or skill"
                    tooltipSide="bottom"
                    onClick={onCreate}
                  />
                ) : null}
              </CollapsibleContent>
            </div>
            <CollapsibleContent>
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search or run…"
                ariaLabel="Search dashboards"
                // The board's quiet "Search or run…" (DASH-308).
                inputClassName="dr-role-faint"
                onKeyDown={onSearchKey}
              />
            </CollapsibleContent>
          </Sidebar.Header>

          {/* min-h-0: a long list scrolls instead of pushing Settings off. */}
          <Sidebar.Content className="min-h-0 px-3 pt-0">
            {collapsed ? (
              <Sidebar.Item
                className={NAV_ROW}
                icon={
                  <FontAwesomeIcon
                    icon="magnifying-glass"
                    className="h-3.5 w-3.5"
                  />
                }
                onClick={searchAll}
              >
                Search
              </Sidebar.Item>
            ) : null}
            {collapsed ? (
              // Collapsed: one Dashboards icon that opens a menu beside the
              // bar, as before DASH-292 (John, 2026-12-15: one dot per
              // dashboard can't be read).
              <DashboardsMenu
                workspaces={workspaces}
                menuItems={menuItems}
                activeWorkspaceId={activeWorkspaceId}
                attention={attention}
                onOpen={open}
                onOpenAll={() => onOpenSettings && onOpenSettings("dashboards")}
              />
            ) : null}
            {(collapsed ? [] : groups).map((g) => (
              <Sidebar.Group key={g.key} label={g.label}>
                {g.dashboards.map((ws) => (
                  <Sidebar.Item
                    key={ws.id}
                    className={NAV_ROW}
                    active={ws.id === activeWorkspaceId}
                    badge={badge(ws)}
                    onClick={() => {
                      open(ws);
                      setQuery("");
                    }}
                  >
                    {/* A long name wraps, as on the board (DASH-308). */}
                    <span style={{ whiteSpace: "normal" }}>
                      {ws.name || "Untitled"}
                    </span>
                  </Sidebar.Item>
                ))}
              </Sidebar.Group>
            ))}
            {searching && !matches.length ? (
              <Sidebar.Group label="Dashboards">
                <Sidebar.Item
                  className={NAV_ROW}
                  icon={
                    <FontAwesomeIcon
                      icon="magnifying-glass"
                      className="h-3.5 w-3.5"
                    />
                  }
                  badge="⌘K"
                  onClick={searchAll}
                >
                  Search everything
                </Sidebar.Item>
              </Sidebar.Group>
            ) : null}
            <Sidebar.Item
              className={NAV_ROW}
              icon={<FontAwesomeIcon icon="plus" className="h-3 w-3" />}
              onClick={onNewDashboard}
            >
              New dashboard
            </Sidebar.Item>
          </Sidebar.Content>

          <Sidebar.Footer border={false}>
            <div className="flex flex-row items-center gap-1">
              <div className="flex-1 min-w-0">
                <Sidebar.Item
                  className={NAV_ROW}
                  // The gear shows open or collapsed (the screen map's
                  // Settings row, DASH-329).
                  // Collapsed, its dot sits on the gear's corner, so the gear
                  // stays centred with the icons above it (John, 2026-12-22).
                  icon={
                    <span className="relative flex">
                      <FontAwesomeIcon icon="cog" className="h-3.5 w-3.5" />
                      {collapsed && settingsAttention ? (
                        <span
                          role="img"
                          aria-label={SETTINGS_LOOK}
                          className="dr-sidebar-attention absolute rounded-full"
                          style={{
                            width: 6,
                            height: 6,
                            top: -3,
                            right: -4,
                            background: "var(--amber, #ffab40)",
                          }}
                        />
                      ) : null}
                    </span>
                  }
                  attention={!collapsed && !!settingsAttention}
                  attentionLabel={SETTINGS_LOOK}
                  onClick={() => onOpenSettings && onOpenSettings("general")}
                >
                  Settings
                </Sidebar.Item>
              </div>
            </div>
            {/* Under Settings: the account menu, then Collapse sidebar at
              the right (the screen map's footer, John 2026-12-14).
              Collapsed, the account's icon sits over the expand button. */}
            <div
              className={`flex items-center gap-1 pt-2 ${
                collapsed
                  ? "flex-col justify-center"
                  : "flex-row justify-between"
              }`}
              data-testid="dash-nav-account-row"
            >
              <FooterPopover
                iconOnly={collapsed}
                themeVariant={themeVariant}
                changeThemeVariant={changeThemeVariant}
                authStatus={authStatus}
                authProfile={authProfile}
                onOpenSettings={onOpenSettings}
                onSignIn={onSignIn}
                onSignOut={onSignOut}
              />
              <Sidebar.Trigger />
            </div>
          </Sidebar.Footer>
        </div>
      </Sidebar>
    </div>
  );
};

/**
 * The account menu, at the foot of the nav under Settings, beside the
 * collapse button:
 * profiles, light / dark, Do Not Disturb, Check for updates, sign in / out.
 */
const MENU_HEIGHT = 520;

/**
 * The collapsed nav's Dashboards icon: a menu beside the bar with Find,
 * every dashboard by folder (what needs you on each), and All dashboards
 * (Settings › Dashboards). Restored from before DASH-292.
 */
const DashboardsMenu = ({
  workspaces,
  menuItems,
  activeWorkspaceId,
  attention,
  onOpen,
  onOpenAll,
}) => {
  const anchorRef = useRef(null);
  const panelRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { currentTheme } = useContext(ThemeContext) || {};
  const panelStyles = getStylesForItem(
    themeObjects.DROPDOWN_PANEL,
    currentTheme,
    {},
  );
  const dividerStyles = getStylesForItem(
    themeObjects.DROPDOWN_PANEL_DIVIDER,
    currentTheme,
    {},
  );
  const muted = (currentTheme || {})["text-neutral-medium"] || "";
  const waiting = workspaces.some((ws) => (attention[String(ws.id)] || 0) > 0);

  // Focus goes back to the Dashboards icon when the menu closes…
  const close = () => {
    setOpen(false);
    setQuery("");
    const button =
      anchorRef.current && anchorRef.current.querySelector("button");
    if (button) button.focus();
  };
  // …and into Find when it opens.
  useEffect(() => {
    if (!open || !panelRef.current) return;
    const input = panelRef.current.querySelector("input");
    if (input) input.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const groups = dashboardGroups(workspaces, menuItems, query);
  const first = groups.length ? groups[0].dashboards[0] : null;
  const pick = (ws) => {
    close();
    onOpen(ws);
  };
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
        icon={
          <FontAwesomeIcon icon="table-cells-large" className="h-3.5 w-3.5" />
        }
        active={open}
        attention={waiting}
        attentionLabel="A dashboard needs you"
        onClick={() => (open ? close() : setOpen(true))}
      >
        Dashboards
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
                aria-label="Dashboards"
                data-testid="nav-dashboards-menu"
                className={`fixed w-72 flex flex-col rounded-lg border shadow-xl ${panelStyles.borderColor || ""} ${panelStyles.backgroundColor || ""} ${panelStyles.textColor || ""}`}
                style={{
                  zIndex: 9999,
                  left: rect.right + 8,
                  top,
                  maxHeight: MENU_HEIGHT,
                }}
              >
                <div className="flex flex-col gap-2 p-2">
                  <span className="px-1 text-sm font-semibold">Dashboards</span>
                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder="Find a dashboard…"
                    ariaLabel="Find a dashboard"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && first) {
                        e.preventDefault();
                        pick(first);
                      }
                    }}
                  />
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto px-1 pb-1">
                  <div className="flex flex-col gap-0.5">
                    {groups.length ? (
                      groups.map((g) => (
                        <div key={g.key} className="flex flex-col gap-0.5">
                          <ListGroupLabel text={g.label} />
                          {g.dashboards.map((ws) => {
                            const n = attention[String(ws.id)] || 0;
                            return (
                              <ListRow
                                key={ws.id}
                                icon="table-cells-large"
                                selected={ws.id === activeWorkspaceId}
                                onClick={() => pick(ws)}
                                title={ws.name || "Untitled"}
                                meta={n > 0 ? `${n} need you` : null}
                              />
                            );
                          })}
                        </div>
                      ))
                    ) : (
                      <span className={`text-sm px-2 py-1 ${muted}`}>
                        No dashboards match.
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className={`border-t p-1 ${dividerStyles.borderColor || ""}`}
                >
                  <div className="flex flex-row items-center">
                    <div className="flex-1 min-w-0">
                      <ListRow
                        icon="table-cells-large"
                        onClick={() => {
                          close();
                          onOpenAll();
                        }}
                        title="All dashboards"
                        testId="menu-all-dashboards"
                      />
                    </div>
                    <span
                      aria-hidden="true"
                      className={`text-xs px-2 ${muted}`}
                    >
                      {workspaces.length}
                    </span>
                  </div>
                </div>
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
};

const FooterPopover = ({
  themeVariant,
  changeThemeVariant,
  authStatus,
  authProfile,
  onOpenSettings,
  onSignIn,
  onSignOut,
  iconOnly = false,
}) => {
  const buttonRef = useRef(null);
  const [doNotDisturb, setDoNotDisturb] = useState(false);
  const { currentTheme } = useContext(ThemeContext) || {};
  const appContext = useContext(AppContext) || {};
  const triggerAppUpdatesCheck = appContext.triggerAppUpdatesCheck;
  const appId = appContext.credentials?.appId;
  const profileSwitch = useProfileSwitch(appId);
  const activeProfile =
    profileSwitch.profiles.length > 1
      ? profileSwitch.profiles.find((p) => p.id === profileSwitch.activeId)
      : null;

  // The menu uses the theme's dropdown colors, so it reads in light mode too.
  const panelStyles = getStylesForItem(
    themeObjects.DROPDOWN_PANEL,
    currentTheme,
    {},
  );
  const headerStyles = getStylesForItem(
    themeObjects.DROPDOWN_PANEL_HEADER,
    currentTheme,
    {},
  );
  const dividerStyles = getStylesForItem(
    themeObjects.DROPDOWN_PANEL_DIVIDER,
    currentTheme,
    {},
  );
  const divider = (
    <div className={`border-t ${dividerStyles.borderColor || ""} my-1`} />
  );

  const accountName =
    authStatus === "authenticated" && authProfile
      ? authProfile.displayName || authProfile.username
      : "Account";
  // With more than one profile, the footer says which one you're in.
  const displayName = activeProfile
    ? `${accountName} · ${activeProfile.name}`
    : accountName;

  // Load initial DND state
  useEffect(() => {
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), 2000),
    );
    const fetch = window.mainApi?.notifications?.getPreferences();
    if (fetch) {
      Promise.race([fetch, timeout])
        .then((prefs) => {
          if (prefs) setDoNotDisturb(prefs.doNotDisturb);
        })
        .catch(() => {});
    }
  }, []);

  // Sync when toggled from macOS menu
  useEffect(() => {
    const cleanup = window.mainApi?.notifications?.onDndChanged?.((dnd) => {
      setDoNotDisturb(dnd);
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  function handleToggleDnd() {
    const newValue = !doNotDisturb;
    setDoNotDisturb(newValue);
    window.mainApi?.notifications
      ?.setGlobal({ doNotDisturb: newValue })
      ?.catch(() => {});
  }

  return (
    <>
      {profileSwitch.confirm}
      <Popover className="relative">
        {({ open, close }) => {
          const rect =
            open && buttonRef.current
              ? buttonRef.current.getBoundingClientRect()
              : null;

          return (
            <>
              <WhenOpened open={open} onOpen={profileSwitch.reload} />
              <Popover.Button
                ref={buttonRef}
                // The board's account row: avatar and name (DASH-327).
                data-icon-only={iconOnly ? "true" : undefined}
                className="flex items-center gap-2 h-8 min-w-0 px-1.5 rounded-md text-sm opacity-80 hover:opacity-100 transition-opacity duration-150 cursor-pointer focus:outline-none focus-visible:ring-2"
                title={displayName}
                aria-label={`Account: ${displayName}`}
              >
                <ChatAvatar size="md" color="slate">
                  {authStatus === "authenticated" ? (
                    initialsOf(accountName)
                  ) : (
                    <FontAwesomeIcon icon="user" className="h-3 w-3" />
                  )}
                </ChatAvatar>
                {iconOnly ? null : (
                  <span className="truncate">{displayName}</span>
                )}
              </Popover.Button>
              {createPortal(
                <Transition
                  show={open}
                  enter="transition ease-out duration-100"
                  enterFrom="transform opacity-0 scale-95"
                  enterTo="transform opacity-100 scale-100"
                  leave="transition ease-in duration-75"
                  leaveFrom="transform opacity-100 scale-100"
                  leaveTo="transform opacity-0 scale-95"
                >
                  <div
                    className="fixed inset-0"
                    style={{ zIndex: 9998 }}
                    onClick={close}
                  />
                  <Popover.Panel
                    static
                    className={`fixed w-56 rounded-lg border ${panelStyles.borderColor || ""} ${panelStyles.backgroundColor || ""} ${panelStyles.textColor || ""} shadow-xl`}
                    // Over the button, at the foot of the nav (under it if
                    // it ever sits high).
                    style={
                      rect && rect.top < window.innerHeight / 2
                        ? {
                            zIndex: 9999,
                            left: rect.left,
                            top: rect.bottom + 8,
                          }
                        : {
                            zIndex: 9999,
                            left: rect?.left ?? 0,
                            bottom: rect
                              ? window.innerHeight - rect.top + 8
                              : 0,
                          }
                    }
                  >
                    <div className="p-1.5 space-y-0.5">
                      {/* Profiles (dash-profiles PRD) — only once there is
                        more than Default, so one-profile users see no
                        change. Picking one switches; the window reloads. */}
                      {profileSwitch.profiles.length > 1 ? (
                        <>
                          <div
                            className={`uppercase text-xs font-semibold px-3 py-1.5 ${headerStyles.textColor || ""}`}
                          >
                            Profiles
                          </div>
                          {profileSwitch.profiles.map((p) => (
                            <PopoverItem
                              key={p.id}
                              icon={
                                p.id === profileSwitch.activeId
                                  ? "circle-check"
                                  : "user"
                              }
                              label={p.name}
                              current={p.id === profileSwitch.activeId}
                              onClick={() => {
                                close();
                                if (p.id !== profileSwitch.activeId) {
                                  profileSwitch.request(p);
                                }
                              }}
                            />
                          ))}
                          <PopoverItem
                            icon="users-gear"
                            label="Manage profiles…"
                            onClick={() => {
                              onOpenSettings("profiles");
                              close();
                            }}
                          />
                          {divider}
                        </>
                      ) : null}
                      <PopoverItem
                        icon={themeVariant === "dark" ? "sun" : "moon"}
                        label={
                          themeVariant === "dark" ? "Light Mode" : "Dark Mode"
                        }
                        onClick={() => {
                          changeThemeVariant(
                            themeVariant === "dark" ? "light" : "dark",
                          );
                          close();
                        }}
                      />
                      <PopoverItem
                        icon={doNotDisturb ? "bell-slash" : "bell"}
                        label="Do Not Disturb"
                        onClick={handleToggleDnd}
                        active={doNotDisturb}
                      />
                      {/* Always rendered — if AppContext isn't above the
                        sidebar in some edge mount path the click
                        no-ops rather than the item vanishing.
                        Previously gated on `typeof === "function"`
                        which hid the item entirely whenever the
                        consuming app hadn't propagated AppContext,
                        making the feature invisible instead of just
                        inert. */}
                      <PopoverItem
                        icon="arrows-rotate"
                        label="Check for updates"
                        onClick={() => {
                          if (typeof triggerAppUpdatesCheck === "function") {
                            triggerAppUpdatesCheck();
                          } else {
                            (window.__DASH_DEBUG ||= []).push({
                              t: Date.now(),
                              src: "DashSidebar",
                              event:
                                "triggerAppUpdatesCheck:missing-from-context",
                            });
                          }
                          close();
                        }}
                      />
                      {/* Same gating logic surfaces as a tiny inline
                        hint when the context is missing — invisible
                        in the normal case but tells us what's
                        happening if a future mount path drops
                        AppContext. Uses safelist-safe text-xs (the
                        previous diagnostic used text-[10px] which is
                        an arbitrary-value class outside the safelist
                        and silently fails to render in dash-electron's
                        prebuilt CSS bundle). */}

                      {divider}

                      {authStatus === "authenticated" ? (
                        <PopoverItem
                          icon="right-from-bracket"
                          label="Sign Out"
                          onClick={() => {
                            onSignOut();
                            close();
                          }}
                        />
                      ) : (
                        <PopoverItem
                          icon="right-to-bracket"
                          label="Sign In"
                          onClick={() => {
                            onSignIn();
                            close();
                          }}
                        />
                      )}
                    </div>
                  </Popover.Panel>
                </Transition>,
                document.body,
              )}
            </>
          );
        }}
      </Popover>
    </>
  );
};

/**
 * The account menu's profile list: loads the profiles, and switches —
 * asking first when bots are running, since switching stops the ones not
 * in the new profile. The main process reloads the window on success.
 */
function useProfileSwitch(appId) {
  const [profiles, setProfiles] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [pending, setPending] = useState(null);

  // Read on mount and each time the menu opens (a profile may have been
  // created in Settings since).
  const reload = React.useCallback(() => {
    const api = window.mainApi?.profiles;
    if (!appId || !api) return;
    Promise.resolve(api.list(appId))
      .then((res) => {
        if (!res || !res.success) return;
        setProfiles(res.profiles || []);
        setActiveId(res.activeProfileId);
      })
      .catch(() => {});
  }, [appId]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function doSwitch(profile) {
    setPending(null);
    await window.mainApi?.profiles?.switch?.(appId, profile.id);
  }

  async function request(profile) {
    let running = [];
    try {
      running = (await window.mainApi?.bots?.listRunning?.()) || [];
    } catch (_e) {
      running = [];
    }
    if (running.length) setPending({ profile, running });
    else doSwitch(profile);
  }

  const count = pending ? pending.running.length : 0;
  const confirm = pending ? (
    <ConfirmationModal
      isOpen
      setIsOpen={() => setPending(null)}
      title={`Switch to ${pending.profile.name}`}
      message={`${count} bot${count === 1 ? " is" : "s are"} running. Switching stops ${
        count === 1 ? "it" : "them"
      } unless ${count === 1 ? "it's" : "they're"} also in ${pending.profile.name}.`}
      confirmLabel="Switch"
      onConfirm={() => doSwitch(pending.profile)}
      onCancel={() => setPending(null)}
    />
  ) : null;

  return { profiles, activeId, request, confirm, reload };
}

// Calls onOpen each time the menu opens (headlessui's Popover.Button
// doesn't pass an onClick through).
const WhenOpened = ({ open, onOpen }) => {
  useEffect(() => {
    if (open) onOpen();
  }, [open, onOpen]);
  return null;
};

const PopoverItem = ({
  icon,
  label,
  onClick,
  active = false,
  current = false,
}) => {
  const statusTokens = useStatusTokens();
  return (
    <ListRow
      icon={
        <FontAwesomeIcon icon={icon} className="h-3.5 w-3.5 flex-shrink-0" />
      }
      title={label}
      selected={current}
      onClick={onClick}
      trailing={
        active ? (
          <span
            className={`h-1.5 w-1.5 rounded-full flex-shrink-0 mr-2 ${statusTokens.warning.solidBg}`}
          />
        ) : null
      }
    />
  );
};
