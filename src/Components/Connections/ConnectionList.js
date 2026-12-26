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
import { isHeldBack } from "../../utils/connectionRows";
import { providerLabel } from "../Create/planChecklist";
import { howOf } from "../Settings/connections/apps";
import { ConnectionNote } from "./ConnectionNote";
import { useConnectionSetup } from "./connectionSetup";

/** What a connection is, whatever the user named theirs. */
const idOf = (need, ways) => {
  if (need.connector === OWN) return "A server of your own";
  return need.named || need.connector || (ways.length === 1 ? ways[0].id : "");
};

const Id = ({ children }) => (
  <span className="font-mono text-xs break-all">{children}</span>
);

const chooseOptions = (row) => [
  { value: "", label: "Choose one" },
  ...row.options.map((o) => connectionOption(row.need, o)),
];

/** Rows in one box: name, ID, and on the right what `control` gives. */
export const ConnectionRows = ({ rows, ways, control }) => {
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
            <div className="px-3 pb-3 empty:hidden">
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
    if (row.state === "setup" && list.length > 1) {
      return (
        <div className="flex flex-col gap-2 p-4">
          <span className={`text-sm ${t.muted}`}>
            {`This widget uses ${name}, but doesn't say which connection. Pick one to set up:`}
          </span>
          <Card variant="outline" padding="p-0" className="overflow-clip">
            {list.map((way, i) => (
              <div
                key={way.via}
                data-testid="connection-way"
                className={i ? `border-t ${t.hairline}` : ""}
              >
                <ListRow
                  size="lg"
                  className="rounded-none pr-3"
                  title={way.via === "mcp" ? `${name} MCP` : name}
                  // Its address is the user's own: how it connects instead.
                  meta={way.id ? <Id>{way.id}</Id> : howOf(way.app.mcp)}
                  control={
                    <Button2
                      size="sm"
                      title="Set up"
                      ariaLabel={`Set up ${way.id || `${name} MCP`}`}
                      onClick={() => setup.setUp(need, way)}
                    />
                  }
                />
              </div>
            ))}
          </Card>
          <ConnectionNote need={need} bare />
        </div>
      );
    }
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

const SetupScreen = ({ rows, onPick, onBusy }) => {
  const setup = useConnectionSetup(onPick);
  useEffect(() => {
    onBusy(setup.busy);
  }, [onBusy, setup.busy]);
  return (
    <div
      className="w-full h-full overflow-auto"
      data-testid="widget-connections"
    >
      <WidgetSetup rows={rows} setup={setup} onPick={onPick} />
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
 */
export const ConnectionGate = ({ rows, onPick, children }) => {
  // The connect window has a last step after the connection is made: the
  // widget waits until it's closed.
  const [busy, setBusy] = useState(false);
  return isHeldBack(rows) || busy ? (
    <SetupScreen rows={rows} onPick={onPick} onBusy={setBusy} />
  ) : (
    children
  );
};
