import React, { useContext } from "react";
import {
  Button2,
  Modal,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { ProvidersSection } from "../Settings/sections/ProvidersSection";

/**
 * Settings › Connections in a window over where you are (bot-teams TEAM-018
 * AC31): connect an app, then Done goes back to what you were doing.
 */
export function ConnectionsWindow({ onClose }) {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const app = useContext(AppContext) || {};
  const { hairline } = useConfigTokens();
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  const done = () => {
    // Lists of connections read them again.
    window.dispatchEvent(new CustomEvent("dash:provider-installed"));
    onClose();
  };
  return (
    <Modal isOpen setIsOpen={(o) => !o && done()} size="xl">
      <div
        className={`flex flex-col h-full w-full rounded-lg border overflow-clip ${hairline} ${panel.backgroundColor || ""} ${panel.textColor || ""}`}
        data-testid="connections-window"
      >
        <div
          className={`flex items-center justify-between px-6 py-3 border-b ${hairline}`}
        >
          <span className="text-lg font-semibold">Connect an app</span>
          <Button2 title="Done" size="sm" onClick={done} />
        </div>
        <div className="flex-1 min-h-0 flex flex-col">
          <ProvidersSection
            dashApi={app.dashApi || null}
            credentials={app.credentials || null}
          />
        </div>
      </div>
    </Modal>
  );
}

export default ConnectionsWindow;
