import React, { useState } from "react";
import {
  Button3,
  ChatAvatar,
  Checkbox,
  InputText,
  SelectableCard,
} from "@trops/dash-react";
import { BotCharacter } from "../../Bots/BotCharacter";
import { initialsOf } from "../../Bots/TeamStrip";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { SettingsSection } from "../AppSettingsPage";

// Groups longer than this get a search box.
export const SEARCH_AFTER = 8;

/**
 * One kind of item (dashboards, bots…), A to Z in columns, with a checkbox per
 * item: ticked means this profile holds it. Bots are tiles with their
 * characters, like a dashboard's Team page (John, 2027-01-01). Each says which
 * other profiles hold it.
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
  const shown = items
    .filter((i) => (i.name || "").toLowerCase().includes(q))
    .sort((a, b) =>
      (a.name || "").localeCompare(b.name || "", undefined, {
        numeric: true,
        sensitivity: "base",
      }),
    );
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
      ) : !open ? null : title === "Bots" ? (
        <div
          className="grid gap-3"
          style={{
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
          }}
        >
          {shown.map((bot) => (
            <SelectableCard
              key={bot.id}
              icon={
                <BotCharacter bot={bot} size={48}>
                  <ChatAvatar className="h-12 w-12 rounded-full text-sm">
                    {initialsOf(bot)}
                  </ChatAvatar>
                </BotCharacter>
              }
              label={bot.name}
              description={
                bot.alsoIn && bot.alsoIn.length
                  ? `Also in ${bot.alsoIn.join(", ")}`
                  : null
              }
              selected={!!bot.inProfile}
              disabled={busyKey === String(bot.id)}
              onSelect={() => onToggle(bot, !bot.inProfile)}
            />
          ))}
        </div>
      ) : (
        <div
          className="grid gap-x-6 gap-y-2"
          style={{
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
          }}
        >
          {shown.map((item) => (
            <div
              key={String(item.id)}
              className="flex flex-col min-w-0"
              data-testid="profile-item"
            >
              <Checkbox
                label={item.name}
                checked={!!item.inProfile}
                disabled={busyKey === String(item.id)}
                onChange={(checked) => onToggle(item, checked)}
              />
              {item.alsoIn && item.alsoIn.length ? (
                <span
                  className={`text-xs truncate ${muted}`}
                  style={{ paddingLeft: 26 }}
                >
                  Also in {item.alsoIn.join(", ")}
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
