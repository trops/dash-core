import { useContext, useEffect, useState } from "react";
import { SelectInput, deepCopy } from "@trops/dash-react";
import deepEqual from "deep-equal";
import { AppContext } from "../../../../../Context";
import { ComponentManager } from "../../../../../ComponentManager";
import { replaceItemInLayout } from "../../../../../utils/layout";
import {
  canUseProvider,
  getUserConfigurableProviders,
} from "../../../../../utils/providerUtils";
import { connectionOption } from "../../../../../utils/connectionFit";
import { sharedConnection } from "../../../../../utils/providerResolution";
import {
  ConnectionNote,
  NeededConnector,
} from "../../../../Connections/ConnectionNote";
import { providerLabel } from "../../../../Create/planChecklist";
import { emptyProviderOption } from "./emptyProviderOption";

/**
 * PanelEditItemProviders
 *
 * Provider editing for a single widget instance. Renders a row per
 * user-configurable provider declared by the widget's `.dash.js`
 * config, with a picker listing the user's connections that can do what
 * the widget needs (canUseProvider).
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

  return (
    <div className="flex flex-col">
      <div className="space-y-3">
        {providerRequirements.map((req) => {
          const type = req.type;
          const current = selectedProviders[type] || "";
          const options = Object.entries(appProviders)
            .filter(([, p]) => canUseProvider(req, p))
            .map(([name, p]) => ({ name, ...p }));
          const isConfigured = !!current;
          // Picked before, but of a kind this widget can't use.
          const cantUse =
            !!appProviders[current] &&
            !canUseProvider(req, appProviders[current]);
          // Detect the global default for this type. If one exists,
          // the runtime resolution chain (widget → workspace → app
          // default → null, see useMcpProvider.js + providerResolution.js)
          // will use it even when no per-instance override is set —
          // so the user isn't actually missing anything.
          //
          // Without this fallback awareness the UI flagged every
          // widget with no per-instance pick as "REQUIRED" in red,
          // even though the widget worked fine at runtime via the
          // default. Three states now drive the styling instead of
          // two:
          //   - overridden: user explicitly picked a per-instance
          //     provider → neutral panel + "override" tag
          //   - using-default: per-instance empty but a global
          //     default exists → neutral panel + "using default
          //     <name>" hint
          //   - missing: per-instance empty AND no global default
          //     for this type → red panel + "REQUIRED" tag
          // What it uses with no pick: the dashboard's, the default, or
          // the only one that fits.
          const sharedName = sharedConnection({
            providerType: type,
            need: req,
            dashboard: workspaceSelected.serviceAccounts?.[req.service || type],
            appProviders,
            providersLoaded: appCtx?.providersLoaded,
          });
          const defaultOption = options.find((o) => o.name === sharedName);
          const isUsingDefault = !isConfigured && !!defaultOption;
          const isMissing = req.required && !isConfigured && !defaultOption;
          // resolvedName is what runtime will actually use — either
          // the per-instance override, or the global default if one
          // exists. Surfaced in the "using default" hint so the user
          // can see which provider is actually wired in without
          // opening Settings → Providers.
          const resolvedName = isConfigured
            ? current
            : isUsingDefault
              ? defaultOption.name
              : null;

          return (
            <div
              key={type}
              className={`rounded border px-3 py-2 ${
                isMissing
                  ? "bg-red-900 border-red-500"
                  : "bg-gray-800 border-gray-700"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`text-sm font-medium ${
                    isMissing ? "text-red-100" : "text-gray-100"
                  }`}
                >
                  {providerLabel(type)}
                </span>
                <span
                  className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded font-semibold ${
                    isMissing
                      ? "bg-red-600 text-white"
                      : req.required
                        ? "bg-indigo-800 text-indigo-100"
                        : "bg-gray-700 text-gray-300"
                  }`}
                >
                  {req.required ? "required" : "optional"}
                </span>
                {isUsingDefault && (
                  <span
                    className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded font-semibold bg-emerald-800 text-emerald-100"
                    title={`This widget has no pick of its own, so it uses "${resolvedName}".`}
                  >
                    using default
                  </span>
                )}
                {isConfigured && (
                  <span
                    className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded font-semibold bg-indigo-900 text-indigo-200"
                    title="This widget uses its own pick, not your default connection."
                  >
                    override
                  </span>
                )}
              </div>
              <NeededConnector need={req} />
              {req.description && (
                <div className="text-xs opacity-60 mt-1">{req.description}</div>
              )}
              {isUsingDefault && (
                <div className="mt-1 text-[11px] text-emerald-300">
                  {defaultOption.isDefaultForType
                    ? "Using your default"
                    : "Using"}
                  : <span className="font-mono">{resolvedName}</span>. Pick a
                  connection below to use another.
                </div>
              )}
              <div className="mt-2">
                <SelectInput
                  ariaLabel={`${providerLabel(type)} connection`}
                  size="sm"
                  singleLine
                  value={current}
                  onChange={(name) => handleProviderChange(type, name)}
                  options={[
                    {
                      value: "",
                      label: emptyProviderOption({
                        defaultName: defaultOption && defaultOption.name,
                        isDefault: !!defaultOption?.isDefaultForType,
                        required: req.required,
                      }),
                    },
                    ...(cantUse
                      ? [
                          {
                            value: current,
                            label: current,
                            description: "Doesn't work with this widget",
                          },
                        ]
                      : []),
                    ...options.map((opt) =>
                      connectionOption(
                        req,
                        opt,
                        `${opt.name}${opt.isDefaultForType ? "  (default)" : ""}`,
                      ),
                    ),
                  ]}
                />
                <div className="mt-2 empty:hidden">
                  <ConnectionNote
                    need={req}
                    name={resolvedName}
                    onAdded={(name) => handleProviderChange(type, name)}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PanelEditItemProviders;
