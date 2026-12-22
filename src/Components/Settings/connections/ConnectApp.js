import React, { useEffect, useRef, useState } from "react";
import { BotFace } from "../../Bots/BotFace";
import { AppLogo, lookVars } from "./AppLogo";

const CAN = {
  github: [
    "Read issues, pull requests and code",
    "Open issues and pull requests",
    "Comment and review",
  ],
  slack: [
    "Read channels and threads",
    "Send messages",
    "Search your workspace",
  ],
};
const canDo = (app) =>
  CAN[app.service] ||
  app.about
    .split(/, | and /)
    .filter(Boolean)
    .map((x) => `Work with ${/^[A-Z]{2}/.test(x) ? x : x.toLowerCase()}`);

/** What went wrong, without the app's own jargon where it's a known one. */
const whyNot = (app, why) => {
  if (/target (private|local|cloud)|resolve|fetch failed|ECONN/i.test(why)) {
    return `Dash can't reach ${app.name} at that address.`;
  }
  return /auth|credential|forbidden|denied|jwt|40[13]|(key|token).*(invalid|provided|not found)|invalid.*(key|token)/i.test(
    why,
  )
    ? `${app.name} didn't accept that key.`
    : why;
};

const freeName = (name, taken) => {
  let out = name;
  for (let i = 2; taken.includes(out); i++) out = `${name} ${i}`;
  return out;
};

const openPage = (url) => {
  const shell = window.mainApi && window.mainApi.shell;
  if (shell && shell.openExternal) shell.openExternal(url);
};

/**
 * ConnectApp — one app's connect window: paste its key, Connect (the app
 * checks the key), then pick the bots that can use it.
 */
export const ConnectApp = ({ app, takenNames, typeOf, connect, onClose }) => {
  const fields = Object.entries(app.entry.credentialSchema || {});
  const [name, setName] = useState(() => freeName(app.name, takenNames));
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [bots, setBots] = useState(null);
  const [picked, setPicked] = useState([]);
  const first = useRef(null);
  const ready =
    name.trim() &&
    fields.every(([k, f]) => !f.required || (values[k] || "").trim());

  useEffect(() => {
    if (first.current) first.current.focus();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (takenNames.includes(name.trim())) {
        throw new Error(`You already have one named "${name.trim()}".`);
      }
      const credentials = Object.fromEntries(
        Object.entries(values).map(([k, v]) => [k, v.trim()]),
      );
      await connect({ app, name: name.trim(), credentials });
      const list = await window.mainApi.bots.list().catch(() => []);
      setBots((list || []).filter((b) => b && b.role !== "lead"));
    } catch (err) {
      const why = String(err.message).replace(/^Couldn't connect [^:]+: /, "");
      setError(whyNot(app, why));
    }
    setBusy(false);
  };

  const done = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const b of bots.filter((x) => picked.includes(x.id))) {
        const res = await window.mainApi.bots.save({
          id: b.id,
          mcpServers: [...(b.mcpServers || []), name.trim()],
        });
        if (res && res.errors && res.errors.length) {
          throw new Error(`${b.name}: ${res.errors.join(" ")}`);
        }
      }
      onClose(true);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div
      className="cxo"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose(!!bots);
      }}
    >
      <div
        className="cxd"
        role="dialog"
        aria-label={`Connect ${app.name}`}
        style={lookVars(app.look)}
      >
        <div className="cx-L">
          <AppLogo look={app.look} />
          <h2>Connect {app.name}</h2>
          <ul>
            {canDo(app).map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p>You choose which bots can use it.</p>
        </div>
        {bots ? (
          <div className="cx-R">
            <h2>{app.name} is connected</h2>
            <span className="cx-dim">Which bots can use it?</span>
            <div className="cx-pick">
              {bots.map((b) => {
                // A bot uses one connection of each app (DASH-353).
                const other = (b.mcpServers || []).find(
                  (n) => typeOf(n) === app.service,
                );
                const on = picked.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={!!other}
                    title={other ? `Already uses ${other}` : undefined}
                    aria-pressed={on}
                    onClick={() =>
                      setPicked(
                        on
                          ? picked.filter((id) => id !== b.id)
                          : [...picked, b.id],
                      )
                    }
                  >
                    <BotFace bot={b} size={26} />
                    {b.name}
                  </button>
                );
              })}
            </div>
            {error ? (
              <div className="cx-err" role="alert">
                {error}
              </div>
            ) : null}
            <button
              type="button"
              className="cx-go"
              disabled={busy}
              onClick={done}
            >
              Done
            </button>
          </div>
        ) : (
          <form className="cx-R" onSubmit={submit}>
            {fields.length ? null : (
              <span className="cx-dim">{app.name} needs no key.</span>
            )}
            {fields.map(([k, f], i) => (
              <div key={k}>
                <div className="cx-key">
                  <label htmlFor={`cx-${k}`}>
                    {k === "apiKey" ? `Your ${app.name} key` : f.displayName}
                    {f.required ? "" : " (optional)"}
                  </label>
                  {k === "apiKey" && app.keyPage ? (
                    <button type="button" onClick={() => openPage(app.keyPage)}>
                      Get a key
                    </button>
                  ) : null}
                </div>
                <input
                  id={`cx-${k}`}
                  ref={i ? null : first}
                  type={f.secret ? "password" : "text"}
                  autoComplete="off"
                  placeholder={k === "apiKey" ? "Paste it here" : f.placeholder}
                  value={values[k] || ""}
                  onChange={(e) =>
                    setValues({ ...values, [k]: e.target.value })
                  }
                />
              </div>
            ))}
            <label htmlFor="cx-name">Name</label>
            <input
              id="cx-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {error ? (
              <div className="cx-err" role="alert">
                {error}
              </div>
            ) : null}
            <button type="submit" className="cx-go" disabled={!ready || busy}>
              {busy ? "Connecting…" : "Connect"}
            </button>
            <button
              type="button"
              className="cx-x"
              onClick={() => onClose(false)}
            >
              Cancel
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
