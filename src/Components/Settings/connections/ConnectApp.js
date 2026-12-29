import React, { useEffect, useRef, useState } from "react";
import { BotFace } from "../../Bots/BotFace";
import { AppLogo, MadeBy, lookVars } from "./AppLogo";
import { fieldsOf, howOf, isSignIn, madeBy, slug } from "./apps";
import { shownBots } from "../../Bots/teamUtils";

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
  app.maker
    ? [app.about].filter(Boolean)
    : CAN[app.service] ||
      app.about
        .split(/, | and /)
        .filter(Boolean)
        .map((x) => x.charAt(0).toUpperCase() + x.slice(1));

/** What went wrong, without the app's own jargon where it's a known one. */
const whyNot = (app, why) => {
  if (/dynamic client registration/i.test(why)) {
    return `${app.name} doesn't let Dash sign in by itself. It needs a client ID: use Add custom.`;
  }
  if (/access_denied/i.test(why)) return `${app.name} wasn't allowed.`;
  if (/timed out/i.test(why)) return "The sign-in wasn't finished in time.";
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

/** "https://github.com/jo/x" → "See it on GitHub". */
const seeIt = (url) => {
  const host = new URL(url).hostname.replace(/^www\./, "");
  const known = { "github.com": "GitHub", "gitlab.com": "GitLab" }[host];
  return known ? `See it on ${known}` : `See ${host}`;
};

const pickFolder = () => window.mainApi.dialog.chooseFile(false, []);

/** The two ways into an app that has both. */
const Ways = ({ app, via, onPick }) => {
  const how = howOf(app.mcp);
  const mcp =
    {
      "Sign in": "Sign in with your browser",
      "No key": "No key needed",
      "Needs a key": "Paste a key",
    }[how] || how;
  return (
    <div className="cx-ways">
      {[
        ["mcp", "MCP", mcp],
        ["api", "API", "Paste a key"],
      ].map(([v, title, hint]) => (
        <button
          key={v}
          type="button"
          aria-pressed={via === v}
          onClick={() => onPick(v)}
        >
          <b>
            {title}
            {madeBy(app[v]) ? <MadeBy label={madeBy(app[v])} /> : null}
          </b>
          <span>{hint}</span>
        </button>
      ))}
    </div>
  );
};

/**
 * ConnectApp — one app's connect window: choose MCP or API when it has both,
 * sign in in the browser or fill in what it needs, then pick the bots that
 * can use it. An app that only needs a sign-in opens the browser at once.
 * Opened in a bot's settings (`forBot`, its name), that bot gets it.
 */
export const ConnectApp = ({
  app,
  takenNames,
  typeOf,
  connect,
  onClose,
  forBot = null,
  // "mcp" or "api": the way a widget was built for.
  startWith = null,
}) => {
  const [via, setVia] = useState(startWith || (app.mcp ? "mcp" : "api"));
  const server = app[via];
  const fields = fieldsOf(server);
  const signIn = isSignIn(server);
  // Nothing to choose or fill in, and the app's own server: sign in at once.
  const atOnce =
    signIn && !fields.length && !app.maker && !(app.mcp && app.api);
  const [waiting, setWaiting] = useState(false);
  // The connect under way; a closed or restarted one is ignored.
  const run = useRef(0);
  const [name, setName] = useState(() => freeName(app.name, takenNames));
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [bots, setBots] = useState(null);
  const [picked, setPicked] = useState([]);
  const first = useRef(null);
  const ready =
    name.trim() &&
    fields.every((f) => !f.required || (values[f.key] || "").trim());

  useEffect(() => {
    if (first.current) first.current.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [via]);
  useEffect(() => {
    if (atOnce) start();
    return () => {
      run.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    run.current += 1;
    const mine = run.current;
    const old = () => run.current !== mine;
    setBusy(true);
    setWaiting(signIn);
    setError(null);
    try {
      if (takenNames.includes(name.trim())) {
        throw new Error(`You already have one named "${name.trim()}".`);
      }
      const credentials = Object.fromEntries(
        fields
          .map((f) => [f.key, (values[f.key] || "").trim()])
          .filter(([, v]) => v)
          .map(([k, v]) => [k, k === "address" ? v.replace(/\/+$/, "") : v]),
      );
      await connect({
        server,
        via,
        name: name.trim(),
        credentials,
        isCancelled: old,
      });
      if (old()) return;
      if (forBot) {
        onClose(true, name.trim());
        return;
      }
      const list = await window.mainApi.bots.list().catch(() => []);
      setBots(shownBots(list).filter(Boolean));
    } catch (err) {
      if (old()) return;
      const why = String(err.message).replace(/^Couldn't connect [^:]+: /, "");
      setError(whyNot(app, why));
    }
    setBusy(false);
  };

  const submit = (e) => {
    e.preventDefault();
    if (ready && !busy) start();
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
      onClose(true, name.trim());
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
        onClose(!!bots, bots ? name.trim() : undefined);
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
          <p>
            {forBot
              ? `${forBot} can use it once you save.`
              : "You choose which bots can use it."}
          </p>
        </div>
        {bots ? (
          <div className="cx-R">
            <h2>{app.name} is connected</h2>
            <span className="cx-dim">Which bots can use it?</span>
            <div className="cx-pick">
              {bots.map((b) => {
                // A bot uses one connection of each app (DASH-353).
                const other = (b.mcpServers || []).find(
                  (n) => slug(typeOf(n)) === app.service,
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
        ) : waiting ? (
          <div className="cx-R">
            <h2>Sign in to {app.name}</h2>
            <span className="cx-dim">
              {app.maker
                ? `If ${app.name} asks you to sign in, your browser opens.`
                : `Your browser opened ${app.name}'s own page. Sign in there and allow Dash.`}
            </span>
            {error ? (
              <div className="cx-err" role="alert">
                {error}
              </div>
            ) : (
              <div className="cx-wait" role="status">
                <i />
                Waiting for you to finish
              </div>
            )}
            <button type="button" className="cx-go" onClick={start}>
              {error ? "Try again" : "Open the page again"}
            </button>
            <button
              type="button"
              className="cx-x"
              onClick={() => onClose(false)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <form className="cx-R" onSubmit={submit}>
            {app.mcp && app.api ? (
              <Ways
                app={app}
                via={via}
                onPick={(v) => {
                  setVia(v);
                  setError(null);
                }}
              />
            ) : null}
            {fields.length ||
            signIn ||
            app.maker ||
            (app.mcp && app.api) ? null : (
              <span className="cx-dim">{app.name} needs no key.</span>
            )}
            {fields.map(({ key: k, ...f }, i) => (
              <div key={k}>
                <div className="cx-key">
                  <label htmlFor={`cx-${k}`}>
                    {k === "apiKey" && !/^Your /.test(f.label)
                      ? `Your ${app.name} key`
                      : f.label}
                    {f.required ? "" : " (optional)"}
                  </label>
                  {f.secret && !i && app.keyPage ? (
                    <button type="button" onClick={() => openPage(app.keyPage)}>
                      Get a key
                    </button>
                  ) : null}
                </div>
                {f.folder ? (
                  <button
                    type="button"
                    id={`cx-${k}`}
                    className="cx-folder"
                    onClick={async () => {
                      const folder = await pickFolder();
                      if (folder) setValues((v) => ({ ...v, [k]: folder }));
                    }}
                  >
                    {values[k] || "Choose a folder"}
                  </button>
                ) : (
                  <input
                    id={`cx-${k}`}
                    ref={i ? null : first}
                    type={f.secret ? "password" : "text"}
                    autoComplete="off"
                    placeholder={f.secret ? "Paste it here" : f.placeholder}
                    value={values[k] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [k]: e.target.value })
                    }
                  />
                )}
              </div>
            ))}
            <label htmlFor="cx-name">Name</label>
            <input
              id="cx-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {app.maker ? (
              <div className="cx-warn">
                This is a{" "}
                {server.mcpConfig.transport === "stdio" ? "program" : "server"}{" "}
                {/* Whoever shared it may not have written it. */}
                {app.shared ? "shared" : "made"} by <b>{app.maker}</b>
                {app.notBy
                  ? `, not by ${app.notBy}. `
                  : ". Dash hasn't checked it. "}
                {server.mcpConfig.transport === "stdio"
                  ? "It runs on your Mac."
                  : "It runs online."}
                {app.more ? (
                  <button type="button" onClick={() => openPage(app.more)}>
                    {seeIt(app.more)}
                  </button>
                ) : null}
              </div>
            ) : null}
            {error ? (
              <div className="cx-err" role="alert">
                {error}
              </div>
            ) : null}
            <button type="submit" className="cx-go" disabled={!ready || busy}>
              {busy
                ? "Connecting…"
                : app.maker
                  ? "Add it"
                  : signIn
                    ? "Sign in"
                    : "Connect"}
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
