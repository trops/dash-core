import React, { useContext, useState } from "react";
import {
  ButtonIcon3,
  ConfirmationModal,
  Modal,
  PanelHeader,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { TeamSetupChecklist } from "./TeamSetupChecklist";

/**
 * TeamSetupModal — a team's setup checklist over its dashboard (DASH-290):
 * the team strip's Setup, Run now's "Finish setup ›" and Test's "Open
 * setup ›" open it in place instead of sending you to Manage › Bots. The
 * same TeamSetupChecklist as the team's page there. Closing with unsaved
 * settings asks first; opening a bot's settings closes it and opens that
 * bot's window.
 *
 * @param {boolean} open
 * @param {{ id, name }} workspace
 * @param {object[]} bots   the team's bots (as useTeamBots has them)
 * @param {() => void} onClose
 */
export const TeamSetupModal = ({ open, workspace, bots = [], onClose }) => {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const { hairline } = useConfigTokens();
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  const [dirty, setDirty] = useState(false);
  const [asksClose, setAsksClose] = useState(false);
  if (!open || !workspace) return null;
  const close = () => {
    setDirty(false);
    setAsksClose(false);
    onClose();
  };
  const tryClose = () => (dirty ? setAsksClose(true) : close());
  return (
    <Modal
      isOpen
      setIsOpen={(o) => {
        if (!o) tryClose();
      }}
      width="w-11/12 max-w-4xl"
      height="h-5/6"
    >
      <div
        className={`flex flex-col h-full w-full rounded-xl overflow-clip border ${hairline} ${panel.backgroundColor || ""} ${panel.textColor || ""}`}
        data-testid="team-setup-modal"
      >
        <PanelHeader
          title={`Set up ${workspace.name || "this team"}`}
          actions={
            <ButtonIcon3
              icon="xmark"
              ariaLabel="Close team setup"
              tooltip="Close"
              onClick={tryClose}
            />
          }
        />
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <TeamSetupChecklist
            key={String(workspace.id)}
            workspaceId={workspace.id}
            bots={bots}
            onDirtyChange={setDirty}
            onOpenBotSettings={(botId) => {
              close();
              window.dispatchEvent(
                new CustomEvent("dash:open-bot", {
                  detail: { botId, tab: "settings" },
                }),
              );
            }}
          />
        </div>
      </div>
      <ConfirmationModal
        isOpen={asksClose}
        setIsOpen={setAsksClose}
        title="Discard unsaved changes?"
        message="The settings you filled in here haven't been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        variant="danger"
        onConfirm={close}
        onCancel={() => setAsksClose(false)}
      />
    </Modal>
  );
};

export default TeamSetupModal;
