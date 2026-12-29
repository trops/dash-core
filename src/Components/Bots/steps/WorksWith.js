import React, { useContext, useEffect, useState } from "react";
import { AppContext } from "../../../Context/App/AppContext";
import { connectWith } from "../../../utils/connectMcpServer";
import { ConnectApp } from "../../Settings/connections/ConnectApp";
import { CSS as CONNECT_CSS } from "../../Settings/connections/connectionsCss";
import { needsSetup, notConnected } from "../../Settings/connections/apps";
import { useApps } from "../../Settings/connections/useApps";
import { Pick } from "./StepEditor";

const COMPUTER = "computer:";
const APP = "app:";

/** The user's connections a fixed step can call (not Claude's connectors). */
export function useConnections() {
  const [names, setNames] = useState([]);
  const load = async () => {
    const bots = window.mainApi && window.mainApi.bots;
    if (!bots || !bots.listToolSources) return;
    try {
      const all = (await bots.listToolSources()) || [];
      setNames(all.filter((s) => !s.connector).map((s) => s.name));
    } catch (_e) {
      // None to pick; Connect is still there.
    }
  };
  useEffect(() => {
    load();
  }, []);
  return { names, load };
}

/**
 * WorksWith — the connection a No AI bot's jobs use (bot-teams TEAM-018
 * AC38): one of yours, this computer only, or an app that isn't in Dash yet,
 * which opens the Connect window and is picked once it's connected.
 *
 * @param {string} value  a connection's name, or "" for this computer only
 */
export const WorksWith = ({ value, botName, onChange }) => {
  const app = useContext(AppContext) || {};
  const providers = app.providers || {};
  const { names, load } = useConnections();
  const apps = useApps();
  const [connecting, setConnecting] = useState(null);
  const mine = value && !names.includes(value) ? [value, ...names] : names;
  const more = notConnected(apps, providers).filter((a) => !needsSetup(a));
  return (
    <>
      <div className="flex">
        <Pick
          width={240}
          label="Works with"
          value={value || COMPUTER}
          options={[
            ...mine.map((n) => ({
              value: n,
              label: n,
              group: "Your connections",
            })),
            { value: COMPUTER, label: "This computer only" },
            ...more.map((a) => ({
              value: `${APP}${a.service}`,
              label: a.name,
              group: "Not in Dash yet · connect to install",
            })),
          ]}
          onChange={(v) => {
            if (v.startsWith(APP)) {
              setConnecting(more.find((a) => `${APP}${a.service}` === v));
            } else onChange(v === COMPUTER ? "" : v);
          }}
        />
      </div>
      {connecting ? (
        <>
          <style>{CONNECT_CSS}</style>
          <ConnectApp
            app={connecting}
            forBot={botName || "This bot"}
            takenNames={Object.keys(providers)}
            connect={connectWith({
              dashApi: app.dashApi,
              appId: app.credentials && app.credentials.appId,
              providers,
            })}
            onClose={(connected, name) => {
              setConnecting(null);
              if (!connected) return;
              if (app.refreshProviders) app.refreshProviders();
              load();
              onChange(name);
            }}
          />
        </>
      ) : null}
    </>
  );
};

export default WorksWith;
