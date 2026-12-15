import React, { useState } from "react";
import {
  Button,
  Button3,
  ButtonIcon3,
  Checkbox,
  Field,
  InputText,
  SelectInput,
  StatusBadge,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { ChooseButton } from "../../Bots/TeamSettingsChips";

/**
 * SharedValueForm — add or edit one of a team's shared values, in place in
 * Dashboard settings › Team › Shared values (DASH-334, screen map 77, 78;
 * the board's ValueForm): Name, Kind, What it's for (shown to whoever
 * installs the team), Required, and how bots use it ({emailAccount}).
 * Saving declares it (bots.setTeamValues declare), which the host does.
 */

// Every setting type's name, for values a package declared.
const LABELS = [
  { value: "text", label: "Text" },
  { value: "folder", label: "Folder" },
  { value: "table", label: "List" },
  { value: "url", label: "Web address" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "On / off" },
  { value: "tracker", label: "Ticket tracker" },
];

// The kinds you can pick: only those that change the input (John,
// 2026-12-15): Text, Folder (Choose…), List (chips).
export const KINDS = LABELS.slice(0, 3);

/** "Web address" for "url"; another type as it is. */
export const kindLabel = (type) =>
  (LABELS.find((k) => k.value === (type || "text")) || {}).label || type;

/** The kinds offered: the three, plus a value's own if it's another. */
export const kindOptions = (current) =>
  KINDS.some((k) => k.value === current)
    ? KINDS
    : KINDS.concat(LABELS.filter((k) => k.value === current));

// The engine's setting names (electron/bots/teamValues.js NAME_RE).
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

/** {emailAccount} from "Email account". */
export function nameOf(label) {
  return String(label || "")
    .trim()
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) =>
      i === 0
        ? w.charAt(0).toLowerCase() + w.slice(1)
        : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join("");
}

/** Why a name can't be used, or null. */
export function nameProblem(name, taken = []) {
  if (!name) return null;
  if (!NAME_RE.test(name))
    return "A name starts with a letter and has at most 40 letters and digits.";
  if (taken.includes(name)) return `This team already has {${name}}.`;
  return null;
}

/**
 * The declaration the engine takes. A List has no columns: each item is
 * just its text (a row's key), a chip; an edited List keeps its columns.
 * @param {{ label, kind, about, required }} form
 * @param {string} name
 * @param {object|null} [was]  the setting being edited
 */
export function declarationOf(form, name, was = null) {
  const label = String(form.label || "").trim();
  const out = { name, label: label || name, type: form.kind };
  const about = String(form.about || "").trim();
  if (about) out.description = about;
  if (form.required) out.required = true;
  if (form.kind === "table") {
    out.columns =
      was && was.type === "table" && Array.isArray(was.columns)
        ? was.columns
        : [];
  }
  return out;
}

/** A List's items from its saved rows ([{ key }]). */
const itemsOf = (v) =>
  (Array.isArray(v) ? v : [])
    .map((r) => (r && typeof r === "object" ? r.key : r))
    .filter((x) => x !== undefined && x !== null && String(x).trim() !== "")
    .map(String);

/**
 * The value, as its kind takes it (John, 2026-12-15: the box changes with
 * the kind): Text a box; Folder a box and Choose…; List its items as chips
 * with a box to add one (Enter or Add).
 */
