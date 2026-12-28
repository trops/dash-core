import React, { useState } from "react";
import {
  Button2,
  Caption,
  Card,
  Field,
  ListRow,
  PanelHeader,
  SelectInput,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import { numberDuplicateLabels } from "../../../utils/numberDuplicateLabels";
import {
  accountOptions,
  botOptions,
  canPick,
  widgetOptions,
} from "./connections";
import { useConnectionSetup } from "../../Connections/connectionSetup";
import { ConnectAccount } from "./ConnectAccount";
import {
  ConnectionNote,
  NeededConnector,
} from "../../Connections/ConnectionNote";

// The ⓘ beside "Default for this dashboard" (John, 2026-12-20).
export const DASHBOARD_ACCOUNT_HELP =
  "Used by every widget and bot below that hasn't picked its own: the ones set to Dashboard default. Change it here and they all change. It's only for this dashboard.";

/**
 * Dashboard settings › Connections (DASH-335; screen map marks 33–37; was
 * Providers, DASH-289). The menu key stays `providers`.
 *
 * Left, **Services**: every service this dashboard's widgets and bots use
 * (a dot where one needs an account, or a bot won't run), with how many
 * use it. Right, the picked service: **+ Connect a <service> account** in
 * its header (opens the service's own setup on the page, ConnectAccount; a
 * service with no account yet takes the new one as the dashboard's),
 * **Default for this dashboard** (one account for everything here), then each
 * widget and each of the team's bots with its own pick ("Dashboard default
 * (trops)" until it picks another). A bot's picker also lists the LLM
 * connectors for the service; on an API key they show but can't be picked,
 * and a bot set to one says Won't run. Changes are staged and saved by the
 * window's footer.
 *
 * @param {Array} services  buildConnections()
 * @param {(type, name) => void} onAccount  Default for this dashboard
 * @param {(widgetId, type, name) => void} onPerWidget
 * @param {(botId, type, value) => void} onPerBot
 * @param {string} [initialType]  the type shown first (Settings ›
 *   Providers' Used by opens a dashboard at its service, DASH-342)
 */
export function ProvidersPage({
  initialType = null,
  services = [],
  onAccount,
  onPerWidget,
  onPerBot,
}) {
  const t = useDashTokens();
  const types = services.map((s) => s.type);
  const [picked, setPicked] = useState(initialType);
  // The service whose + Connect setup is open, if any.
  const [connecting, setConnecting] = useState(null);
  const hasOne = (t) => services.find((s) => s.type === t)?.dashboard;
  const setup = useConnectionSetup((t, name) => {
    if (!hasOne(t)) onAccount(t, name);
  });
  const type = types.includes(picked) ? picked : types[0] || null;

  if (!type) {
    return (
      <span className={`text-sm ${t.muted}`} data-testid="providers-empty">
        No widgets on this dashboard need a connection.
      </span>
    );
  }

  const svc = services.find((s) => s.type === type);
  const widgets = numberDuplicateLabels(svc.widgets, "label");
  // As the board draws them: a service under the one above it, each
  // widget and bot under a line, the picker 16px in.
  // pr-4: the › and the pickers stay off the column's edge (John,
  // 2026-12-20).
  const serviceRow = `rounded-none border-b pr-4 ${t.hairline}`;
  const userRow = `rounded-none border-t pr-4 ${t.hairline}`;

  // "Required" or "Won't run" beside a row's picker.
  const badge = (text) => (
    <StatusBadge dot={false} state="warning">
      {text}
    </StatusBadge>
  );

  // One of several of a service in a widget: "Inbox · Work".
  const rowTitle = (r) => {
    const name = r.label || r.component || "widget";
    return r.need && r.need.slot ? `${name} · ${r.need.slot}` : name;
  };
  const widgetRow = (r) => (
    <div key={`${r.widgetId}:${r.providerType}`} className="contents">
      <ListRow
        testId="provider-row"
        className={userRow}
        title={rowTitle(r)}
        meta="Widget"
        control={
          <div className="flex items-center gap-3">
            {r.needs ? badge("Required") : null}
            <SelectInput
              className="w-64"
              ariaLabel={`${rowTitle(r)} ${svc.label} account`}
              size="sm"
              singleLine
              value={r.value}
              onChange={(v) => onPerWidget(r.widgetId, r.providerType, v)}
              options={widgetOptions(svc, r)}
            />
          </div>
        }
      />
      {r.need ? (
        <div className="px-3 pb-3 empty:hidden flex flex-col gap-2">
          <NeededConnector need={r.need} />
          <ConnectionNote
            need={r.need}
            name={r.resolved}
            onAdded={(name) => onPerWidget(r.widgetId, r.providerType, name)}
          />
        </div>
      ) : null}
    </div>
  );

  const botRow = (r) => (
    <ListRow
      key={`bot:${r.id}`}
      testId="provider-bot-row"
      className={userRow}
      title={r.name}
      meta="Bot"
      control={
        <div className="flex items-center gap-3">
          {r.wontRun ? badge("Won't run") : r.needs ? badge("Required") : null}
          <SelectInput
            className="w-64"
            ariaLabel={`${r.name} ${svc.label} account`}
            size="sm"
            singleLine
            value={r.value}
            onChange={(v) => {
              if (canPick(svc, r, v)) onPerBot(r.id, type, v);
            }}
            options={botOptions(svc, r)}
          />
        </div>
      }
    />
  );

  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-clip"
      testId="providers-page"
    >
      <div className="grid grid-cols-5 items-start">
        <div
          className={`col-span-2 flex flex-col min-w-0 border-r ${t.hairline}`}
        >
          <PanelHeader title="Services" />
          {services.map((s) => (
            <ListRow
              key={s.type}
              testId={`provider-type-${s.type}`}
              className={serviceRow}
              selected={s.type === type}
              onClick={() => {
                setPicked(s.type);
                setConnecting(null);
              }}
              title={s.label}
              control={
                <div className="flex items-center gap-2">
                  {s.missing ? <StatusBadge compact state="warning" /> : null}
                  <Caption>{s.widgets.length + s.bots.length}</Caption>
                  <Caption aria-hidden="true">›</Caption>
                </div>
              }
            />
          ))}
        </div>
        <div
          className={`col-span-3 sticky top-0 flex flex-col min-w-0 -ml-px border-l ${t.hairline}`}
          data-testid="providers-detail"
        >
          <PanelHeader
            title={svc.label}
            actions={
              <Button2
                size="sm"
                title={`+ Connect ${/^[aeiou]/i.test(svc.label) ? "an" : "a"} ${svc.label} account`}
                onClick={() =>
                  svc.setup
                    ? setup.setUp({
                        type,
                        connector: svc.setup.id,
                        setup: svc.setup,
                      })
                    : setConnecting(type)
                }
              />
            }
          />
          <div className="p-4 flex flex-col gap-3">
            <Field
              label="Default for this dashboard"
              help={DASHBOARD_ACCOUNT_HELP}
            >
              <SelectInput
                ariaLabel={`${svc.label} account for this dashboard`}
                placeholder={
                  svc.accounts.length
                    ? "None: each widget and bot uses its own"
                    : `No ${svc.label} account yet`
                }
                value={svc.dashboard}
                onChange={(v) => onAccount(type, v)}
                options={accountOptions(svc)}
              />
            </Field>
            {connecting === type ? (
              <ConnectAccount
                key={type}
                svc={svc}
                onCancel={() => setConnecting(null)}
                onDone={(name) => {
                  // A service with no account takes it as the dashboard's.
                  if (!svc.dashboard) onAccount(type, name);
                  setConnecting(null);
                }}
              />
            ) : null}
          </div>
          {widgets.map(widgetRow)}
          {svc.bots.map(botRow)}
          {setup.window}
        </div>
      </div>
    </Card>
  );
}
