import React, { useState } from "react";
import {
  Caption,
  Card,
  Field,
  ListRow,
  PanelHeader,
  SelectInput,
  StatusBadge,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { numberDuplicateLabels } from "../../../utils/numberDuplicateLabels";
import { emptyProviderOption } from "../../Layout/Builder/Modal/Panel/emptyProviderOption";
import { SELECT_PAD } from "../../Bots/SettingsPages/parts";

const optionsOf = (list) =>
  list.map((opt) => ({
    value: opt.name,
    label: `${opt.name}${opt.isDefaultForType ? " (default)" : ""}`,
  }));

/**
 * Dashboard settings › Providers (DASH-289): the provider types on this
 * dashboard on the left (a dot where a widget still needs one), the picked
 * type on the right: one provider for all its widgets, then each widget's
 * own. Changes are staged (onBulk / onPerWidget) and saved by the footer.
 *
 * @param {Map<string, Array>} grouped  providerType → binding rows
 * @param {Map<string, Array<{name, isDefaultForType}>>} providersByType
 * @param {(type, name) => void} onBulk
 * @param {(widgetId, type, name) => void} onPerWidget
 * @param {string} [initialType]  the type shown first (Settings ›
 *   Providers' Used by opens a dashboard at its service, DASH-342)
 */
export function ProvidersPage({
  initialType = null,
  grouped,
  providersByType,
  onBulk,
  onPerWidget,
}) {
  const t = useDashTokens();
  const status = useStatusTokens();
  const types = Array.from(grouped.keys());
  const [picked, setPicked] = useState(initialType);
  const type = types.includes(picked) ? picked : types[0] || null;

  if (!type) {
    return (
      <span className={`text-sm ${t.muted}`} data-testid="providers-empty">
        No widgets on this dashboard need a provider.
      </span>
    );
  }

  const rows = numberDuplicateLabels(grouped.get(type) || [], "label");
  const options = providersByType.get(type) || [];
  const allSame =
    rows.length > 0 &&
    rows.every((r) => r.resolvedProviderName === rows[0].resolvedProviderName);
  const allValue = allSame ? rows[0].resolvedProviderName || "" : "";
  const defaultName = (options.find((o) => o.isDefaultForType) || {}).name;
  const row = `rounded-none pl-3.5 pr-3.5 py-0.5 border-b ${t.hairline}`;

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
          <PanelHeader title="Provider types" className="py-3" />
          {types.map((ty) => {
            const list = grouped.get(ty) || [];
            const missing = list.filter(
              (r) => r.required && !r.resolvedProviderName,
            ).length;
            return (
              <ListRow
                key={ty}
                testId={`provider-type-${ty}`}
                className={row}
                selected={ty === type}
                onClick={() => setPicked(ty)}
                title={ty}
                control={
                  <div className="flex items-center gap-2.5">
                    {missing > 0 ? (
                      <StatusBadge compact state="warning" />
                    ) : null}
                    <Caption>{list.length}</Caption>
                    <Caption aria-hidden="true">›</Caption>
                  </div>
                }
              />
            );
          })}
        </div>
        <div
          className={`col-span-3 sticky top-0 flex flex-col min-w-0 -ml-px border-l ${t.hairline}`}
          data-testid="providers-detail"
        >
          <PanelHeader title={`${type} provider`} className="py-3" />
          <div className={`px-3.5 py-3 border-b ${t.hairline}`}>
            <Field label="Every widget">
              <SelectInput
                ariaLabel={`Provider for every ${type} widget`}
                padding={SELECT_PAD}
                value={allValue}
                onChange={(v) => onBulk(type, v)}
                options={[
                  { value: "", label: "Pick one for all" },
                  ...optionsOf(options),
                ]}
              />
            </Field>
          </div>
          {rows.map((r) => {
            const needs = !!r.required && !r.resolvedProviderName;
            return (
              <ListRow
                key={`${r.widgetId}:${r.providerType}`}
                testId="provider-row"
                className={row}
                title={r.label || r.component || "widget"}
                control={
                  <div className="flex items-center gap-2.5">
                    {needs ? (
                      <span
                        className={`flex items-center gap-1.5 text-sm ${status.warning.text}`}
                      >
                        <StatusBadge compact state="warning" />
                        Required
                      </span>
                    ) : null}
                    <SelectInput
                      className="w-64"
                      ariaLabel={`${r.label || r.component} provider`}
                      size="sm"
                      value={r.resolvedProviderName || ""}
                      onChange={(v) => onPerWidget(r.widgetId, type, v)}
                      options={[
                        {
                          value: "",
                          label: emptyProviderOption({
                            defaultName,
                            required: !!r.required,
                          }),
                        },
                        ...optionsOf(options),
                      ]}
                    />
                  </div>
                }
              />
            );
          })}
        </div>
      </div>
    </Card>
  );
}
