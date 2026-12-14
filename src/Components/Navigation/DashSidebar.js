import React, { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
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
  useDashTokens,
  useSidebar,
  useStatusTokens,
} from "@trops/dash-react";
import { Popover, Transition } from "@headlessui/react";
import { AppContext } from "../../Context/App/AppContext";
import {
  NOT_IN_A_FOLDER,
  dashboardsIn,
  newestFirst,
  sortedFolders,
} from "../../utils/dashboardFolders";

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

/** A dashboard's bullet: the accent when it's shown, quiet otherwise. */
const Dot = ({ active }) => {
  const t = useDashTokens();
  return (
    <FontAwesomeIcon
      icon="circle"
      className={`h-2 w-2 ${active ? t.accent : t.muted}`}
    />
  );
};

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
  onOpenSettings,
  onOpenCommandPalette,
  onSignIn,
  onSignOut,
}) => {
  const { themeVariant, changeThemeVariant } = useContext(ThemeContext);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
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
        <Sidebar.Header>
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
            </CollapsibleContent>
            <div
              className="flex flex-row items-center gap-1"
              // Over the brand's row, so "Dash" spans it (the board's).
              style={
                collapsed
                  ? undefined
                  : { position: "absolute", right: 0, top: 0 }
              }
            >
              {/* The account menu (kept, DASH-308): beside the collapse
                  button, so Settings has the board's full row. */}
              {collapsed ? null : (
                <FooterPopover
                  themeVariant={themeVariant}
                  changeThemeVariant={changeThemeVariant}
                  authStatus={authStatus}
                  authProfile={authProfile}
                  onOpenSettings={onOpenSettings}
                  onSignIn={onSignIn}
                  onSignOut={onSignOut}
                />
              )}
              <Sidebar.Trigger />
            </div>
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
          {groups.map((g) => (
            <Sidebar.Group key={g.key} label={g.label}>
              {g.dashboards.map((ws) => (
                <Sidebar.Item
                  key={ws.id}
                  className={NAV_ROW}
                  icon={<Dot active={ws.id === activeWorkspaceId} />}
                  active={ws.id === activeWorkspaceId}
                  badge={badge(ws)}
                  attention={collapsed && (attention[String(ws.id)] || 0) > 0}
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
                icon={<FontAwesomeIcon icon="cog" className="h-3.5 w-3.5" />}
                attention={!!settingsAttention}
                attentionLabel="Something in Settings needs a look"
                onClick={() => onOpenSettings && onOpenSettings("general")}
              >
                Settings
              </Sidebar.Item>
            </div>
          </div>
        </Sidebar.Footer>
      </div>
    </Sidebar>
  );
};

/**
 * The account menu, top right of the nav beside its collapse button:
 * profiles, light / dark, Do Not Disturb, Check for updates, sign in / out.
 */
const FooterPopover = ({
  themeVariant,
  changeThemeVariant,
  authStatus,
  authProfile,
  onOpenSettings,
  onSignIn,
  onSignOut,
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
                className="flex items-center justify-center h-8 w-8 rounded-md text-sm opacity-70 hover:opacity-100 transition-opacity duration-150 cursor-pointer focus:outline-none focus-visible:ring-2"
                title={displayName}
                aria-label={`Account: ${displayName}`}
              >
                <FontAwesomeIcon
                  icon={authStatus === "authenticated" ? "circle-user" : "user"}
                  className="h-3.5 w-3.5 flex-shrink-0"
                />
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
                    // Under the button at the top of the nav; over it when
                    // it sits low.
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
