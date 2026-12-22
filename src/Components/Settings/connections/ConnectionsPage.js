import React, { useState } from "react";
import { BotFace } from "../../Bots/BotFace";
import { providerShort } from "../../AppPages/providerSummary";
import { AppLogo, lookVars } from "./AppLogo";
import { ConnectApp } from "./ConnectApp";
import { appsFrom, lookOf } from "./apps";
import { CSS } from "./connectionsCss";

const usedBy = ({ bots, dashboards }) => {
  const n = bots.length || dashboards.length;
  if (!n) return "Ready";
  const word = bots.length ? "bot" : "dashboard";
  return `Used by ${n} ${word}${n > 1 ? "s" : ""}`;
};

/**
 * ConnectionsPage — Settings › Connections (John, 2026-12-21): what's
 * connected as cards, then every app as a tile with its logo. A card opens
 * the connection; a tile opens its connect window.
 */
export const ConnectionsPage = ({
  rows,
  catalog,
  status,
  onOpen,
  onAddOther,
  connect,
  onConnected,
}) => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [adding, setAdding] = useState(null);
  const apps = appsFrom(catalog);
  const q = query.trim().toLowerCase();
  const has = (...words) => words.join(" ").toLowerCase().includes(q);
  const shown = apps.filter(
    (a) =>
      (category === "All" || a.category === category) &&
      (!q || has(a.name, a.about, a.category)),
  );
  const mine = rows.filter((r) => !q || has(r.label, r.service || ""));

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
            placeholder="Find an app"
            aria-label="Find an app"
            onChange={(e) => {
              setQuery(e.target.value);
              setCategory("All");
            }}
          />
        </label>
      </div>

      {mine.length ? (
        <>
          <h3>Connected</h3>
          <div className="cx-mine" role="list" aria-label="Providers">
            {mine.map(({ name, label, service, provider }) => {
              const st = status.statusOf(name);
              const short = providerShort(st);
              const usage = status.usageOf(name);
              const bad = short.tone === "warning" || short.tone === "error";
              const app = (service || label).replace(/ \(Connector\)$/, "");
              return (
                <button
                  key={name}
                  type="button"
                  className="cx-card"
                  data-testid="provider-row"
                  aria-label={`${label}: ${st.label}`}
                  title={st.detail || st.label}
                  style={lookVars(
                    lookOf(app, provider.type, provider.mcpConfig?.server),
                  )}
                  onClick={() => onOpen(name)}
                >
                  <span className="cx-r">
                    <AppLogo
                      look={lookOf(
                        app,
                        provider.type,
                        provider.mcpConfig?.server,
                      )}
                    />
                    <span>
                      <b>{app}</b>
                      <span className="cx-dim">{label}</span>
                    </span>
                  </span>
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

      {apps.length ? (
        <>
          <div className="cx-bar">
            <h3>Add an app</h3>
            {["All", ...new Set(apps.map((a) => a.category))].map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === category}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="cx-grid">
            {shown.map((a) => (
              <button
                key={a.service}
                type="button"
                className="cx-t"
                data-testid={`app-${a.service}`}
                style={lookVars(a.look)}
                onClick={() => setAdding(a)}
              >
                <AppLogo look={a.look} />
                <em>Connect</em>
                <b>{a.name}</b>
                <span className="cx-dim">{a.about}</span>
              </button>
            ))}
            {!shown.length ? (
              <div className="cx-none">
                No app called “{query}”. Add it as an MCP server below.
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="cx-else">
        <span>{apps.length ? "Not here?" : "Add a connection:"}</span>
        <button type="button" onClick={() => onAddOther("mcp")}>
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
            if (connected) onConnected();
          }}
        />
      ) : null}
    </div>
  );
};
