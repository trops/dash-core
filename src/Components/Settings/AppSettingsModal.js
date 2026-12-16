import React, { useState, useMemo } from "react";
import { useSettingsClosedSignal } from "../Dashboard/useSettingsClosedSignal";
import {
  ButtonIcon,
  ConfirmationModal,
  SearchInput,
  SettingsModal,
  Sidebar,
  StatusBadge,
} from "@trops/dash-react";
import { AccountAppSection } from "./sections/AccountAppSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { AiAssistantSection } from "./sections/AiAssistantSection";
import { PrivacySecuritySection } from "./sections/PrivacySecuritySection";
import { ProfilesSection } from "./sections/ProfilesSection";
import { SettingsLeaveGuard } from "./settingsLeaveGuard";
import { SettingsFooterSlot } from "./SettingsSaveBar";
import { GROUPS, keyOf, searchSettings } from "./settingsMenu";

const ALL = GROUPS.flatMap((g) => g.items);

/**
 * Whether a dialog is open over the Settings window: one that isn't the
 * window itself (the one holding the Settings menu).
 */
export function dialogOverPage(
  doc = typeof document !== "undefined" ? document : null,
) {
  if (!doc) return false;
  return Array.from(
    doc.querySelectorAll('[role="dialog"], [role="alertdialog"]'),
  ).some((d) => !d.querySelector('nav[aria-label="Settings sections"]'));
}