export const ValueInput = ({ kind, value, onChange, label = "Value" }) => {
  const [item, setItem] = useState("");
  if (kind === "table") {
    const items = itemsOf(value);
    const add = () => {
      const v = item.trim();
      if (!v || items.includes(v)) return setItem("");
      onChange(items.concat(v).map((key) => ({ key })));
      setItem("");
    };
    return (
      <div className="flex flex-col gap-2" data-testid="shared-value-list">
        {items.length ? (
          <div className="flex flex-row flex-wrap items-center gap-2">
            {items.map((x) => (
              <span key={x} className="flex flex-row items-center gap-1">
                <StatusBadge dot={false} state="neutral">
                  {x}
                </StatusBadge>
                <ButtonIcon3
                  icon="xmark"
                  size="sm"
                  ariaLabel={`Remove ${x}`}
                  onClick={() =>
                    onChange(
                      items.filter((y) => y !== x).map((key) => ({ key })),
                    )
                  }
                />
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex flex-row items-center gap-2">
          <div className="flex-1 min-w-0">
            <InputText
              ariaLabel={`Add an item to ${label}`}
              value={item}
              placeholder="e.g. support@acme.com"
              onChange={setItem}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
            />
          </div>
          <Button3 title="Add item" size="sm" onClick={add} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-row items-center gap-2">
      <div className="flex-1 min-w-0">
        <InputText
          ariaLabel={label}
          value={typeof value === "string" ? value : ""}
          placeholder={kind === "folder" ? "e.g. ~/Mail" : "None yet"}
          onChange={onChange}
        />
      </div>
      {kind === "folder" ? (
        <ChooseButton
          board
          onClick={async () => {
            const api = window.mainApi && window.mainApi.flows;
            const r =
              api && api.pickFolder
                ? await api.pickFolder({ title: label })
                : null;
            if (r && r.path) onChange(r.path);
          }}
        />
      ) : null}
    </div>
  );
};

/**
 * @param {object|null} initial  the setting being edited (null: a new one)
 * @param {*} [initialValue]  its value now
 * @param {string[]} taken  the names the team already has
 * @param {(declaration, { kindChanged }) => Promise<string|null>} onSave
 *   resolves to an error to show, or null
 * @param {() => void} onCancel
 */
export const SharedValueForm = ({
  initial = null,
  initialValue = undefined,
  taken = [],
  onSave,
  onCancel,
}) => {
  const t = useDashTokens();
  const status = useStatusTokens();
  const [label, setLabel] = useState(initial ? initial.label || "" : "");
  const [kind, setKind] = useState(initial ? initial.type || "text" : "text");
  const [about, setAbout] = useState(initial ? initial.description || "" : "");
  const [required, setRequired] = useState(initial ? !!initial.required : true);
  const startKind = initial ? initial.type || "text" : "text";
  const [value, setValue] = useState(initialValue);
  // A new kind starts empty: the old value may not fit it.
  const changeKind = (k) => {
    setKind(k);
    setValue(k === startKind ? initialValue : undefined);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // An edited value keeps its name, so bots that use it keep working.
  const name = initial ? initial.name : nameOf(label);
  const problem = initial ? null : nameProblem(name, taken);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const e = await onSave(
        declarationOf({ label, kind, about, required }, name, initial),
        { kindChanged: !!initial && startKind !== kind, value },
      );
      if (e) setError(e);
    } catch (e) {
      setError((e && e.message) || "It wasn't saved.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="flex flex-col gap-3 p-3 rounded-lg border dr-role-hairline"
      data-testid="shared-value-form"
    >
      <Field label="Name">
        <InputText
          ariaLabel="Name"
          value={label}
          placeholder="e.g. Email account"
          onChange={setLabel}
        />
      </Field>
      <Field label="Kind">
        <SelectInput
          ariaLabel="Kind"
          value={kind}
          options={kindOptions(initial ? initial.type || "text" : "text")}
          onChange={changeKind}
        />
      </Field>
      <Field
        label="Value"
        hint="Bots get this when they run. You can change it later."
      >
        <ValueInput
          kind={kind}
          value={value}
          onChange={setValue}
          label={label.trim() || "Value"}
        />
      </Field>
      <Field
        label="What it's for"
        hint="Shown to whoever installs this team, so they know what to fill in."
      >
        <InputText
          ariaLabel="What it's for"
          value={about}
          placeholder="e.g. The inbox the bots read and summarize"
          onChange={setAbout}
        />
      </Field>
      <Checkbox
        label="Required: the team can't run without it"
        checked={required}
        onChange={() => setRequired(!required)}
      />
      <span className={`text-sm ${t.muted}`} data-testid="shared-value-name">
        {name ? `Bots use it as {${name}}.` : "Bots use it by its name."}
      </span>
      {problem || error ? (
        <span className={`text-sm ${status.error.text}`}>
          {problem || error}
        </span>
      ) : null}
      <div className="flex flex-row justify-end gap-2">
        <Button3 title="Cancel" onClick={onCancel} />
        <Button
          title={initial ? "Save" : "Add"}
          disabled={!name || !!problem || busy}
          onClick={save}
        />
      </div>
    </div>
  );
};

export default SharedValueForm;
