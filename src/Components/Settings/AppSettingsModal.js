import React, { useState, useContext, useMemo } from "react";
import {
  Button,
  ConfirmationModal,
  SettingsModal,
  Sidebar,
  StatusBadge,
  SubHeading,
  SubHeading2,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { APP_PAGES } from "../Navigation/appPages";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { GeneralSection } from "./sections/GeneralSection";
import { AccountSection } from "./sections/AccountSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { McpServerSection } from "./sections/McpServerSection";
import { AiAssistantSection } from "./sections/AiAssistantSection";
import { PrivacySecuritySection } from "./sections/PrivacySecuritySection";
import { ProfilesSection } from "./sections/ProfilesSection";
import { SettingsLeaveGuard } from "./settingsLeaveGuard";
import { SettingsFooterSlot } from "./SettingsSaveBar";

// The app's settings. The Manage pages (Dashboards, Bots, Providers,
// Skills, Widgets, Jobs, Issues, Themes) are here too since the left nav
// became the dashboards list (DASH-292); DashboardStage draws them
// (`renderPage`) and `openAppSettings` sends the old section keys
// (folders, …) to their page.
const SECTIONS = [
  { key: "general", label: "General", icon: "cog" },
  { key: "account", label: "Account", icon: "circle-user" },
  // Separate setups on this computer (dash-profiles PRD).
  { key: "profiles", label: "Profiles", icon: "user" },
  { key: "notifications", label: "Notifications", icon: "bell" },
  { key: "mcp-server", label: "MCP Server", icon: "server" },
  // The key stays "ai-assistant" (links open it by key); the panel it was
  // named for is gone (create-entry 5e-2c) — Create and the Widget Builder
  // use this AI.
  { key: "ai-assistant", label: "AI", icon: "wand-magic-sparkles" },
  {
    key: "privacy-security",
    label: "Privacy & Security",
    icon: "shield-halved",
  },
];

// The Settings menu: the Manage pages, then the app's settings.
const GROUPS = [
  {
    label: "Manage",
    items: APP_PAGES.map((p) => ({ key: p.key, label: p.label, page: true })),
  },
  { label: "App", items: SECTIONS },
];
const ALL = GROUPS.flatMap((g) => g.items);

/**
 * AppSettingsModal — Settings (a dash-react SettingsModal): a menu of the
 * Manage pages and the app's settings, the one picked beside it.
 *
 * @param {string} initialSection  a section or Manage page key
 * @param {number} openSeq  a new value moves an open Settings to
 *   `initialSection` (a page's link to another page)
 * @param {(key) => node} renderPage  draws a Manage page (AppPage)
 * @param {object} pageAttention  { bots: 2, issues: 1, … } — counts in
 *   the menu
 */
export const AppSettingsModal = ({
  isOpen,
  setIsOpen,
  initialSection = "general",
  openSeq = 0,
  renderPage = null,
  pageAttention = {},
  workspaces = [],
  authStatus = "loading",
  authProfile = null,
  onSignIn = null,
  onSignOut = null,
  onProfileUpdated = null,
  // Refresh the sidebar and lists after the active profile changes.
  onReloadProfileContents = null,
}) => {
  const [activeSection, setActiveSection] = useState(initialSection);
  // A page's unsaved changes (DASH-297): closing Settings or another
  // section asks first. `leaveTo`: "close" | a section key, while asking.
  const [pageDirty, setPageDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState(null);
  const guard = useMemo(() => ({ setDirty: setPageDirty }), []);
  // The footer's two slots (DASH-298): a page's note, and its Save /
  // Discard beside Done — one footer for the window, not two bars.
  const [noteSlot, setNoteSlot] = useState(null);
  const [actionsSlot, setActionsSlot] = useState(null);
  const footerSlot = useMemo(
    () => ({ note: noteSlot, actions: actionsSlot }),
    [noteSlot, actionsSlot],
  );
  const leave = (to) => {
    setLeaveTo(null);
    setPageDirty(false);
    if (to === "close") setIsOpen(false);
    else setActiveSection(to);
  };
  const requestLeave = (to) => {
    if (to !== "close" && to === activeSection) return;
    if (pageDirty) setLeaveTo(to);
    else leave(to);
  };
  const { currentTheme } = useContext(ThemeContext);
  const { hairline } = useConfigTokens();

  // Sync initialSection when modal opens with a different section, or is
  // asked again (openSeq) while open.
  React.useEffect(() => {
    if (isOpen) {
      setActiveSection(initialSection);
    }
  }, [isOpen, initialSection, openSeq]);

  const activeDef =
    ALL.find((s) => s.key === activeSection && (!s.page || renderPage)) ||
    SECTIONS[0];
  const panelStyles = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });

  return (
    <SettingsModal
      isOpen={isOpen}
      setIsOpen={(open) => (open ? setIsOpen(true) : requestLeave("close"))}
      // A page's own dialogs (confirm, pickers) open over it: a click in
      // one mustn't close Settings.
      closeOnOutsideClick={!activeDef.page}
    >
      <SettingsModal.Title>
        <SubHeading title="Settings" padding={false} />
      </SettingsModal.Title>

      {/* The menu: a Sidebar with a group per kind (the Bot settings
          story's frame); the open item gets the accent tint. */}
      <Sidebar width="w-56">
        <Sidebar.Content className="px-3">
          <nav aria-label="Settings sections" className="flex flex-col">
            {GROUPS.map((g) => {
              const items = g.items.filter((it) => !it.page || renderPage);
              if (!items.length) return null;
              return (
                <Sidebar.Group key={g.label} label={g.label}>
                  {items.map((it) => {
                    const n = it.page ? pageAttention[it.key] || 0 : 0;
                    return (
                      <Sidebar.Item
                        key={it.key}
                        active={activeDef.key === it.key}
                        onClick={() => requestLeave(it.key)}
                        badge={
                          n > 0 ? (
                            <StatusBadge
                              dot={false}
                              size="xs"
                              state={
                                it.key === "issues"
                                  ? "error"
                                  : it.key === "jobs"
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {String(n)}
                            </StatusBadge>
                          ) : null
                        }
                      >
                        {it.label}
                      </Sidebar.Item>
                    );
                  })}
                </Sidebar.Group>
              );
            })}
          </nav>
        </Sidebar.Content>
      </Sidebar>

      {/* A Manage page has its own heading (and its New button). */}
      {activeDef.page ? null : (
        <SettingsModal.Header border={true} padding="px-4 py-3">
          <SubHeading2 title={activeDef.label} padding={false} />
        </SettingsModal.Header>
      )}

      <SettingsModal.Body
        scrollable={false}
        padding="p-0"
        className="flex flex-col min-h-0"
      >
        {activeDef.page ? (
          <SettingsLeaveGuard.Provider value={guard}>
            <SettingsFooterSlot.Provider value={footerSlot}>
              {renderPage(activeDef.key)}
            </SettingsFooterSlot.Provider>
          </SettingsLeaveGuard.Provider>
        ) : null}
        {activeDef.key === "account" && (
          <div
            className={`flex-1 overflow-y-auto p-6 ${
              panelStyles.textColor || "text-gray-200"
            }`}
          >
            <AccountSection
              authStatus={authStatus}
              authProfile={authProfile}
              onSignIn={onSignIn}
              onSignOut={onSignOut}
              onProfileUpdated={onProfileUpdated}
            />
          </div>
        )}
        {activeDef.key === "general" && (
          <div
            className={`flex-1 overflow-y-auto p-6 ${
              panelStyles.textColor || "text-gray-200"
            }`}
          >
            <GeneralSection onOpenSection={requestLeave} />
          </div>
        )}
        {activeDef.key === "notifications" && (
          <NotificationsSection workspaces={workspaces} />
        )}
        {activeDef.key === "mcp-server" && (
          <div
            className={`flex-1 overflow-y-auto p-6 ${
              panelStyles.textColor || "text-gray-200"
            }`}
          >
            <McpServerSection workspaces={workspaces} />
          </div>
        )}
        {activeDef.key === "ai-assistant" && (
          <div
            className={`flex-1 overflow-y-auto p-6 ${
              panelStyles.textColor || "text-gray-200"
            }`}
          >
            <AiAssistantSection />
          </div>
        )}
        {activeDef.key === "profiles" && (
          <div
            className={`flex-1 flex flex-col min-h-0 ${
              panelStyles.textColor || "text-gray-200"
            }`}
          >
            <ProfilesSection onReloadContents={onReloadProfileContents} />
          </div>
        )}
        {activeDef.key === "privacy-security" && (
          <div
            className={`flex-1 flex flex-col min-h-0 ${
              panelStyles.textColor || "text-gray-200"
            }`}
          >
            <PrivacySecuritySection workspaces={workspaces} />
          </div>
        )}
      </SettingsModal.Body>

      <SettingsModal.Footer
        // A page's note (empty: the slot hides) and its Save / Discard, then
        // a thin line and Done (DASH-298).
        note={
          activeDef.page ? (
            <span ref={setNoteSlot} data-testid="settings-footer-note" />
          ) : null
        }
      >
        {activeDef.page ? (
          <span
            ref={setActionsSlot}
            data-testid="settings-footer-actions"
            className={`flex flex-row items-center gap-2 pr-3 border-r empty:hidden ${hairline}`}
          />
        ) : null}
        <Button title="Done" onClick={() => requestLeave("close")} />
      </SettingsModal.Footer>
      {/* Mounted only while asking, so it opens above Settings. */}
      {leaveTo ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setLeaveTo(null)}
          title="Discard unsaved changes?"
          message="Your changes on this page haven't been saved."
          confirmLabel="Discard"
          variant="danger"
          onConfirm={() => leave(leaveTo)}
          onCancel={() => setLeaveTo(null)}
        />
      ) : null}
    </SettingsModal>
  );
};