/**
 * AppSettingsModal — Settings (a dash-react SettingsModal), as the approved
 * Library board draws it (DASH-317): a top bar with "Settings", Search and
 * a close X, the grouped menu, and the page picked beside it.
 * A page's Save / Discard (and its note) show in a footer only while it
 * has them.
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
  initialSection = "account",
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
  // Its closing tells a screen that sent you here to check again (DASH-337).
  useSettingsClosedSignal(isOpen);
  const [activeSection, setActiveSection] = useState(keyOf(initialSection));
  const [query, setQuery] = useState("");
  // A page's unsaved changes (DASH-297): closing Settings or another
  // section asks first. `leaveTo`: "close" | a section key, while asking.
  const [pageDirty, setPageDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState(null);
  const guard = useMemo(() => ({ setDirty: setPageDirty }), []);
  // The footer's two slots (DASH-298): a page's note, and its Save /
  // Discard. The footer shows only while a page has put something in them
  // (the board has no footer).
  const [noteSlot, setNoteSlot] = useState(null);
  const [actionsSlot, setActionsSlot] = useState(null);
  const footerSlot = useMemo(
    () => ({ note: noteSlot, actions: actionsSlot }),
    [noteSlot, actionsSlot],
  );
  const footerUsed = useSlotsUsed(noteSlot, actionsSlot);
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

  // Sync initialSection when modal opens with a different section, or is
  // asked again (openSeq) while open.
  React.useEffect(() => {
    if (isOpen) {
      setActiveSection(keyOf(initialSection));
      setQuery("");
    }
  }, [isOpen, initialSection, openSeq]);

  const usable = (it) => !it.page || renderPage;
  const groups = searchSettings(
    GROUPS.map((g) => ({ ...g, items: g.items.filter(usable) })).filter(
      (g) => g.items.length,
    ),
    query,
  );
  const activeDef =
    ALL.find((s) => s.key === activeSection && usable(s)) ||
    ALL.find((s) => s.key === "account");
  // Enter in Search opens the first match.
  const firstMatch = groups.length ? groups[0].items[0] : null;

  return (
    <SettingsModal
      isOpen={isOpen}
      // The board's window: up to 1184px wide and the screen's height, less
      // the padding around it (32px above and below); the window fills
      // what's inside the padding.
      width="w-full max-w-7xl px-12"
      height="h-full py-8"
      // Escape or a click outside closes Settings through the unsaved
      // guard — unless a page's own dialog (Grant manually, a confirm) is
      // open over it: that click or Escape is the dialog's (DASH-295).
      setIsOpen={(open) => {
        if (open) setIsOpen(true);
        else if (!dialogOverPage()) requestLeave("close");
      }}
    >
      {/* The top bar: "Settings", Search, and a close X at the right
          (John, 2026-12-15: DASH-317's "← Back to <dashboard>" named a
          dashboard Settings wasn't opened from). */}
      <SettingsModal.Title padding="px-5 py-3.5">
        <div className="flex flex-row flex-wrap items-center justify-between gap-3 w-full min-w-0">
          <h2 className="font-semibold" style={{ fontSize: 17 }}>
            Settings
          </h2>
          <div className="flex flex-row items-center gap-2">
            <div style={{ width: 280 }}>
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search"
                ariaLabel="Search settings"
                // The board's 34px field.
                style={{ height: 34, paddingTop: 0, paddingBottom: 0 }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && firstMatch) {
                    requestLeave(firstMatch.key);
                  }
                }}
              />
            </div>
            <ButtonIcon
              icon="xmark"
              ariaLabel="Close Settings"
              size="sm"
              onClick={() => requestLeave("close")}
            />
          </div>
        </div>
      </SettingsModal.Title>

      {/* The menu: a Sidebar with the board's groups; the open item gets
          the accent tint. */}
      <Sidebar width="w-56">
        <Sidebar.Content className="px-3">
          <nav aria-label="Settings sections" className="flex flex-col">
            {groups.map((g) => (
              <Sidebar.Group key={g.label} label={g.label}>
                {g.items.map((it) => {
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
            ))}
            {!groups.length ? (
              <span className="px-2.5 pt-3 text-sm opacity-60">
                Nothing matches.
              </span>
            ) : null}
          </nav>
        </Sidebar.Content>
      </Sidebar>

      <SettingsModal.Body
        scrollable={false}
        padding="p-0"
        className="flex flex-col min-h-0"
      >
        {/* Every page has its own heading; a page with edits puts its
            Save / Discard in the footer and asks before it's left
            (DASH-297, DASH-305). */}
        <SettingsLeaveGuard.Provider value={guard}>
          <SettingsFooterSlot.Provider value={footerSlot}>
            {activeDef.page ? renderPage(activeDef.key) : null}
            {activeDef.key === "account" && (
              <AccountAppSection
                workspaces={workspaces}
                authStatus={authStatus}
                authProfile={authProfile}
                onSignIn={onSignIn}
                onSignOut={onSignOut}
                onProfileUpdated={onProfileUpdated}
              />
            )}
            {activeDef.key === "notifications" && (
              <NotificationsSection workspaces={workspaces} />
            )}
            {activeDef.key === "ai-assistant" && <AiAssistantSection />}
            {activeDef.key === "profiles" && (
              <ProfilesSection onReloadContents={onReloadProfileContents} />
            )}
            {activeDef.key === "privacy-security" && (
              <PrivacySecuritySection workspaces={workspaces} />
            )}
          </SettingsFooterSlot.Provider>
        </SettingsLeaveGuard.Provider>
      </SettingsModal.Body>

      <SettingsModal.Footer
        // A page's note (empty: the slot hides) and its Save / Discard.
        // Hidden while neither has anything (DASH-317).
        className={footerUsed ? "" : "hidden"}
        note={<span ref={setNoteSlot} data-testid="settings-footer-note" />}
      >
        <span
          ref={setActionsSlot}
          data-testid="settings-footer-actions"
          className="flex flex-row items-center gap-2 empty:hidden"
        />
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

/** Whether either footer slot has anything in it (watched as it changes). */
function useSlotsUsed(a, b) {
  const [used, setUsed] = useState(false);
  React.useEffect(() => {
    const nodes = [a, b].filter(Boolean);
    if (!nodes.length) return undefined;
    const check = () => setUsed(nodes.some((n) => n.childNodes.length > 0));
    check();
    if (typeof MutationObserver === "undefined") return undefined;
    const obs = new MutationObserver(check);
    nodes.forEach((n) => obs.observe(n, { childList: true }));
    return () => obs.disconnect();
  }, [a, b]);
  return used;
}
