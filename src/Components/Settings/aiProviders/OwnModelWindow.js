import React, { useEffect, useRef, useState } from "react";
import { AppLogo, lookVars } from "../connections/AppLogo";
import { CSS } from "../connections/connectionsCss";
import { SERVER_NAMES, modelLine, usedByText } from "./ownModels";

/** A server's icon, as an app's (AppLogo). */
export const SERVER_LOOK = {
  brand: "#3a9e6d",
  tile: "#3a9e6d",
  glyph: "#fff",
  path: "M4 3h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 3v2h2V6Zm5 0v2h7V6ZM4 13h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Zm2 3v2h2v-2Zm5 0v2h7v-2Z",
};

const OWN_CSS = `
.cx-own-ic path{fill-rule:evenodd}
.cxd .cx-srv{display:flex;align-items:center;gap:16px;margin-bottom:22px;min-width:0}.cxd .cx-srv .cx-ic{width:52px;height:52px;border-radius:14px}.cxd .cx-srv h2{margin:0;font-size:24px;overflow-wrap:anywhere}
.cx-srv span span{display:flex;align-items:center;gap:7px;font-size:13px;margin-top:2px}
.cx-found{overflow:auto;min-height:0;flex:1}.cx-found b{display:block;font-weight:600}.cx-found div{border-top:1px solid #ffffff24;padding:11px 0;font-size:15px;overflow-wrap:anywhere}.cx-found div span{font-size:13px;opacity:.75}.cx-found div.off{opacity:.55}
.cx-L h3{font-weight:600;font-size:15px;margin-bottom:12px}
.cx-feet{display:flex;justify-content:space-between}.cx-feet .cx-x:only-child{margin:6px auto 0}.cx-rm{height:44px;margin-top:6px;color:#ff8f8f}
.cx-R .cx-tip{color:#ffffffb8;font-size:13px;margin:-12px 0 18px}
@media(max-height:720px){.cxd .cx-L,.cxd .cx-R{padding:28px}}
`;

const About = () => (
  <>
    <span className="cx-own-ic">
      <AppLogo look={SERVER_LOOK} />
    </span>
    <h2>Your own model</h2>
    <ul>
      <li>Runs on a machine of yours, by its URL</li>
      <li>No bill per run</li>
      <li>Dash lists the models it finds there</li>
    </ul>
    <p>
      Works with Ollama, LM Studio, and servers with an OpenAI-style address.
    </p>
  </>
);

const Found = ({ server, checking, problem }) => {
  const { models = [], server: kind } = server.config;
  const used = usedByText(server.usedBy, { lead: "dashboard lead" });
  return (
    <>
      <div className="cx-srv cx-own-ic">
        <AppLogo look={SERVER_LOOK} />
        <span>
          <h2>{server.name}</h2>
          <span role="status">
            <i
              className={`cx-dot ${checking ? "muted" : problem ? "error" : ""}`}
            />
            {checking
              ? "Checking…"
              : `${problem ? "Can't be reached" : "Connected"} · ${SERVER_NAMES[kind]}`}
          </span>
        </span>
      </div>
      <h3>
        {models.length} {models.length === 1 ? "model" : "models"} found
      </h3>
      <div className="cx-found" style={{ border: 0, padding: 0 }}>
        {models.map((m) => (
          <div key={m.value} className={m.can.tools ? "" : "off"}>
            <b>{m.label}</b>
            <span>{modelLine(m)}</span>
          </div>
        ))}
      </div>
      <p>{used ? `Used by ${used}.` : "Pick it for a bot or a job."}</p>
    </>
  );
};

/**
 * OwnModelWindow — add a model server of the user's own by its URL, or
 * change one (DASH-360; drawings 3 and 4). Connect saves it once it answers
 * and shows the models it has.
 *
 * @param {object|null} server  the one to change; null to add one
 * @param {object} actions      useAiProviders()
 */
