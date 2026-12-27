import { useContext, useEffect, useState } from "react";
import { Button, SelectInput, deepCopy } from "@trops/dash-react";
import deepEqual from "deep-equal";
import { AppContext } from "../../../../../Context/App/AppContext";
import { ComponentManager } from "../../../../../ComponentManager";
import { replaceItemInLayout } from "../../../../../utils/layout";
import {
  canUseProvider,
  getUserConfigurableProviders,
} from "../../../../../utils/providerUtils";
import { connectionOption } from "../../../../../utils/connectionFit";
import { sharedConnection } from "../../../../../utils/providerResolution";
import {
  CantLabel,
  ConnectionRows,
} from "../../../../Connections/ConnectionList";
import { useConnectionSetup } from "../../../../Connections/connectionSetup";
import { connectionRows } from "../../../../../utils/connectionRows";
import { providerLabel } from "../../../../Create/planChecklist";
import { emptyProviderOption } from "./emptyProviderOption";

/**
 * PanelEditItemProviders
 *
 * Provider editing for a single widget instance. Renders a row per
 * connection the widget declares, with a picker listing the user's that can
 * do what it needs (canUseProvider), or Set up when there are none.
 *
 * This replaces the inline provider dropdowns that used to live in
 * the widget card header's overflow menu — pulling them into the
 * config modal gives more space for labels, instructions, and
 * future per-provider editing UX (credentials inspection, test-
 * connection buttons, etc.) without crowding the dashboard header.
 */
export const PanelEditItemProviders = ({
  workspace,
  onUpdate,
  item = null,
}) => {
  const appCtx = useContext(AppContext);
  const appProviders = appCtx?.providers || {};

  const [itemSelected, setItemSelected] = useState(item);
  const [workspaceSelected, setWorkspaceSelected] = useState(workspace);

  useEffect(() => {
    if (!deepEqual(item, itemSelected)) setItemSelected(() => item);
    if (!deepEqual(workspace, workspaceSelected))
      setWorkspaceSelected(() => workspace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, item]);

  const setup = useConnectionSetup((type, name) =>
    handleProviderChange(type, name),
  );

  if (!itemSelected || !workspaceSelected) return null;

  const widgetConfig = ComponentManager.config(
    itemSelected.component,
    itemSelected,
  );

  const declaredProviders = Array.isArray(widgetConfig?.providers)
    ? widgetConfig.providers
    : Array.isArray(itemSelected?.providers)
      ? itemSelected.providers
      : [];
  const providerRequirements = getUserConfigurableProviders(declaredProviders);

  const selectedProviders = itemSelected.selectedProviders || {};
  const sharedFor = (need) =>
    sharedConnection({
      providerType: need.type,
      need,
      dashboard: workspaceSelected.serviceAccounts?.[need.service || need.type],
      appProviders,
      providersLoaded: appCtx?.providersLoaded,
    });

  function handleProviderChange(providerType, providerName) {
    const updatedItem = deepCopy(itemSelected);
    const nextProviders = { ...(updatedItem.selectedProviders || {}) };
    if (providerName) {
      nextProviders[providerType] = providerName;
    } else {
      delete nextProviders[providerType];
    }
    updatedItem.selectedProviders = nextProviders;

    const updatedWorkspace = deepCopy(workspaceSelected);
    updatedWorkspace.layout = replaceItemInLayout(
      updatedWorkspace.layout,
      updatedItem.id,
      updatedItem,
    );

    // Write through to layer 2 (workspace.selectedProviders[widgetId])
    // so the bulk-edit modal — which reads via resolveProviderName,
    // which falls back from layer 1 to layer 2 — sees the change. If
    // we only write layer 1, an unset here clears layer 1 but leaves
    // a stale layer-2 value, and the bulk modal renders the OLD
    // provider as still set (resolveProviderName falls through empty
    // layer 1 to find layer 2). Matches the canonical-key chain
    // `applyBulkProviderBindings` uses on the bulk path.
    const widgetId =
      updatedItem.uuidString || updatedItem.uuid || updatedItem.id;
    if (widgetId != null) {
      const wsKey = String(widgetId);
      const nextSelectedProviders = {
        ...(updatedWorkspace.selectedProviders || {}),
      };
      const prevForWidget = nextSelectedProviders[wsKey]
        ? { ...nextSelectedProviders[wsKey] }
        : {};
      if (providerName) {
        prevForWidget[providerType] = providerName;
      } else {
        delete prevForWidget[providerType];
      }
      if (Object.keys(prevForWidget).length === 0) {
        delete nextSelectedProviders[wsKey];
      } else {
        nextSelectedProviders[wsKey] = prevForWidget;
      }
      updatedWorkspace.selectedProviders = nextSelectedProviders;
    }

    setItemSelected(() => updatedItem);
    setWorkspaceSelected(() => updatedWorkspace);
    onUpdate(updatedItem, updatedWorkspace);
  }

  // The widget panel says when a widget uses no connections (consolidation
  // Phase 3P); this is the list itself, under the panel's "Connections".
  if (providerRequirements.length === 0) return null;

  const rows = connectionRows(
    declaredProviders,
    (type, need) => {
      const picked = selectedProviders[type];
      if (picked) return appProviders[picked] ? picked : null;
      return sharedFor(need);
    },
    appProviders,
  );

  const pickedFor = (need) =>
    appProviders[selectedProviders[need.type]]
      ? selectedProviders[need.type]
      : "";
  const canPick = (row) =>
    !!pickedFor(row.need) || !["unnamed", "setup"].includes(row.state);

  const control = (row) => {
    const { need } = row;
    if (canPick(row)) return null;
    if (row.state === "unnamed") return <CantLabel />;
    if (row.state === "setup") {
      return (
        <Button
          size="sm"
          title="Set up"
          ariaLabel={`Set up ${providerLabel(need.type)}`}
          onClick={() => setup.setUp(need)}
        />
      );
    }
    return null;
  };

  const picker = (row) => {
    if (!canPick(row)) return null;
    const { need, options } = row;
    const current = pickedFor(need);
    // What it uses with no pick: the dashboard's, the default, or the only
    // one that fits.
    const shared = options.find((o) => o.name === sharedFor(need));
    const none = shared
      ? emptyProviderOption({
          defaultName: shared.name,
          isDefault: !!shared.isDefaultForType,
        })
      : current && !need.required
        ? "None"
        : "Choose one";
    // Picked before, but of a kind this widget can't use.
    const cantUse = current && !canUseProvider(need, appProviders[current]);
    return (
      <SelectInput
        className="w-full"
        ariaLabel={`${providerLabel(need.type)} connection`}
        size="sm"
        singleLine
        value={current}
        onChange={(name) => handleProviderChange(need.type, name)}
        options={[
          { value: "", label: none },
          ...(cantUse
            ? [
                {
                  value: current,
                  label: current,
                  description: "Doesn't work with this widget",
                },
              ]
            : []),
          ...options.map((o) =>
            connectionOption(
              need,
              o,
              `${o.name}${o.isDefaultForType ? "  (default)" : ""}`,
            ),
          ),
        ]}
      />
    );
  };

  return (
    <>
      <ConnectionRows
        rows={rows}
        ways={setup.ways}
        control={control}
        below={picker}
      />
      {setup.window}
    </>
  );
};

export default PanelEditItemProviders;
