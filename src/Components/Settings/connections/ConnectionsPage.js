import React, { useEffect, useMemo, useState } from "react";
import { BotFace } from "../../Bots/BotFace";
import { providerShort } from "../../AppPages/providerSummary";
import { AppLogo, lookVars } from "./AppLogo";
import { ConnectApp } from "./ConnectApp";
import {
  WAY_NAMES,
  appNameOf,
  appsFrom,
  byWays,
  flip,
  howOf,
  lookOf,
  needsSetup,
  notListed,
  productIn,
  publicApp,
} from "./apps";
import { CSS } from "./connectionsCss";
import { OWN } from "../../../utils/connectionFit";

const CATEGORIES = [
  "Code",
  "Chat",
  "Docs",
  "Work",
  "Business",
  "Design",
  "Home",
  "Data",
];

const usedBy = ({ bots, dashboards }) => {
  const n = bots.length || dashboards.length;
  if (!n) return "Ready";
  const word = bots.length ? "bot" : "dashboard";
  return `Used by ${n} ${word}${n > 1 ? "s" : ""}`;
};

/** What a connection uses, beside its name. */
const kindOf = ({ provider }) => {
  if (provider.mcpConfig?.transport === "openconnector") return " · API";
  if (provider.providerClass === "websocket") return "";
  return ["mcp", "connector"].includes(provider.providerClass)
    ? " · MCP"
    : " · API";
};

