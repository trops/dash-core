import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  InputText,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { relativeTime } from "../../Bots/BotMonitor";
import { SettingRow, SettingsSection, SwitchRow } from "../AppSettingsPage";
import { copyText } from "../../Jobs/JobLog";

/**
 * Settings › MCP Server › Other computers (bot-teams DASH-371): the computers
 * on the home network that may ask team leads questions, each with its own
 * key. Off by default. Everything here applies at once, like Start server: it
 * decides who can get in, so it never waits for the page's Save.
 */

const POLL_MS = 3000;
// A removed row's neighbour slides under the pointer: a double-click's second
// half must not remove that one too.
const AFTER_REMOVE_MS = 700;

function mcpApi() {
  const api =
    typeof window !== "undefined" && window.mainApi
      ? window.mainApi.mcpDashServer
      : null;
  return api && api.getOtherComputers ? api : null;
}

/** The saved state, kept current; null until read, or with an older app. */
export function useOtherComputers() {
  const [state, setState] = useState(null);
  // A poll that began before a change would show the old state again.
  const changes = useRef(0);

  useEffect(() => {
    const api = mcpApi();
    if (!api) return undefined;
    let gone = false;
    const load = async () => {
      const at = changes.current;
      try {
        const next = await api.getOtherComputers();
        if (!gone && at === changes.current) setState(next || null);
      } catch {
        // Not there in this app version, or between restarts: as it was.
      }
    };
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, []);

  /** Run a change, which gives the new state (itself, or as `state`). */
  const change = useCallback(async (run) => {
    changes.current += 1;
    const result = await run(mcpApi());
    changes.current += 1;
    const next = result && result.state ? result.state : result;
    if (next && Array.isArray(next.computers)) setState(next);
    return result;
  }, []);

  return { state, change };
}

const PROBLEMS = {
  port: "Other computers can't connect: another app is using port 3143. Close it, then turn this off and on again. Apps on this computer still work.",
  network:
    "Other computers can't connect: this computer isn't on a home network right now.",
  failed:
    "Other computers can't connect. Turn this off and on again. Apps on this computer still work.",
};
const MOVED =
  "This computer's address changed. Copy the new address and certificate to your other computers.";

/** Copy, which says "Copied!" for 2 seconds. `read` gives the text. */
const CopyButton = ({ title = "Copy", label, read, onCopied }) => {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    let ok = false;
    try {
      const text = await read();
      // Not navigator.clipboard: the app's permission handler refuses it.
      if (text) ok = await copyText(text);
    } catch {
      // Said below.
    }
    onCopied(ok);
    if (!ok) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button2
      title={copied ? "Copied!" : title}
      ariaLabel={label}
      onClick={copy}
    />
  );
};

