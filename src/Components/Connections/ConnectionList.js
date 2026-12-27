import React, { useEffect, useState } from "react";
import {
  Button,
  Button2,
  Caption,
  Card,
  EmptyState,
  FontAwesomeIcon,
  ListRow,
  SelectInput,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { OWN, connectionOption } from "../../utils/connectionFit";
import { cantSetUp, isHeldBack } from "../../utils/connectionRows";
import { providerLabel } from "../Create/planChecklist";
import { ConnectionNote } from "./ConnectionNote";
import { useConnectionSetup } from "./connectionSetup";

/** What a connection is, whatever the user named theirs. */
const idOf = (need, ways) => {
  if (need.connector === OWN) return "A server of your own";
  return need.named || need.connector || (ways.length ? ways[0].id : "");
};

const Id = ({ children }) => (
  <span className="font-mono text-xs break-all">{children}</span>
);

const chooseOptions = (row) => [
  { value: "", label: "Choose one" },
  ...row.options.map((o) => connectionOption(row.need, o)),
];

/** For a connection the widget doesn't name. */
export const CantLabel = () => <Caption>Can't be set up</Caption>;

/**
 * Rows in one box: name, ID, and on the right what `control` gives; `below`
 * gives what needs the full width (a picker in the narrow edit panel).
 */
export const ConnectionRows = ({ rows, ways, control, below = null }) => {
  const t = useDashTokens();
  return (
    <Card variant="outline" padding="p-0" className="overflow-clip">
      {rows.map((row, i) => {
        const { need } = row;
        const id = idOf(need, ways(need));
        return (
          <div
            key={need.type}
            data-testid="connection-row"
            className={i ? `border-t ${t.hairline}` : ""}
          >
            <ListRow
              size="lg"
              className="rounded-none pr-3"
              title={
                <span className="flex items-baseline gap-2">
                  {providerLabel(need.type)}
                  {need.required ? null : <Caption>Optional</Caption>}
                </span>
              }
              meta={
                id || need.description ? (
                  <span className="flex flex-col whitespace-normal">
                    {id ? <Id>{id}</Id> : null}
                    {need.description ? (
                      <span className="text-xs">{need.description}</span>
                    ) : null}
                  </span>
                ) : null
              }
              control={control(row)}
            />
            <div className="flex flex-col gap-2 px-3 pb-3 empty:hidden">
              {below ? below(row) : null}
              <ConnectionNote need={need} name={row.resolved} bare />
            </div>
          </div>
        );
      })}
    </Card>
  );
};

/** In the widget's place: what it uses, and the button for what's missing. */
const WidgetSetup = ({ rows, setup, onPick }) => {
  const ok = useStatusTokens().success.text;
  const t = useDashTokens();
  const pick = (row) => (
    <SelectInput
      className="w-44"
      ariaLabel={`${providerLabel(row.need.type)} connection`}
      size="sm"
      singleLine
      value=""
      onChange={(name) => name && onPick(row.need.type, name)}
      options={chooseOptions(row)}
    />
  );

  if (rows.length === 1) {
    const [row] = rows;
    const { need } = row;
    const name = providerLabel(need.type);
    const list = setup.ways(need);
    const id = idOf(need, list);
    return (
      <EmptyState
        icon={<FontAwesomeIcon icon="plug" className="h-6 w-6" />}
        title={`This widget uses ${name}`}
        description={id ? <Id>{id}</Id> : null}
      >
        <div className="flex flex-col items-center gap-3">
          {row.state === "setup" ? (
            <Button
              size="sm"
              title={`Set up ${name}`}
              onClick={() => setup.setUp(need)}
            />
          ) : (
            pick(row)
          )}
          <ConnectionNote need={need} bare />
        </div>
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-4">
      <span className={`text-sm ${t.muted}`}>
        {`This widget uses ${rows.length} connections`}
      </span>
      <ConnectionRows
        rows={rows}
        ways={setup.ways}
        control={(row) =>
          row.state === "ready" ? (
            <span
              className={`flex items-center gap-1.5 text-sm whitespace-nowrap ${ok}`}
            >
              <FontAwesomeIcon icon="check" className="h-3 w-3" />
              Ready
            </span>
          ) : row.state === "choose" ? (
            pick(row)
          ) : row.state === "unnamed" ? (
            <CantLabel />
          ) : (
            <Button
              size="sm"
              title="Set up"
              ariaLabel={`Set up ${providerLabel(row.need.type)}`}
              onClick={() => setup.setUp(row.need)}
            />
          )
        }
      />
    </div>
  );
};

/** It uses a connection without saying which: nothing the user can set up. */
const CantSetUp = ({ need, onChange }) => (
  <EmptyState
    icon={<FontAwesomeIcon icon="plug" className="h-6 w-6" />}
    title="This widget can't be set up"
    description={`It uses ${providerLabel(need.type)} but doesn't say which connection it was made for. Its author needs to update it.`}
  >
    {onChange ? (
      <Button2 size="sm" title="Change with AI" onClick={onChange} />
    ) : null}
  </EmptyState>
);

const SetupScreen = ({ rows, onPick, onBusy, onChange }) => {
  const setup = useConnectionSetup(onPick);
  useEffect(() => {
    onBusy(setup.busy);
  }, [onBusy, setup.busy]);
  const cant = cantSetUp(rows);
  return (
    <div
      className="w-full h-full overflow-auto"
      data-testid="widget-connections"
    >
      {cant ? (
        <CantSetUp need={cant.need} onChange={onChange} />
      ) : (
        <WidgetSetup rows={rows} setup={setup} onPick={onPick} />
      )}
      {setup.window}
    </div>
  );
};

/**
 * A widget, or its connections while a required one isn't set up or chosen
 * (mcp-providers PRD, "Setting up a widget's connections").
 *
 * @param {object[]} rows  connectionRows(...)
 * @param {(type: string, name: string) => void} onPick
 * @param {(() => void)|null} [onChange]  Change with AI, for a widget it can change
 */
export const ConnectionGate = ({ rows, onPick, onChange = null, children }) => {
  // The connect window has a last step after the connection is made: the
  // widget waits until it's closed.
  const [busy, setBusy] = useState(false);
  return isHeldBack(rows) || busy ? (
    <SetupScreen
      rows={rows}
      onPick={onPick}
      onBusy={setBusy}
      onChange={onChange}
    />
  ) : (
    children
  );
};
