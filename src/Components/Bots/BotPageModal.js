import React, { useContext, useEffect, useState } from "react";
import {
  ConfirmationModal,
  Modal,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { BotPage } from "./BotPage";
import { DashTeamPage } from "./DashTeamPage";
import { useHostedCreate } from "../Create/createHost";
import { XL_HEIGHT, XL_WIDTH } from "../../utils/windowSize";

const EMPTY = [];

/** "Open this dashboard's team" for the app (DashboardStage answers it). */
export function openTeamOf(ws) {
  if (!ws || ws.id === undefined || ws.id === null) return;
  window.dispatchEvent(
    new CustomEvent("dash:open-bots-view", {
      detail: { workspaceId: ws.id, botId: null },
    }),
  );
}
const BOT_WINDOW_WIDTH = XL_WIDTH;
const BOT_WINDOW_HEIGHT = XL_HEIGHT;

/**
 * BotPageModal — the bot page (BotPage) in a large modal, opened from the
 * Bots panel or a notification (app-navigation NAV-016 AC5): the same tabs
 * and actions as Manage › Bots, without leaving where you are.
 *
 * Unsaved Settings edits are never thrown away silently: while there are
 * some, clicking outside or pressing Escape does nothing (the page's own ×
 * asks first), and a request for another bot or tab asks first too.
 *
 * The Dash team's page (DashTeamPage, Phase 4a) shows here too:
 * `{ dashTeam: true, tab }` — its Activity and Settings; the team is talked
 * to in the Dash Lead's conversations (lead-workspace release 6b).
 *
 * @param {{ botId?: string, dashTeam?: boolean, tab?: string }|null} request
 *   the bot (or the Dash team) to show
 * @param {() => void} onClose
 * @param {object[]} [workspaces]
 * @param {(workspace, botId) => void} [onOpenInBotsView]
 * @param {(section: string) => void} [onOpenSettings]  the app's settings
 */
export const BotPageModal = ({
  request = null,
  onClose,
  workspaces = EMPTY,
  onOpenInBotsView = null,
  onOpenSettings = null,
  // More for the bot's window from a host (Manage › Bots, the Bots view):
  // onChanged, onDeleted, onTabChange, onOpenBot, actions, below,
  // onDirtyChange (DASH-287).
  pageProps = {},
}) => {
  const { currentTheme } = useContext(ThemeContext) || {};
  const panelStyles = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  // What's on screen, and a newer request waiting on "Discard unsaved changes?".
  const [shown, setShown] = useState(request);
  const [pending, setPending] = useState(null);
  // Escape or a click outside with unsaved edits: asked, like ✕ (DASH-287).
  const [asksClose, setAsksClose] = useState(false);
  const [dirty, setDirty] = useState(false);
  const isShown = !!shown && !!(shown.botId || shown.dashTeam);
  // Create, opened from here (Skills' + New skill).
  const createHere = useHostedCreate(isShown);

  useEffect(() => {
    if (request === shown) return;
    if (request && dirty) {
      setPending(request);
      return;
    }
    setDirty(false);
    setShown(request);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  if (!isShown) return null;

  const clean = () => {
    setDirty(false);
    if (pageProps.onDirtyChange) pageProps.onDirtyChange(false);
  };
  const close = () => {
    clean();
    setAsksClose(false);
    setPending(null);
    setShown(null);
    onClose();
  };
  const showPending = () => {
    clean();
    setShown(pending);
    setPending(null);
  };

  return (
    <Modal
      isOpen
      setIsOpen={(open) => {
        if (open) return;
        if (dirty) setAsksClose(true);
        else close();
      }}
      // The Bot settings window (DASH-287): 1160 × 844 at most, as the
      // mockup draws it; a Dash team page keeps the old size.
      width={BOT_WINDOW_WIDTH}
      height={BOT_WINDOW_HEIGHT}
    >
      <div
        className={
          shown.dashTeam
            ? `flex flex-col h-full w-full rounded-lg overflow-clip border ${
                panelStyles.backgroundColor || ""
              } ${panelStyles.borderColor || ""} ${panelStyles.textColor || ""}`
            : "flex flex-col h-full w-full"
        }
        data-testid="bot-page-modal"
      >
        {shown.dashTeam ? (
          <DashTeamPage
            key={`dash-team-${shown.tab || "settings"}`}
            initialTab={shown.tab || "settings"}
            workspaces={workspaces}
            onClose={close}
            onDirtyChange={setDirty}
          />
        ) : (
          <BotPage
            {...pageProps}
            key={`${shown.botId}-${shown.tab || "activity"}-${shown.seq || 0}`}
            botId={shown.botId}
            initialTab={shown.tab || "activity"}
            focus={shown.focus || null}
            workspaces={workspaces}
            // Used in › Open (DASH-338): always offered. With no host
            // handler, the app opens that dashboard's team.
            onOpenInBotsView={(ws, botId) => {
              close();
              if (onOpenInBotsView) onOpenInBotsView(ws, botId);
              else openTeamOf(ws);
            }}
            onOpenSettings={
              onOpenSettings
                ? (section) => {
                    close();
                    onOpenSettings(section);
                  }
                : null
            }
            onClose={close}
            onDeleted={(id) => {
              close();
              if (pageProps.onDeleted) pageProps.onDeleted(id);
            }}
            onDirtyChange={(d) => {
              setDirty(d);
              if (pageProps.onDirtyChange) pageProps.onDirtyChange(d);
            }}
          />
        )}
        {createHere}
        {/* Mounted only while asking: a dialog's layer is placed when it
            mounts, and one mounted with this modal would sit beneath it. */}
        {pending ? (
          <ConfirmationModal
            isOpen
            setIsOpen={() => setPending(null)}
            title="Discard unsaved changes?"
            message="Your changes to this bot haven't been saved."
            confirmLabel="Discard"
            variant="danger"
            onConfirm={showPending}
            onCancel={() => {
              setPending(null);
              // Still unsaved: a host that was told otherwise hears again.
              if (pageProps.onDirtyChange) pageProps.onDirtyChange(true);
            }}
          />
        ) : null}
        {asksClose ? (
          <ConfirmationModal
            isOpen
            setIsOpen={() => setAsksClose(false)}
            title="Discard unsaved changes?"
            message="Your changes to this bot haven't been saved."
            confirmLabel="Discard"
            variant="danger"
            onConfirm={close}
            onCancel={() => setAsksClose(false)}
          />
        ) : null}
      </div>
    </Modal>
  );
};

export default BotPageModal;