export const OwnModelWindow = ({ server: opened, actions, onClose }) => {
  const [id, setId] = useState(opened ? opened.id : null);
  const [added, setAdded] = useState(null);
  const server =
    actions.servers.find((p) => p.id === id) || (id ? added || opened : null);
  const [url, setUrl] = useState(opened ? opened.config.baseURL : "");
  const [key, setKey] = useState("");
  // A saved key stays unless it's typed over or taken off.
  const [noKey, setNoKey] = useState(false);
  const [name, setName] = useState(opened ? opened.name : "Homelab");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(!!opened);
  const [problem, setProblem] = useState(null);
  const first = useRef(null);
  const live = useRef(true);
  const { add, update, refresh, remove } = actions;

  useEffect(() => {
    live.current = true;
    if (first.current) first.current.focus();
    // What it has now; a machine that's off keeps its last list.
    if (opened) {
      refresh(opened.id).then((res) => {
        if (!live.current) return;
        setChecking(false);
        if (!res.ok) setProblem(res);
      });
    }
    return () => {
      live.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const attempt = async (run, then) => {
    setBusy(true);
    setProblem(null);
    let res;
    try {
      res = await run();
    } catch (_e) {
      res = { ok: false, code: "failed", error: "That didn't work." };
    }
    if (!live.current) return;
    setBusy(false);
    if (res.ok) then(res);
    else setProblem(res);
  };

  const submit = (e) => {
    e.preventDefault();
    const input = { name: name.trim(), baseURL: url.trim() };
    const typed = key.trim();
    if (!server) {
      attempt(
        () => add({ ...input, ...(typed ? { apiKey: typed } : {}) }),
        ({ provider }) => {
          setAdded({ ...provider, usedBy: [] });
          setId(provider.id);
          setUrl(provider.config.baseURL);
          setKey("");
        },
      );
      return;
    }
    const change = {};
    if (input.name !== server.name) change.name = input.name;
    if (input.baseURL !== server.config.baseURL) change.baseURL = input.baseURL;
    if (typed) change.apiKey = typed;
    else if (noKey) change.apiKey = "";
    if (!Object.keys(change).length) onClose();
    else attempt(() => update(server.id, change), onClose);
  };

  const hasKey = !!server && server.hasKey && !noKey;
  const inUse = problem && problem.code === "in-use" ? problem.usedBy : null;
  const down =
    !!server &&
    !!problem &&
    /unreachable|refused|not-a|no-models/.test(problem.code);

  return (
    <div
      className="cxo"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      <style>{CSS + OWN_CSS}</style>
      <div
        className="cxd"
        role="dialog"
        aria-modal="true"
        aria-label={server ? server.name : "Your own model"}
        style={lookVars(SERVER_LOOK)}
      >
        <div className="cx-L">
          {server ? (
            <Found server={server} checking={checking} problem={down} />
          ) : (
            <About />
          )}
        </div>
        <form className="cx-R" onSubmit={submit}>
          <label htmlFor="own-url">Its URL</label>
          <input
            id="own-url"
            ref={first}
            autoComplete="off"
            spellCheck={false}
            placeholder="http://192.168.1.40:11434"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <div className="cx-key">
            <label htmlFor="own-key">Its key (optional)</label>
            {hasKey ? (
              <button type="button" onClick={() => setNoKey(true)}>
                Remove key
              </button>
            ) : null}
          </div>
          <input
            id="own-key"
            type="password"
            autoComplete="off"
            placeholder={
              hasKey
                ? "Saved"
                : server
                  ? "None"
                  : "Paste it here if the server has one"
            }
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          {(key.trim() || hasKey) && !/^\s*https:/i.test(url) ? (
            <p className="cx-tip">
              Over http, the key travels unprotected on your network.
            </p>
          ) : null}
          <label htmlFor="own-name">Name</label>
          <input
            id="own-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {problem ? (
            <div className="cx-err" role="alert">
              {inUse
                ? `${server.name} is in use by ${inUse.map((u) => u.name).join(", ")}. Choose another model there first.`
                : problem.error}
            </div>
          ) : null}
          <button
            type="submit"
            className="cx-go"
            disabled={busy || !url.trim() || !name.trim()}
          >
            {server
              ? busy
                ? "Saving…"
                : "Save"
              : busy
                ? "Connecting…"
                : "Connect"}
          </button>
          <div className="cx-feet">
            {server ? (
              <button
                type="button"
                className="cx-rm"
                disabled={busy}
                onClick={() => attempt(() => remove(server.id), onClose)}
              >
                Remove
              </button>
            ) : null}
            <button type="button" className="cx-x" onClick={() => onClose()}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