/** Servers in the public MCP Registry that match, a moment after typing. */
function usePublicServers(query) {
  const [found, setFound] = useState({ q: "", servers: [] });
  useEffect(() => {
    const search = window.mainApi?.mcp?.searchApps;
    if (query.length < 2 || !search) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      const res = await search(query).catch((e) => ({ error: true }));
      if (alive) {
        setFound({
          q: query,
          servers: (res && res.servers) || [],
          failed: !res || !!res.error,
        });
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);
  const searching = query.length > 1 && found.q !== query;
  return found.q === query && query
    ? { ...found, searching }
    : { servers: [], searching };
}

const Tile = ({ app, onClick }) => {
  const how = howOf(app.mcp || app.api);
  return (
    <button
      type="button"
      className="cx-t"
      data-testid={`app-${app.service}`}
      style={lookVars(app.look)}
      onClick={onClick}
    >
      <AppLogo look={app.look} />
      <em className={how === "Sign in" ? "sign" : ""}>
        {how}
        <small>{!app.api ? "MCP" : app.mcp ? "MCP or API" : "API"}</small>
      </em>
      <b>{app.name}</b>
      {app.maker ? <span className="cx-dim cx-by">by {app.maker}</span> : null}
      <span className="cx-dim">{app.about}</span>
    </button>
  );
};

/**
 * ConnectionsPage — Settings › Connections (John, 2026-12-21): what's
 * connected as cards, then every app as a tile with its logo and how it
 * connects. Searching also looks in the public MCP Registry. A card opens
 * the connection; a tile opens its connect window.
 */
export const ConnectionsPage = ({
  rows,
  catalog,
  external = [],
  status,
  onOpen,
  onAddOther,
  onAddOwn,
  onSetUp,
  connect,
  onConnected,
  // An app a link asked for: its connect window is open from the start.
  linkApp = null,
  onLinkClosed = null,
}) => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [ways, setWays] = useState([]);
  const [picked, setAdding] = useState(null);
  const adding = picked || linkApp;
  const apps = useMemo(() => appsFrom(catalog, external), [catalog, external]);
  const q = query.trim().toLowerCase();
  const has = (...words) => words.join(" ").toLowerCase().includes(q);
  const shown = byWays(apps, q ? [] : ways).filter(
    (a) =>
      (category === "All" || a.category === category) &&
      (!q || has(a.name, a.about, a.category)),
  );
  if (q) {
    const starts = (a) => a.name.toLowerCase().startsWith(q);
    shown.sort((a, b) => starts(b) - starts(a));
  }
  const mine = rows.filter((r) => !q || has(r.label, r.service || ""));
  const found = usePublicServers(q);
  const others = notListed(found.servers, apps).map(publicApp);
  const open = (app) =>
    needsSetup(app) ? onSetUp(needsSetup(app)) : setAdding(app);

  return (
    <div className="cx" data-testid="connections-page">
      <style>{CSS}</style>
      <div className="cx-top">
        <div>
          <h2>Connections</h2>
          <p>The accounts your bots can work in.</p>
        </div>
        <label className="cx-find">
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <circle cx="10.5" cy="10.5" r="7" />
            <path d="m16 16 5 5" />
          </svg>
          <input
            value={query}
            placeholder="Search apps and MCP servers"
            aria-label="Search apps and MCP servers"
            onChange={(e) => {
              setQuery(e.target.value);
              setCategory("All");
            }}
          />
        </label>
        <button type="button" className="cx-own" onClick={onAddOwn}>
          Add your own
        </button>
      </div>

      {mine.length ? (
        <>
          <h3>Connected</h3>
          <div className="cx-mine" role="list" aria-label="Connections">
            {mine.map(({ name, label, service, provider }) => {
              const st = status.statusOf(name);
              const short = providerShort(st);
              const usage = status.usageOf(name);
              const bad = short.tone === "warning" || short.tone === "error";
              const app = appNameOf(apps, provider, service, label);
              const look = lookOf(
                app,
                provider.type,
                provider.mcpConfig?.server,
                productIn(provider.type),
              );
              return (
                <button
                  key={name}
                  type="button"
                  className="cx-card"
                  data-testid="provider-row"
                  aria-label={`${label}: ${st.label}`}
                  title={st.detail || st.label}
                  style={lookVars(look)}
                  onClick={() => onOpen(name)}
                >
                  <span className="cx-r">
                    <AppLogo look={look} />
                    <span>
                      <b>{app}</b>
                      <span className="cx-dim">
                        {label === app
                          ? kindOf({ provider }).replace(" · ", "")
                          : `${label}${kindOf({ provider })}`}
                      </span>
                    </span>
                  </span>
                  {provider.connector ? (
                    <span className="cx-from" data-testid="provider-row-from">
                      {provider.connector.id === OWN ? null : (
                        <code title={provider.connector.id}>
                          {provider.connector.id}
                        </code>
                      )}
                      <em
                        className={
                          provider.connector.label === "Official" ? "ok" : ""
                        }
                      >
                        {provider.connector.label}
                      </em>
                    </span>
                  ) : null}
                  <span className="cx-f">
                    <span className={`cx-dot ${bad ? short.tone : ""}`} />
                    <span data-testid="provider-row-status">
                      {bad ? short.text : usedBy(usage)}
                    </span>
                    {bad ? (
                      <span className="cx-fix">Fix</span>
                    ) : (
                      <span className="cx-av">
                        {usage.bots.slice(0, 4).map((b) => (
                          <span key={b.id} title={b.name}>
                            <BotFace bot={b} size={26} />
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      {q ? null : (
        <div className="cx-bar">
          <h3>Add an app</h3>
          {["All", ...CATEGORIES].map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === category}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
          <span
            className="cx-ways-on"
            role="group"
            aria-label="How it connects"
          >
            {WAY_NAMES.map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={ways.includes(w)}
                onClick={() => setWays(flip(ways, w))}
              >
                {w}
              </button>
            ))}
          </span>
        </div>
      )}
      {q && shown.length ? <h3 className="cx-sec">Apps</h3> : null}
      {shown.length ? (
        <div className="cx-grid">
          {shown.map((a) => (
            <Tile key={a.service} app={a} onClick={() => open(a)} />
          ))}
        </div>
      ) : null}
      {!q && !shown.length ? (
        <p className="cx-dim">No apps here connect that way.</p>
      ) : null}
      {others.length ? (
        <>
          <h3 className="cx-sec">Made by other people</h3>
          <p className="cx-dim cx-sub">
            From the public MCP list. Dash hasn't checked these.
          </p>
          <div className="cx-grid">
            {others.map((a) => (
              <Tile key={a.service} app={a} onClick={() => open(a)} />
            ))}
          </div>
        </>
      ) : null}
      {found.searching ? (
        <p className="cx-dim cx-note" role="status">
          Searching the public MCP list…
        </p>
      ) : null}
      {found.failed ? (
        <p className="cx-dim cx-note">
          Dash couldn't reach the public MCP list.
        </p>
      ) : null}
      {q && !shown.length && !others.length && !found.searching ? (
        <div className="cx-none">
          <p>Nothing found for “{query.trim()}”.</p>
          <button type="button" className="cx-own" onClick={onAddOwn}>
            Add your own
          </button>
        </div>
      ) : null}

      <div className="cx-else">
        <span>Add one by hand:</span>
        <button type="button" onClick={onAddOwn}>
          MCP server
        </button>
        <button type="button" onClick={() => onAddOther("credential")}>
          API key
        </button>
        <button type="button" onClick={() => onAddOther("websocket")}>
          Live data
        </button>
        <button type="button" onClick={() => onAddOther("connector")}>
          Your Claude account
        </button>
      </div>

      {adding ? (
        <ConnectApp
          app={adding}
          takenNames={rows.map((r) => r.name)}
          typeOf={(name) =>
            (rows.find((r) => r.name === name) || { provider: {} }).provider
              .type
          }
          connect={connect}
          onClose={(connected) => {
            setAdding(null);
            if (linkApp) onLinkClosed();
            if (connected) onConnected();
          }}
        />
      ) : null}
    </div>
  );
};
