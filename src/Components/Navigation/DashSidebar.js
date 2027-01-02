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
import { WidthGrip, usePanelWidth } from "../Home/panelWidth";
import { NOT_IN_A_FOLDER, dashboardGroups } from "../../utils/dashboardFolders";

import {
  FolderMenu,
  DragRow,
  EMPTY_UNCATEGORIZED,
  IN_FOLDER,
  NAV_ROW,
  NO_DASHBOARDS,
  NavFolder,
  useOpenFolders,
} from "./NavFolders";
import { SwitchingProfile, switchProfile } from "./SwitchingProfile";

export { dashboardGroups };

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

const SETTINGS_LOOK = "Something in Settings needs a look";

// Arrow keys move between the nav's rows (the search box, then each
// folder and dashboard).
function moveFocus(root, from, step) {
  if (!root) return;
  const rows = [...root.querySelectorAll(`input[type="search"], .${NAV_ROW}`)];
  const i = rows.indexOf(from);
  const next = rows[i + step];
  if (next) next.focus();
}

/**
 * DashSidebar — the app's left nav (DASH-292, the Main mockup): Dash, a
 * search box, every dashboard with what needs you on each, and at the bottom
 * the account menu, which has Settings (John, 2027-01-01). With folders, each shows its icon and opens and closes, then
 * Uncategorized; a dashboard is dragged onto one to move it; without, it's a plain list. The + by the logo makes a
 * dashboard (John, 2026-12-25: no Dashboards heading, no + New dashboard).
 * Collapsed: +, Search, then an icon per folder, whose menu lists only its
 * dashboards.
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
 * @param {boolean} settingsAttention  a dot on the account button and on its
 *   Settings (Issues, setup)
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
  // Dash, at the top: the home screen (first-screen PRD).
  onHome = null,
  // (dashboardId, folderKey): dropped on a folder or on Uncategorized.
  onMoveDashboard,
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
  const groups = dashboardGroups(workspaces, menuItems, collapsed ? "" : query);
  // Collapsed, only folders with something in them.
  const filled = groups.filter((g) => g.dashboards.length);
  const matches = groups.flatMap((g) => g.dashboards);
  const searching = query.trim() !== "";
  const shown = groups.find((g) =>
    g.dashboards.some((ws) => ws.id === activeWorkspaceId),
  );
  const [isOpen, setFolderOpen] = useOpenFolders(
    shown && !shown.only ? shown.key : null,
  );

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

  const badge = (...list) => {
    const n = list.reduce(
      (sum, ws) => sum + (attention[String(ws.id)] || 0),
      0,
    );
    return n > 0 ? (
      <StatusBadge dot={false} state="warning" size="xs">
        {String(n)}
      </StatusBadge>
    ) : null;
  };

  // Everything filed: Uncategorized shows while a dashboard is dragged, to
  // take it out of its folder.
  const [dragging, setDragging] = useState(false);
  const shownGroups =
    dragging && !searching && !groups.some((g) => g.key === NOT_IN_A_FOLDER)
      ? [...groups, EMPTY_UNCATEGORIZED]
      : groups;
  const drop = (key) => (id) => {
    setDragging(false);
    if (!onMoveDashboard) return;
    setFolderOpen(key, true);
    onMoveDashboard(id, key);
  };

  const dashboardRow = (inFolder) => (ws) => (
    <Sidebar.Item
      key={ws.id}
      className={NAV_ROW}
      icon={inFolder ? IN_FOLDER : null}
      active={ws.id === activeWorkspaceId}
      badge={badge(ws)}
      onClick={() => {
        open(ws);
        setQuery("");
      }}
    >
      {/* A long name wraps, as on the board (DASH-308). */}
      <span style={{ whiteSpace: "normal" }}>{ws.name || "Untitled"}</span>
    </Sidebar.Item>
  );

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
              (John, 2026-12-14; DASH-308 had them here). */}
            <div
              className={`relative flex items-center justify-between gap-2 px-2 ${collapsed ? "" : "pb-3"}`}
            >
              <CollapsibleContent>
                {/* The board's brand: "Dash" across the nav's width. */}
                <div className="flex-1 min-w-0">
                  <button
                    type="button"
                    className="w-full text-left rounded focus-visible:outline-none focus-visible:ring-2"
                    aria-label="Dash: all your dashboards"
                    onClick={() => onHome && onHome()}
                  >
                    <SubHeading3
                      padding={false}
                      title="Dash"
                      className="font-bold w-full"
                    />
                  </button>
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

          {/* min-h-0: a long list scrolls instead of pushing the footer off. */}
          <Sidebar.Content className="min-h-0 px-3 pt-0">
            {/* Narrow, "Dash" isn't there to go home with (John, 2027-01-01). */}
            {collapsed && onHome ? (
              <Sidebar.Item
                className={NAV_ROW}
                icon={<FontAwesomeIcon icon="house" className="h-3.5 w-3.5" />}
                onClick={onHome}
              >
                Home
              </Sidebar.Item>
            ) : null}
            {collapsed && onCreate ? (
              <Sidebar.Item
                className={NAV_ROW}
                icon={<FontAwesomeIcon icon="plus" className="h-3.5 w-3.5" />}
                onClick={onCreate}
              >
                Make something
              </Sidebar.Item>
            ) : null}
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
            {collapsed
              ? (filled.length ? filled : [NO_DASHBOARDS]).map((g) => (
                  <FolderMenu
                    key={g.key}
                    group={g}
                    activeWorkspaceId={activeWorkspaceId}
                    attention={attention}
                    onOpen={open}
                    onOpenAll={() =>
                      onOpenSettings && onOpenSettings("dashboards")
                    }
                  />
                ))
              : shownGroups.map((g) =>
                  g.only ? (
                    <Sidebar.Group key={g.key}>
                      {g.dashboards.map(dashboardRow(false))}
                    </Sidebar.Group>
                  ) : (
                    <NavFolder
                      key={g.key}
                      group={g}
                      // Searching shows every match.
                      open={searching || isOpen(g.key)}
                      onToggle={() => setFolderOpen(g.key, !isOpen(g.key))}
                      onDropDashboard={drop(g.key)}
                      badge={badge(...g.dashboards)}
                    >
                      {g.dashboards.map((ws) => (
                        <DragRow key={ws.id} ws={ws} onDrag={setDragging}>
                          {dashboardRow(true)(ws)}
                        </DragRow>
                      ))}
                    </NavFolder>
                  ),
                )}
            {!workspaces.length && !collapsed && !searching ? (
              <p className="px-3 py-2.5 text-sm dr-role-muted">
                Your dashboards will be here.
              </p>
            ) : null}
            {searching && !matches.length && !collapsed ? (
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
            ) : null}
          </Sidebar.Content>

          <Sidebar.Footer border={false}>
            {/* The account menu, then Collapse sidebar at the right.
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
                settingsAttention={settingsAttention}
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
 * The account menu, at the foot of the nav beside the collapse button:
 * Settings, profiles, light / dark, Do Not Disturb, Check for updates, sign in / out.
 */

const FooterPopover = ({
  themeVariant,
  changeThemeVariant,
  authStatus,
  authProfile,
  onOpenSettings,
  onSignIn,
  onSignOut,
  iconOnly = false,
  settingsAttention = false,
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
                aria-label={`Account: ${displayName}${settingsAttention ? `. ${SETTINGS_LOOK}` : ""}`}
              >
                <span className="relative flex flex-shrink-0">
                  <ChatAvatar size="md" color="slate">
                    {authStatus === "authenticated" ? (
                      initialsOf(accountName)
                    ) : (
                      <FontAwesomeIcon icon="user" className="h-3 w-3" />
                    )}
                  </ChatAvatar>
                  {settingsAttention ? (
                    <span
                      role="img"
                      aria-label={SETTINGS_LOOK}
                      data-testid="nav-attention"
                      className="dr-sidebar-attention absolute rounded-full"
                      style={{
                        width: 7,
                        height: 7,
                        top: -1,
                        right: -2,
                        background: "var(--amber, #ffab40)",
                      }}
                    />
                  ) : null}
                </span>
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
                      <PopoverItem
                        icon="cog"
                        label="Settings"
                        active={settingsAttention}
                        onClick={() => {
                          onOpenSettings("general");
                          close();
                        }}
                      />
                      {divider}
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
  const [switching, setSwitching] = useState(null);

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
    setSwitching({ name: profile.name });
    const res = await switchProfile(appId, profile.id);
    // It worked: the window reloads, and this goes with it.
    if (!res.success)
      setSwitching({ name: profile.name, error: res.error || "Try again." });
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
  const confirm = switching ? (
    <SwitchingProfile {...switching} onClose={() => setSwitching(null)} />
  ) : pending ? (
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
