import React, { useContext, useState } from "react";
import { Button2, useDashTokens, useStatusTokens } from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { OWN, fitOf, toolsOff } from "../../utils/connectionFit";
import { canUseProvider, neededKind } from "../../utils/providerUtils";
import { providerLabel } from "../Create/planChecklist";
import { useConnectionSetup } from "./connectionSetup";

const Tools = ({ names }) => (
  <span className="font-mono text-xs break-all">{names.join(", ")}</span>
);

/** The connector a widget was built with, under its service's name. */
export const NeededConnector = ({ need }) => {
  const t = useDashTokens();
  if (!need.connector) return null;
  return (
    <span className={`text-xs ${t.muted}`} data-testid="needs-connector">
      Needs{" "}
      {need.connector === OWN ? (
        "a server of your own"
      ) : (
        <span className="font-mono break-all">{need.connector}</span>
      )}
    </span>
  );
};

/** Opens the connector's own connect window, over where the user is. */
const SetUpConnector = ({ need, onAdded }) => {
  const setup = useConnectionSetup((_type, name) => onAdded && onAdded(name));
  if (!need.connector || need.connector === OWN) return null;
  const [way] = setup.ways(need);
  if (!way) {
    return <span className="text-xs">Add one in Settings › Connections.</span>;
  }
  return (
    <div>
      <Button2
        size="sm"
        title={`Set up ${way.app.name}`}
        onClick={() => setup.setUp(need, way)}
      />
      {setup.window}
    </div>
  );
};

/**
 * ConnectionNote — under a widget's connection picker, why the pick can't
 * work and its one fix (mcp-providers PRD, 2026-12-24): a tool that's turned
 * off (Turn it on, at once), or no connection that will do (add the one it
 * was built with). Nothing when all is well.
 *
 * @param {object} need  the widget's declared provider, with its needs
 * @param {string} [name]  the connection it runs on
 * @param {(name: string) => void} [onAdded]  a new one was connected
 * @param {boolean} [bare]  only the reason: the row it's under has the button
 */
export const ConnectionNote = ({
  need,
  name = null,
  onAdded = null,
  bare = false,
}) => {
  const app = useContext(AppContext) || {};
  const t = useDashTokens();
  const warning = useStatusTokens().warning.text;
  const [turnedOn, setTurnedOn] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const all = Object.entries(app.providers || {}).map(([key, p]) => ({
    ...p,
    name: key,
  }));
  const picked = all.find((p) => p.name === name);
  const service = providerLabel(need.type);

  if (picked && canUseProvider(need, picked)) {
    const off = toolsOff(need, picked);
    if (!off.length || fitOf(need, picked) !== "off") {
      return turnedOn === name ? (
        <span className={`text-xs ${t.muted}`} role="status">
          Tool turned on. The widget can use this connection now.
        </span>
      ) : null;
    }
    const turnOn = () => {
      setBusy(true);
      setError(null);
      const failed = (why) => {
        setBusy(false);
        setError(`Couldn't turn it on${why ? `: ${why}` : ". Try again."}`);
      };
      app.dashApi.saveProvider(
        app.credentials && app.credentials.appId,
        name,
        {
          providerType: picked.type,
          credentials: picked.credentials || {},
          providerClass: picked.providerClass,
          mcpConfig: picked.mcpConfig,
          allowedTools: [...picked.allowedTools, ...off],
        },
        (_e, result) => {
          if (result && result.error) return failed(result.message);
          setBusy(false);
          setTurnedOn(name);
          if (app.refreshProviders) app.refreshProviders();
          return undefined;
        },
        (_e, err) => failed(err && err.message),
      );
    };
    const many = off.length > 1;
    return (
      <div
        className="flex flex-col items-start gap-1.5 text-sm"
        data-testid="connection-tool-off"
      >
        <span className={warning}>
          {many
            ? "This widget needs tools that are turned off:"
            : "This widget needs a tool that's turned off:"}
        </span>
        <Tools names={off} />
        <span className={`text-xs ${t.muted}`}>
          {`Turning ${many ? "them" : "it"} on allows ${many ? "them" : "it"} for everything that uses this connection.`}
        </span>
        <Button2
          size="sm"
          title={many ? "Turn them on" : "Turn it on"}
          disabled={busy || !app.dashApi}
          onClick={turnOn}
        />
        {error ? (
          <span className="text-xs" role="alert">
            {error}
          </span>
        ) : null}
      </div>
    );
  }

  if (all.some((p) => canUseProvider(need, p))) return null;
  const mine = all.filter((p) => p.type === (need.service || need.type));
  // Right kind and connector, so it's the tool that's missing.
  const { tools, ...anyTools } = need;
  const lacksTool =
    !!tools && all.some((p) => canUseProvider({ ...anyTools }, p));
  if (bare && !mine.length && !lacksTool) return null;
  return (
    <div
      className="flex flex-col items-start gap-1.5 text-sm"
      data-testid="connection-none"
    >
      <span className={warning}>
        {!mine.length && !lacksTool
          ? `No ${service} connections yet.${need.connector ? "" : " Add one in Settings › Connections."}`
          : lacksTool
            ? `None of your ${service} connections have the ${tools.length > 1 ? "tools" : "tool"} this widget needs:`
            : need.connector
              ? `None of your ${service} connections are the one this widget was built for.`
              : `None of your ${service} connections work with this widget: it needs ${neededKind(need)}.`}
      </span>
      {lacksTool ? <Tools names={tools} /> : null}
      {bare ? null : <SetUpConnector need={need} onAdded={onAdded} />}
    </div>
  );
};