const AddForm = ({ onAdd, onCancel }) => {
  const { muted, hairline } = useConfigTokens();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState(null); // { field, text }
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const failed = await onAdd({ name, address });
    // Added: this form is gone.
    if (!failed) return;
    setError(failed);
    setSaving(false);
  };
  const field = (id, label, value, set, placeholder) => (
    <div className="flex-1 min-w-0 flex flex-col gap-1">
      <InputText
        label={label}
        ariaLabel={label}
        value={value}
        onChange={(v) => {
          set(v);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
        }}
        placeholder={placeholder}
        aria-invalid={error && error.field === id ? true : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      {error && error.field === id ? (
        <span className="text-xs" role="alert">
          {error.text}
        </span>
      ) : null}
    </div>
  );

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border p-3 ${hairline}`}
      data-testid="other-computers-form"
    >
      <div className="flex flex-row items-start gap-3">
        {field("name", "Name", name, setName, "Kitchen tablet")}
        {field("address", "IP address", address, setAddress, "192.168.1.60")}
      </div>
      <span className={`text-sm ${muted}`}>
        Use an address that doesn&apos;t change. Dash makes a key for this
        computer.
      </span>
      {error && !["name", "address"].includes(error.field) ? (
        <span className="text-xs" role="alert">
          {error.text}
        </span>
      ) : null}
      <div className="flex flex-row justify-end gap-2">
        <Button3 title="Cancel" onClick={onCancel} />
        <Button title="Add computer" onClick={save} disabled={saving} />
      </div>
    </div>
  );
};

export const OtherComputersSection = ({ state, change }) => {
  const { muted, hairline } = useConfigTokens();
  const [adding, setAdding] = useState(false);
  // What just happened, for everyone and for screen readers.
  const [said, setSaid] = useState("");
  // A new key starts its Copy key button afresh: "Copied!" was the old one.
  const [newKeys, setNewKeys] = useState(0);
  const removedAt = useRef(0);
  // The keyboard goes to the form, and back to its button after.
  const box = useRef(null);
  const wasAdding = useRef(false);
  useEffect(() => {
    if (adding === wasAdding.current) return;
    wasAdding.current = adding;
    const next =
      box.current && box.current.querySelector(adding ? "input" : "button");
    if (next) next.focus();
  }, [adding]);

  if (!state) return null;
  const { on, running, problem, moved, url, certificate, computers } = state;

  const run = async (action, done, failed) => {
    try {
      await change(action);
      setSaid(done);
      return true;
    } catch {
      setSaid(failed);
      return false;
    }
  };
  const newKey = async (c) => {
    const ok = await run(
      (api) => api.newOtherComputerKey(c.id),
      `${c.name} has a new key. Its old key no longer works. Copy the new one to the app there.`,
      "Couldn't make a new key. Try again.",
    );
    if (ok) setNewKeys((n) => n + 1);
  };
  const remove = (c) => {
    if (Date.now() - removedAt.current < AFTER_REMOVE_MS) return;
    removedAt.current = Date.now();
    run(
      (api) => api.removeOtherComputer(c.id),
      `${c.name} was removed and can no longer connect.`,
      "Couldn't remove it. Try again.",
    );
  };
  const copied = (what) => (ok) =>
    setSaid(ok ? `${what} copied.` : `Couldn't copy it. Try again.`);

  const add = async ({ name, address }) => {
    try {
      const r = await change((api) => api.addOtherComputer(name, address));
      if (!r || !r.ok) {
        return {
          field: (r && r.field) || null,
          text: (r && r.error) || "Couldn't add it. Try again.",
        };
      }
      setAdding(false);
      setSaid(
        `${name.trim()} was added. Copy its key and paste it into the app there.`,
      );
      return null;
    } catch {
      return { field: null, text: "Couldn't add it. Try again." };
    }
  };

  return (
    <SettingsSection title="Other computers" testId="other-computers">
      <SwitchRow
        label="Let other computers connect"
        risk="careful"
        description="Only computers you add here can connect. They can ask your team leads questions and see tasks, but can't start or change anything."
        checked={on}
        onChange={(next) =>
          run(
            (api) => api.setOtherComputersOn(next),
            next
              ? "On. Only the computers listed can connect."
              : "Off. Only apps on this computer can connect. Your list is kept.",
            "Couldn't change that. Try again.",
          )
        }
      />
      {on ? (
        <div className="flex flex-col gap-2">
          {problem || moved ? (
            <div role="alert">
              <AlertBanner
                variant="warning"
                size="compact"
                message={PROBLEMS[problem] || MOVED}
              />
            </div>
          ) : null}
          {!running ? (
            <span className={`text-sm ${muted}`}>
              The MCP server is stopped. Start it to let them connect.
            </span>
          ) : null}
          {url ? (
            <div className={`border-t ${hairline}`}>
              <SettingRow
                label="Address to use on those computers"
                extra={
                  <span className={`text-xs font-mono break-all ${muted}`}>
                    {url}
                  </span>
                }
                testId="other-computers-address"
              >
                <CopyButton
                  label="Copy address for other computers"
                  read={() => url}
                  onCopied={copied("Address")}
                />
              </SettingRow>
            </div>
          ) : null}
          {certificate ? (
            <div className={`border-t ${hairline}`}>
              <SettingRow
                label="Certificate"
                description="Lets an app check that it's really talking to this Dash. Add it to the app if it can use one."
                testId="other-computers-certificate"
              >
                <CopyButton
                  label="Copy certificate for other computers"
                  read={() => certificate}
                  onCopied={copied("Certificate")}
                />
              </SettingRow>
            </div>
          ) : null}
          <div ref={box} className="flex flex-col gap-2">
            <div className={`border-t ${hairline}`}>
              <SettingRow
                label={
                  <>
                    Allowed computers{" "}
                    <span className={muted}>{computers.length}</span>
                  </>
                }
              >
                <Button2
                  title="+ Add a computer"
                  onClick={() => setAdding(true)}
                  disabled={adding}
                />
              </SettingRow>
            </div>
            {adding ? (
              <AddForm onAdd={add} onCancel={() => setAdding(false)} />
            ) : null}
          </div>
          {computers.length ? (
            computers.map((c) => (
              <div
                key={c.id}
                className={`flex flex-row flex-wrap items-center gap-2 py-2 border-t ${hairline}`}
                data-testid={`other-computer-${c.address}`}
              >
                <div className="flex-1 min-w-0 flex flex-col">
                  <span className="text-sm truncate">{c.name}</span>
                  <span className={`text-sm ${muted}`}>
                    <span className="text-xs font-mono">{c.address}</span>
                    {" · "}
                    {c.lastUsedAt
                      ? `Last used ${relativeTime(c.lastUsedAt)}`
                      : "Never used"}
                  </span>
                </div>
                <CopyButton
                  key={newKeys}
                  title="Copy key"
                  label={`Copy key for ${c.name}`}
                  read={async () =>
                    (await mcpApi().getOtherComputerKey(c.id)).token
                  }
                  onCopied={copied(`Key for ${c.name}`)}
                />
                <Button2
                  title="New key"
                  ariaLabel={`New key for ${c.name}`}
                  onClick={() => newKey(c)}
                />
                <Button2
                  title="Remove"
                  ariaLabel={`Remove ${c.name}`}
                  onClick={() => remove(c)}
                />
              </div>
            ))
          ) : (
            <span className={`text-sm py-2 ${muted}`}>
              No computers yet, so nothing can connect. Add one to start.
            </span>
          )}
        </div>
      ) : null}
      <span
        className={`text-sm ${muted}`}
        aria-live="polite"
        data-testid="other-computers-said"
      >
        {said}
      </span>
    </SettingsSection>
  );
};

export default OtherComputersSection;
