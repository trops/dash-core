import React, { useCallback, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { AppContext } from "../../Context/App/AppContext";
import { OWN, appFor } from "../../utils/connectionFit";
import { kindNeeded } from "../../utils/providerUtils";
import { connectWith } from "../../utils/connectMcpServer";
import { ConnectApp } from "../Settings/connections/ConnectApp";
import { CSS as CONNECT_CSS } from "../Settings/connections/connectionsCss";
import { hostOf, needsSetup, packageOf } from "../Settings/connections/apps";
import { useApps } from "../Settings/connections/useApps";

/**
 * The way Dash can set a connection up, with its connector ID: the one the
 * widget names (or was built with). None when it names none, it's the user's
 * own server or a raw key, or Dash doesn't list it.
 *
 * @returns {{ app, via: "api"|"mcp", id: string }[]}
 */
export function waysToSetUp(need, apps) {
  if (!need.connector || need.connector === OWN) return [];
  const found = appFor(need.connector, apps, { packageOf, hostOf, needsSetup });
  return found ? [{ ...found, id: need.connector }] : [];
}

/**
 * Sets up a connection a widget needs, in its own connect window over where
 * the user is; what Dash can't list opens Settings › Connections. The window
 * belongs to the caller, so it stays until the user is done with it, even
 * when the new connection already changed what's under it.
 *
 * @param {(type: string, name: string) => void} [onAdded]
 * @returns {{ ways: (need) => object[], setUp: (need) => void,
 *   busy: boolean, window: React.ReactNode }}
 */
export function useConnectionSetup(onAdded = null) {
  const app = useContext(AppContext) || {};
  const apps = useApps();
  const [open, setOpen] = useState(null); // { need, app, via }
  const ways = useCallback((need) => waysToSetUp(need, apps), [apps]);

  const setUp = (need) => {
    const [way] = ways(need);
    if (!way) {
      window.dispatchEvent(
        new CustomEvent("dash:open-settings-create-provider", {
          detail: {
            type: need.service || need.type,
            providerClass: kindNeeded(need) || null,
          },
        }),
      );
      return;
    }
    setOpen({ need, app: way.app, via: way.via });
  };

  const providers = app.providers || {};
  const connectWindow = open
    ? createPortal(
        <div onClick={(e) => e.stopPropagation()}>
          <style>{CONNECT_CSS}</style>
          <ConnectApp
            app={open.app}
            startWith={open.via}
            takenNames={Object.keys(providers)}
            typeOf={(name) => (providers[name] || {}).type}
            connect={connectWith({
              dashApi: app.dashApi,
              appId: app.credentials && app.credentials.appId,
              providers,
            })}
            onClose={(connected, name) => {
              setOpen(null);
              if (!connected) return;
              if (app.refreshProviders) app.refreshProviders();
              if (name && onAdded) onAdded(open.need.type, name);
            }}
          />
        </div>,
        document.body,
      )
    : null;

  return { ways, setUp, busy: !!open, window: connectWindow };
}
