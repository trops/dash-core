import React, { useEffect, useRef, useState } from "react";
import {
  Button3,
  ButtonIcon,
  InputText,
  SectionLabel,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { DetailSection } from "../../AppPages/ManageLayout";
import { SettingsSaveBar } from "../SettingsSaveBar";
import { ProviderIcon } from "./ProviderDetail";

/**
 * NewApiKeyProvider — a new API-key provider (DASH-298): the Providers
 * detail's layout in a "new" state — a name and type in the header, its
 * credential fields in Sign-in (each a name and a value, secrets masked),
 * and the page's one footer with Create. Nothing is saved until Create.
 *
 * @param {string} initialType  a deep link's type (e.g. "algolia")
 * @param {({ name, type, credentials }) => *} onCreate
 * @param {() => void} onCancel  Discard
 * @param {() => void} [onBack]  back to the kinds of provider
 * @param {(dirty: boolean) => void} [onDirtyChange]
 */
export const NewApiKeyProvider = ({
  initialType = "",
  onCreate,
  onCancel,
  onBack = null,
  onDirtyChange = null,
}) => {
  const { muted } = useConfigTokens();
  const [name, setName] = useState("");
  const [type, setType] = useState(initialType || "");
  const nextId = useRef(1);
  const [rows, setRows] = useState([
    { id: "f0", key: "apiKey", value: "", secret: true, shown: false },
  ]);
  const [saving, setSaving] = useState(false);
  const dirty =
    !!name.trim() ||
    type !== (initialType || "") ||
    rows.some((r) => String(r.value).trim());
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  useEffect(() => {
    if (dirtyRef.current) dirtyRef.current(dirty);
  }, [dirty]);
  useEffect(
    () => () => {
      if (dirtyRef.current) dirtyRef.current(false);
    },
    [],
  );

  const set = (id, patch) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const create = async () => {
    const credentials = {};
    rows.forEach((r) => {
      if (r.key.trim()) credentials[r.key.trim()] = r.value;
    });
    setSaving(true);
    try {
      await onCreate({ name: name.trim(), type: type.trim(), credentials });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid="new-provider">
      <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
        {onBack ? (
          <div className="pb-3">
            <Button3 title="‹ Back" size="sm" onClick={onBack} />
          </div>
        ) : null}
        <div className="flex flex-row items-center gap-3 pb-4 min-w-0">
          <ProviderIcon name={name || "?"} large />
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <SectionLabel text="API key" />
            <div className="flex flex-row gap-2">
              <InputText
                ariaLabel="Provider name"
                placeholder="Name it (e.g. OpenAI)"
                value={name}
                autoFocus
                onChange={setName}
              />
              <InputText
                ariaLabel="Provider type"
                placeholder="Type (e.g. algolia, openai)"
                value={type}
                onChange={setType}
              />
            </div>
          </div>
          <StatusBadge state="info" label="New" />
        </div>
        <DetailSection
          title="Sign-in"
          help="Each field is a name your widgets ask for and its value. Secrets stay on this Mac, in the keychain."
          testId="new-provider-fields"
        >
          {rows.map((r) => (
            <div key={r.id} className="flex flex-row items-center gap-2">
              <div className="w-48 flex-shrink-0">
                <InputText
                  ariaLabel="Field name"
                  placeholder="Field name (e.g. apiKey)"
                  value={r.key}
                  onChange={(v) => set(r.id, { key: v })}
                />
              </div>
              <div className="flex-1 min-w-0">
                <InputText
                  ariaLabel={`${r.key || "Field"} value`}
                  type={r.secret && !r.shown ? "password" : "text"}
                  placeholder={r.key ? `Enter ${r.key}` : "Its value"}
                  value={r.value}
                  onChange={(v) => set(r.id, { value: v })}
                />
              </div>
              <ButtonIcon
                icon={r.secret ? (r.shown ? "eye-slash" : "eye") : "lock-open"}
                ariaLabel={
                  r.secret
                    ? r.shown
                      ? "Hide value"
                      : "Show value"
                    : "Mark as secret"
                }
                onClick={() =>
                  set(
                    r.id,
                    r.secret
                      ? { shown: !r.shown }
                      : { secret: true, shown: false },
                  )
                }
              />
              <ButtonIcon
                icon="trash"
                ariaLabel="Remove field"
                onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
              />
            </div>
          ))}
          <div>
            <Button3
              title="Add field"
              size="sm"
              onClick={() => {
                const id = `f${nextId.current++}`;
                setRows((rs) => [
                  ...rs,
                  { id, key: "", value: "", secret: false, shown: false },
                ]);
              }}
            />
          </div>
          {!name.trim() ? (
            <span className={`text-xs ${muted}`}>Name it to create it.</span>
          ) : null}
        </DetailSection>
      </div>
      <SettingsSaveBar
        note="A new provider. Create saves it; Discard drops it."
        dirty={dirty}
        saving={saving}
        saveLabel="Create"
        canSave={!!name.trim()}
        onSave={create}
        onDiscard={onCancel}
        testId="provider-save-bar"
        statusTestId="provider-changes"
      />
    </div>
  );
};

export default NewApiKeyProvider;
