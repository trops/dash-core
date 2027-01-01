import React, { useState, useMemo } from "react";
import { useSettingsClosedSignal } from "../Dashboard/useSettingsClosedSignal";
import {
  ConfirmationModal,
  SearchInput,
  SettingsModal,
  Sidebar,
  StatusBadge,
} from "@trops/dash-react";
import { AccountAppSection } from "./sections/AccountAppSection";
import { McpServerSection } from "./sections/McpServerSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { AiAssistantSection } from "./sections/AiAssistantSection";
import { PrivacySecuritySection } from "./sections/PrivacySecuritySection";
import { ProfilesSection } from "./sections/ProfilesSection";
import { SettingsLeaveGuard } from "./settingsLeaveGuard";
import { SettingsFooterSlot } from "./SettingsSaveBar";
import { GROUPS, keyOf, searchSettings } from "./settingsMenu";
import { XL_HEIGHT, XL_WIDTH } from "../../utils/windowSize";

const ALL = GROUPS.flatMap((g) => g.items);
// The page a menu item draws (a sub item draws its parent's page) and the
// view it opens there (null: the page itself).
const pageOf = (it) => (it && it.of) || (it && it.key);
const viewOf = (it) => (it && it.view) || null;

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
 * Library board draws it (DASH-317): a top bar with "Settings" and a close
 * X, the grouped menu with Search at its top (DASH-343), and the page
 * picked beside it.
 * A page's Save / Discard (and its note) show in a footer only while it
 * has them.
 *
 * @param {string} initialSection  a section or Manage page key
 * @param {number} openSeq  a new value moves an open Settings to
 *   `initialSection` (a page's link to another page)
 * @param {(key, { viewLink, onPageView }) => node} renderPage  draws a
 *   Manage page (AppPage); `viewLink` { view, nonce } opens one of its
 *   views (Bots & teams' Spending / Activity log), `onPageView(view)` says
 *   which it moved to
 * @param {object} pageAttention  { bots: 2, issues: 1, … } — counts in
 *   the menu
 */
export const AppSettingsModal = ({
  isOpen,
  setIsOpen,
  initialSection = "account",
  openSeq = 0,
  renderPage = null,
  // A window opened over Settings (Create from + New check, New bot…):
  // drawn inside Settings so the two aren't rival dialogs. Two sibling
  // dialogs each trap focus, and Settings took every click back from
  // Create's text boxes (John, 2026-12-20).
  overlay = null,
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
  // The view a menu item asked its page to open ({ view, nonce }): Spending
  // and Activity log open Bots & teams on that view (DASH-343).
  const [viewLink, setViewLink] = useState(() => ({
    view: viewOf(ALL.find((s) => s.key === keyOf(initialSection))),
    nonce: 0,
  }));
  const askView = (key) => {
    const it = ALL.find((s) => s.key === key);
    setViewLink((v) => ({ view: viewOf(it), nonce: v.nonce + 1 }));
  };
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
    else {
      setActiveSection(to);
      askView(to);
    }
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
      askView(keyOf(initialSection));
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
  // A page moved to another of its views itself (its own links, ← back):
  // the menu marks the item for that view, or the page's own.
  const onPageView = (view) => {
    const page = pageOf(activeDef);
    const match =
      ALL.find((s) => s.of === page && s.view === view) ||
      ALL.find((s) => s.key === page);
    if (match && match.key !== activeSection) setActiveSection(match.key);
  };

  return (
    <SettingsModal
      isOpen={isOpen}
      // Centered and large (John, 2026-12-20, testing in Dash Test: the
      // 1240 × 844 window sat at the top and cut off the lists): 32px from
      // each edge, 1600 × 1100 at most.
      width={XL_WIDTH}
      height={XL_HEIGHT}
      // Escape or a click outside closes Settings through the unsaved
      // guard — unless a page's own dialog (Grant manually, a confirm) is
      // open over it: that click or Escape is the dialog's (DASH-295).
      setIsOpen={(open) => {
        if (open) setIsOpen(true);
        else if (!dialogOverPage()) requestLeave("close");
      }}
    >
      {/* The top bar: "Settings" and a close X at the right
          (John, 2026-12-15: DASH-317's "← Back to <dashboard>" named a
          dashboard Settings wasn't opened from). */}
      <SettingsModal.Title
        title="Settings"
        closeLabel="Close Settings"
        onClose={() => requestLeave("close")}
      />

      {/* The menu: a Sidebar with the board's groups; the open item gets
          the accent tint. */}
      <Sidebar width="w-60">
        {/* Search at the top of the menu, as the board draws it (DASH-343);
            Enter opens the first match. */}
        <Sidebar.Header className="pb-0">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search settings"
            ariaLabel="Search settings"
            onKeyDown={(e) => {
              if (e.key === "Enter" && firstMatch) {
                requestLeave(firstMatch.key);
              }
            }}
          />
        </Sidebar.Header>
        <Sidebar.Content className="px-3">
          <nav
            aria-label="Settings sections"
            className="flex flex-col space-y-1"
          >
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
            {activeDef.page
              ? renderPage(pageOf(activeDef), { viewLink, onPageView })
              : null}
            {activeDef.key === "account" && (
              <AccountAppSection
                authStatus={authStatus}
                authProfile={authProfile}
                onSignIn={onSignIn}
                onSignOut={onSignOut}
                onProfileUpdated={onProfileUpdated}
              />
            )}
            {activeDef.key === "mcp-server" && (
              <McpServerSection workspaces={workspaces} />
            )}
            {activeDef.key === "notifications" && (
              <NotificationsSection workspaces={workspaces} />
            )}
            {activeDef.key === "ai-assistant" && (
              <AiAssistantSection workspaces={workspaces} />
            )}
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
      {overlay}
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
