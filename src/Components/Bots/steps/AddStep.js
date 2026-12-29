import React, { useState } from "react";
import {
  Button2,
  Caption,
  Card,
  ListRow,
  SearchInput,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";

const has = (a, q) =>
  `${a.title} ${a.what} ${a.name}`.toLowerCase().includes(q);

const Group = ({ title, rows }) => {
  const { muted } = useConfigTokens();
  if (!rows.length) return null;
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={title}>
      <span className={`text-xs px-1 ${muted}`}>{title}</span>
      <Card variant="outline" padding="p-2">
        {rows.map((r) => (
          <ListRow
            key={r.key}
            title={r.title}
            meta={r.what || null}
            control={
              <Button2
                size="sm"
                title="Add"
                ariaLabel={`Add ${r.title}`}
                onClick={r.add}
              />
            }
          />
        ))}
      </Card>
    </div>
  );
};

/**
 * AddStep — what a connection can do (bot-teams TEAM-018 AC39): what only
 * looks, what changes something, then a command on this computer.
 *
 * @param {string} connection  "" for this computer only
 * @param {object[]|null} actions  null until they're known
 * @param {string|null} error  why they aren't
 * @param {(action|null) => void} onAdd  null: a command
 */
export const AddStep = ({
  connection,
  actions = null,
  error = null,
  onRetry,
  onAdd,
}) => {
  const { muted } = useConfigTokens();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = (actions || []).filter((a) => !q || has(a, q));
  const rows = (looks) =>
    found
      .filter((a) => !!a.looks === looks)
      .map((a) => ({
        key: a.name,
        title: a.title,
        what: a.what,
        add: () => onAdd(a),
      }));
  return (
    <div className="flex flex-col gap-4" data-testid="add-step">
      <span className={`text-sm ${muted}`}>
        {connection
          ? `What ${connection} can do. Pick one, then fill in its blanks.`
          : "This bot works on this computer only. Pick a connection under Works with to add what it can do."}
      </span>
      {connection ? (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Find something it can do, e.g. event"
        />
      ) : null}
      {connection && error ? (
        <div className="flex items-center gap-3" role="alert">
          <span className={`text-sm flex-1 min-w-0 ${muted}`}>{error}</span>
          <Button2 size="sm" title="Try again" onClick={onRetry} />
        </div>
      ) : connection && !actions ? (
        <Caption role="status">Looking at what it can do…</Caption>
      ) : null}
      <Group title="Only looks" rows={rows(true)} />
      <Group title="Changes something" rows={rows(false)} />
      {connection && actions && !found.length ? (
        <Caption>
          {q ? "Nothing it can do matches that." : "It can't do anything yet."}
        </Caption>
      ) : null}
      <Group
        title="On this computer"
        rows={[
          {
            key: "command",
            title: "Run a command",
            what: "One you already have, like npm test",
            add: () => onAdd(null),
          },
        ]}
      />
    </div>
  );
};

export default AddStep;
