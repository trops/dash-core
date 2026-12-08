import React, { useState } from "react";
import { Button3, Checkbox, InputText } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { SettingsSection } from "../AppSettingsPage";

// Groups longer than this get a search box.
export const SEARCH_AFTER = 8;

/**
 * One kind of item (dashboards, bots…) with a checkbox per item: ticked
 * means this profile holds it. Each row says which other profiles hold it.
 */
export const ContentsGroup = ({
  title,
  items,
  onToggle,
  onTickAll,
  busyKey,
  startOpen = true,
}) => {
  const { muted } = useConfigTokens();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(startOpen);
  const q = query.trim().toLowerCase();
  const shown = q
    ? items.filter((i) => (i.name || "").toLowerCase().includes(q))
    : items;
  const held = items.filter((i) => i.inProfile).length;
  return (
    <SettingsSection
      title={title}
      testId={`profile-group-${title.toLowerCase()}`}
      action={
        <div className="flex flex-row items-center gap-2 flex-shrink-0">
          <span className={`text-sm whitespace-nowrap ${muted}`}>
            {held} of {items.length}
          </span>
          {open && items.length && held < items.length ? (
            <Button3 title="Tick all" size="sm" onClick={onTickAll} />
          ) : null}
          {items.length ? (
            <Button3
              title={open ? "Hide" : "Show"}
              size="sm"
              ariaLabel={`${open ? "Hide" : "Show"} ${title.toLowerCase()}`}
              onClick={() => setOpen(!open)}
            />
          ) : null}
        </div>
      }
    >
      {!open ? null : items.length > SEARCH_AFTER ? (
        <InputText
          value={query}
          onChange={setQuery}
          placeholder={`Search ${title.toLowerCase()}`}
          ariaLabel={`Search ${title.toLowerCase()}`}
        />
      ) : null}
      {items.length === 0 ? (
        <span className={`text-sm ${muted}`}>None on this computer yet.</span>
      ) : !open ? null : (
        <div className="flex flex-col gap-2">
          {shown.map((item) => (
            <div
              key={String(item.id)}
              className="flex flex-row items-center gap-3 min-w-0"
            >
              <Checkbox
                label={item.name}
                checked={!!item.inProfile}
                disabled={busyKey === String(item.id)}
                onChange={(checked) => onToggle(item, checked)}
              />
              {item.alsoIn && item.alsoIn.length ? (
                <span className={`text-sm truncate ${muted}`}>
                  · also in {item.alsoIn.join(", ")}
                </span>
              ) : null}
            </div>
          ))}
          {shown.length === 0 ? (
            <span className={`text-sm ${muted}`}>No matches.</span>
          ) : null}
        </div>
      )}
    </SettingsSection>
  );
};
