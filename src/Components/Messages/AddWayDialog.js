import React, { useContext, useEffect, useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  Caption,
  InputText,
  Modal,
  SelectInput,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useToolSources } from "../Bots/TrackerSetting";
import { ConnectionsWindow } from "./ConnectionsWindow";
import { waysChanged } from "./messageWays";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/** "channel_id" → "Channel ID", "chatId" → "Chat ID". */
export const fieldLabel = (key) => {
  const words = String(key)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => (w.toLowerCase() === "id" ? "ID" : w.toLowerCase()));
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * "Add a way to reach you" (bot-teams TEAM-018 AC31, app-navigation AC22):
 * a connection that can send messages, and who gets them there. Add sends a
 * test message first, and keeps it only when that went.
 *
 * @param {() => void} onClose
 * @param {(way, ways) => void} onAdded
 */
export function AddWayDialog({ onClose, onAdded }) {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const { muted, hairline } = useConfigTokens();
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  const sources = useToolSources(null);
  // A connector in the user's AI account: only that AI can use it.
  const options = (sources || []).filter((s) => !s.connector);
  const [name, setName] = useState("");
  const [needs, setNeeds] = useState(null); // { fields } | { error }
  const [to, setTo] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    setNeeds(null);
    setTo({});
    setError(null);
    const api = botsApi();
    if (!name || !api || !api.describeMessageWay) return undefined;
    let alive = true;
    Promise.resolve(api.describeMessageWay(name))
      .then((r) => alive && setNeeds(r || { error: "It didn't answer." }))
      .catch(
        (e) =>
          alive && setNeeds({ error: (e && e.message) || "It didn't answer." }),
      );
    return () => {
      alive = false;
    };
  }, [name]);

  const fields = (needs && needs.fields) || [];
  const ready =
    !!needs &&
    !needs.error &&
    fields.every((f) => String(to[f.key] || "").trim());

  const add = async () => {
    setBusy(true);
    setError(null);
    let r;
    try {
      r = await botsApi().addMessageWay(name, to);
    } catch (e) {
      r = { error: e && e.message };
    }
    setBusy(false);
    if (!r || r.error || !r.way) {
      setError((r && r.error) || "The test message couldn't be sent.");
      return;
    }
    waysChanged();
    onAdded(r.way, r.ways || []);
  };

  return (
    <Modal isOpen setIsOpen={(o) => !o && !busy && onClose()} size="md">
      <div
        className={`flex flex-col gap-4 p-6 rounded-lg border ${hairline} ${panel.backgroundColor || ""} ${panel.textColor || ""}`}
        data-testid="add-way"
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold" style={{ margin: 0 }}>
            Add a way to reach you
          </h2>
          <span className={`text-sm ${muted}`}>
            Pick one of your connections that can send messages.
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Connection</span>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <SelectInput
                ariaLabel="Connection"
                value={name}
                placeholder={
                  sources === null
                    ? "Looking…"
                    : options.length
                      ? "Choose a connection"
                      : "No connections yet"
                }
                disabled={!options.length || busy}
                options={options.map((s) => ({ value: s.name, label: s.name }))}
                onChange={setName}
              />
            </div>
            <Button2
              title="+ Connect an app"
              size="sm"
              disabled={busy}
              onClick={() => setConnecting(true)}
            />
          </div>
        </div>
        {name && !needs ? (
          <Caption>Checking what {name} can do…</Caption>
        ) : null}
        {needs && needs.error ? (
          <AlertBanner variant="warning" size="compact" message={needs.error} />
        ) : null}
        {fields.map((f) => (
          <div key={f.key} className="flex flex-col gap-1">
            <span className="text-xs font-semibold">{fieldLabel(f.key)}</span>
            <InputText
              ariaLabel={fieldLabel(f.key)}
              value={to[f.key] || ""}
              disabled={busy}
              onChange={(v) => setTo((x) => ({ ...x, [f.key]: v }))}
            />
            {f.description ? <Caption block>{f.description}</Caption> : null}
          </div>
        ))}
        {error ? (
          <AlertBanner
            variant="error"
            size="compact"
            message={`The test message wasn't sent, so nothing was added. ${error}`}
          />
        ) : null}
        <div className="flex items-center justify-end gap-2">
          <span className={`flex-1 text-xs ${muted}`}>
            Add sends a test message there first.
          </span>
          <Button3 title="Cancel" size="sm" disabled={busy} onClick={onClose} />
          <Button
            title={busy ? "Sending…" : "Add"}
            size="sm"
            disabled={!ready || busy}
            onClick={add}
          />
        </div>
        {connecting ? (
          <ConnectionsWindow onClose={() => setConnecting(false)} />
        ) : null}
      </div>
    </Modal>
  );
}

export default AddWayDialog;
