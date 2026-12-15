/**
 * TeamSettingsChips — the Team board's look for TeamSettingsForm
 * (Dashboard settings › Team › Shared values, DASH-334): a table setting
 * as chips, and Choose… as a Button2.
 */
import React, { useState } from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Checkbox,
  InputText,
  StatusBadge,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/** Choose… beside a folder: a Button2 on the Team board, else a Button3. */
export const ChooseButton = ({ board = false, ...props }) =>
  board ? (
    <Button2 title="Choose…" {...props} />
  ) : (
    <Button3 title="Choose…" size="sm" {...props} />
  );

/**
 * A table setting as chips (DASH-334, the Team board's Repos): each row's
 * key as a chip with its remove, then Add. A chip opens its row's fields
 * (the key and every column) under the chips, so nothing a row holds is
 * out of reach; the value saved is the same rows as TableSetting's.
 */
export const ChipTableSetting = ({
  setting: s,
  rows = [],
  hint = null,
  empty = false,
  emptyText = "",
  title = null,
  disabled = false,
  onChange,
}) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const [open, setOpen] = useState(null); // the row index whose fields show
  const cols = Array.isArray(s.columns) ? s.columns : [];
  // A list (no columns, DASH-334): each item is just its text, so a chip
  // opens nothing; Add gives a box for the new item's text.
  const isList = !cols.length;
  const label = s.label || s.name;
  const set = (i, name, v) =>
    onChange &&
    onChange(rows.map((r, j) => (j === i ? { ...r, [name]: v } : r)));
  const row = open !== null && open < rows.length ? rows[open] : null;
  return (
    <div className="flex flex-col gap-2" data-testid={`team-setting-${s.name}`}>
      {title || <span className="text-sm font-medium">{label}</span>}
      <div className="flex flex-row flex-wrap items-center gap-2">
        {rows.map((r, i) => {
          const name = r.key || `Row ${i + 1}`;
          return (
            <span
              key={i}
              className="inline-flex items-center gap-1"
              data-testid={`team-setting-${s.name}-chip`}
            >
              {isList ? (
                <StatusBadge dot={false} state="neutral">
                  {name}
                </StatusBadge>
              ) : (
                <button
                  type="button"
                  aria-label={`Change ${name}`}
                  aria-pressed={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <StatusBadge dot={false} state="neutral">
                    {name}
                  </StatusBadge>
                </button>
              )}
              <ButtonIcon3
                icon="xmark"
                size="sm"
                ariaLabel={`Remove ${name}`}
                disabled={disabled}
                onClick={() => {
                  setOpen(null);
                  onChange && onChange(rows.filter((_r, j) => j !== i));
                }}
              />
            </span>
          );
        })}
        <Button3
          size="sm"
          title="Add"
          ariaLabel={`Add to ${label}`}
          disabled={disabled}
          onClick={() => {
            onChange && onChange([...rows, { key: "" }]);
            setOpen(rows.length);
          }}
        />
      </div>
      {row && isList ? (
        <InputText
          ariaLabel={`New item in ${label}`}
          value={row.key || ""}
          placeholder="Type the item, e.g. support@acme.com"
          disabled={disabled}
          onChange={(v) => set(open, "key", v)}
          onBlur={() => {
            // Left empty: no item.
            if (!String(row.key || "").trim()) {
              const at = open;
              setOpen(null);
              onChange && onChange(rows.filter((_r, j) => j !== at));
            }
          }}
          onKeyDown={(e) => {
            if (e && e.key === "Enter") setOpen(null);
          }}
        />
      ) : row ? (
        <div
          className="flex flex-col gap-2"
          data-testid={`team-setting-${s.name}-row`}
        >
          <InputText
            ariaLabel={`${label} row ${open + 1} key`}
            value={row.key || ""}
            placeholder="Its key, e.g. dash-core"
            disabled={disabled}
            onChange={(v) => set(open, "key", v)}
          />
          {cols.map((c) =>
            c.type === "boolean" ? (
              <Checkbox
                key={c.name}
                label={c.label || c.name}
                checked={!!row[c.name]}
                disabled={disabled}
                onChange={(on) => set(open, c.name, !!on)}
              />
            ) : (
              <div key={c.name} className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{c.label || c.name}</span>
                <InputText
                  ariaLabel={`${label} row ${open + 1} ${c.label || c.name}`}
                  value={
                    row[c.name] === undefined || row[c.name] === null
                      ? ""
                      : String(row[c.name])
                  }
                  disabled={disabled}
                  onChange={(v) => set(open, c.name, v)}
                />
              </div>
            ),
          )}
        </div>
      ) : null}
      {hint ? <span className={`text-xs ${muted}`}>{hint}</span> : null}
      {empty ? (
        <span className={`text-xs ${status.warning.text}`}>{emptyText}</span>
      ) : null}
    </div>
  );
};
