import React, { useState, useEffect, useContext, useMemo, useRef } from "react";
import {
  FontAwesomeIcon,
  Button,
  Button3,
  Caption,
  Icon2,
  InputText,
  FormLabel,
  ListRow,
  SearchInput,
  SubHeading,
  SubHeading3,
  Stepper,
  Tag,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import {
  deriveFormFields,
  buildMcpConfigFromOverrides,
  envMappingToRows,
  headerTemplateToRows,
  isBuiltinMcpConfig,
} from "../../../utils/mcpUtils";
import { CustomMcpServerForm } from "./CustomMcpServerForm";
import {
  ProviderSettingField,
  validateSettingField,
  hasSettingValue,
} from "./ProviderSettingField";
import { ToolSelector } from "./ToolSelector";
import { resolveIcon } from "../../../utils/resolveIcon";
import { AdvancedMcpConfig } from "../../Provider/AdvancedMcpConfig";

/**
 * Icon mapping for catalog entries.
 */
const getIconForServer = (server) => {
  const iconMap = {
    github: "code-branch",
    slack: "comments",
    notion: "book",
    "brave-search": "search",
    filesystem: "folder",
    postgres: "database",
    linear: "clipboard-list",
    memory: "brain",
    "google-drive": "hard-drive",
    gmail: "envelope",
    "google-calendar": "calendar-days",
    algolia: "magnifying-glass-plus",
  };
  return resolveIcon(iconMap[server.id] || server.icon || "server");
};

/**
 * McpCatalogDetail
 *
 * Inline catalog browser + configuration form rendered in the detail column.
 * Replaces the previous full-window McpServerPicker modal.
 *
 * Stage 1: Searchable grid of available MCP servers from the catalog.
 * Stage 2: Configuration form for the selected server (name, credentials, test, save).
 *
 * @param {Function} onSave - (providerName, providerType, credentials, mcpConfig) => void
 * @param {Function} onCancel - Called when the user cancels (returns to empty state)
 */
export const McpCatalogDetail = ({
  onSave,
  onCancel,
  // Optional: pre-select a catalog entry by id (the entry's `id`
  // field, e.g. "filesystem" or "slack"). Used by the cross-modal
  // "Add new <type>" CTA from the Widget Builder so the user lands
  // directly on the credentials form for the type they picked,
  // instead of having to find it in the catalog grid.
  initialSelectedId = null,
  // Optional: ← Back affordance. Wired by ProvidersSection only when
  // the user reached this screen via the NewProviderPicker class chooser
  // (so the deep-link / list-edit entry paths don't get a button that
  // has no chooser to return to). Internal stage 1 → stage 2 navigation
  // continues to use the local handleBack.
  onBack = null,
  // Optional: open the custom-server form pre-filled — a community server a
  // team lead suggested (bot-capabilities CAP-005):
  // { name, mcpConfig, credentialSchema, warning }.
  initialCustom = null,
  // Opened at one server from its tile: Back leaves, with no list behind it.
  leaveOnBack = false,
}) => {
  const appContext = useContext(AppContext);
  const dashApi = appContext?.dashApi;
  // Used once: going back to the catalog and choosing "custom" again starts
  // a blank form.
  const [customPrefill, setCustomPrefill] = useState(initialCustom);

  const [catalog, setCatalog] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedServer, setSelectedServer] = useState(null);
  const [isConfiguring, setIsConfiguring] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [isCustom, setIsCustom] = useState(!!initialCustom);
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [authResult, setAuthResult] = useState(null);
  const [selectedTools, setSelectedTools] = useState(null);
  const [wizardStep, setWizardStep] = useState(0);

  // Configuration form state
  const [providerName, setProviderName] = useState("");
  const [credentialData, setCredentialData] = useState({});
  const [formErrors, setFormErrors] = useState({});

  // Advanced config row state
  const [envMappingRows, setEnvMappingRows] = useState([]);
  const [headerRows, setHeaderRows] = useState([]);
  const rowIdRef = useRef(0);
  const nextRowId = () => `cat_${++rowIdRef.current}`;

  // Compute effective mcpConfig from catalog base + advanced overrides
  const effectiveMcpConfig = useMemo(() => {
    if (!selectedServer?.mcpConfig) return {};
    return buildMcpConfigFromOverrides(
      selectedServer.mcpConfig,
      envMappingRows,
      headerRows,
    );
  }, [selectedServer, envMappingRows, headerRows]);

  // Built-in providers (e.g. Web Fetch) run inside Dash: no command or URL.
  const isBuiltin = isBuiltinMcpConfig(selectedServer?.mcpConfig);
  // A connected account (DASH-351): no command, URL or env to map either.
  const isConnector = selectedServer?.mcpConfig?.transport === "openconnector";

  // Derive form fields from effectiveMcpConfig + credentialSchema
  const formFields = useMemo(() => {
    if (!selectedServer) return [];
    return deriveFormFields(
      effectiveMcpConfig,
      selectedServer.credentialSchema || {},
    );
  }, [selectedServer, effectiveMcpConfig]);

  // Load catalog on mount. Merges the built-in catalog (already-bundled
  // MCP servers) with the curated known-external allow-list so the user
  // sees everything in one place. Known-external entries are tagged
  // with `_external: true` so the UI can mark them visually.
  useEffect(() => {
    if (!dashApi || catalog.length > 0) return;
    setIsLoadingCatalog(true);
    let pending = 2;
    let merged = [];
    const finish = () => {
      if (--pending === 0) {
        setCatalog(merged);
        setIsLoadingCatalog(false);
      }
    };
    dashApi.mcpGetCatalog(
      (_event, result) => {
        // The apps are on Connections' own grid, not here.
        const servers = (result.catalog || []).filter(
          (s) => s.mcpConfig?.transport !== "openconnector",
        );
        const builtIn = servers.map((s) => ({ ...s, _external: false }));
        merged = merged.concat(builtIn);
        finish();
      },
      (_event, err) => {
        console.error(
          "[McpCatalogDetail] Error loading built-in catalog:",
          err,
        );
        finish();
      },
    );
    if (typeof dashApi.mcpGetKnownExternalCatalog === "function") {
      dashApi.mcpGetKnownExternalCatalog(
        (_event, result) => {
          const external = (result.servers || []).map((s) => ({
            ...s,
            _external: true,
          }));
          merged = merged.concat(external);
          finish();
        },
        (_event, err) => {
          console.warn(
            "[McpCatalogDetail] Error loading known-external catalog:",
            err,
          );
          finish();
        },
      );
    } else {
      // Older dashApi without known-external support — skip cleanly.
      finish();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashApi]);

  // Pre-select a catalog entry when initialSelectedId is provided
  // (used by the cross-modal "Add new <type>" CTA from the Widget
  // Builder). Fires once the catalog finishes loading; if no entry
  // matches the id (e.g. type isn't in the catalog), silently no-ops
  // and the user lands on the catalog grid to pick manually.
  useEffect(() => {
    if (!initialSelectedId || selectedServer || catalog.length === 0) return;
    const match = catalog.find((s) => s && s.id === initialSelectedId);
    if (match) {
      // Same as clicking the card: select it AND open its configuration
      // (setting the server alone left the grid showing).
      handleSelectServer(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, initialSelectedId]);

  // Filter catalog by search, then sort alphabetically by display name.
  // Built-in and known-external entries are interleaved alphabetically —
  // the per-card "external" badge keeps the source obvious without
  // needing a separate group header.
  const filteredCatalog = catalog
    .filter((server) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        server.name.toLowerCase().includes(q) ||
        server.description.toLowerCase().includes(q) ||
        (server.tags || []).some((tag) => tag.toLowerCase().includes(q))
      );
    })
    .slice()
    .sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""), undefined, {
        sensitivity: "base",
      }),
    );

  // Dynamic wizard steps based on whether auth is needed
  const hasAuth = !!selectedServer?.authCommand;
  const wizardSteps = hasAuth
    ? ["configure", "authorize", "testTools"]
    : ["configure", "testTools"];
  const totalSteps = wizardSteps.length;
  const currentStepType = wizardSteps[wizardStep];

  // Wizard step navigation with validation gates
  const handleWizardStepChange = (newStep) => {
    if (newStep < wizardStep) {
      setWizardStep(newStep);
      return;
    }
    if (currentStepType === "configure" && newStep > wizardStep) {
      if (!validateForm()) return;
    }
    if (currentStepType === "authorize" && newStep > wizardStep) {
      if (!authResult?.success) return;
    }
    setWizardStep(newStep);
  };

  // Handle server selection -> show configuration form
  const handleSelectServer = (server) => {
    setSelectedServer(server);
    setIsConfiguring(true);
    setTestResult(null);
    setAuthResult(null);
    setProviderName(server.name);
    setCredentialData({});
    setFormErrors({});
    setWizardStep(0);
    setEnvMappingRows(
      envMappingToRows(server.mcpConfig?.envMapping, nextRowId),
    );
    setHeaderRows(
      headerTemplateToRows(server.mcpConfig?.headerTemplate, nextRowId),
    );
  };

  // Handle credential field changes
  const handleCredentialChange = (fieldName, value) => {
    setCredentialData((prev) => ({ ...prev, [fieldName]: value }));
    if (formErrors[fieldName] && hasSettingValue(value)) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      });
    }
  };

  // Validate the configuration form
  const validateForm = () => {
    const errors = {};
    if (!providerName?.trim()) {
      errors.providerName = "Connection name is required";
    }
    formFields.forEach((field) => {
      const error = validateSettingField(field, credentialData[field.key]);
      if (error) errors[field.key] = error;
    });
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Handle "Test Connection"
  const handleTestConnection = () => {
    if (!dashApi || !selectedServer) return;

    setIsTesting(true);
    setTestResult(null);

    const testName = `__test__${selectedServer.id}`;

    dashApi.mcpStartServer(
      testName,
      effectiveMcpConfig,
      credentialData,
      (event, result) => {
        if (result.error) {
          setTestResult({
            success: false,
            message: result.message,
          });
          setIsTesting(false);
          return;
        }

        setTestResult({
          success: true,
          tools: result.tools || [],
          resources: result.resources || [],
          // The board's words (Settings New Provider, DASH-342).
          message: `Connected. It has ${(result.tools || []).length} tools.`,
        });

        // Pre-select all tools
        setSelectedTools((result.tools || []).map((t) => t.name));

        // Stop the test server
        dashApi.mcpStopServer(
          testName,
          () => {},
          () => {},
        );
        setIsTesting(false);
      },
      (event, err) => {
        setTestResult({
          success: false,
          message: err?.message || "Connection failed",
        });
        setIsTesting(false);
      },
    );
  };

  // Handle authorize (OAuth browser flow)
  const handleAuthorize = () => {
    if (!dashApi || !selectedServer?.authCommand) return;

    setIsAuthorizing(true);
    setAuthResult(null);

    dashApi.mcpRunAuth(
      effectiveMcpConfig,
      credentialData,
      selectedServer.authCommand,
      (event, result) => {
        if (result.error) {
          setAuthResult({ success: false, message: result.message });
        } else {
          setAuthResult({
            success: true,
            message: `Signed in to ${selectedServer.name}.`,
          });
        }
        setIsAuthorizing(false);
      },
      (event, err) => {
        setAuthResult({
          success: false,
          message: err?.message || "Authorization failed",
        });
        setIsAuthorizing(false);
      },
    );
  };

  // Handle save
  const handleSaveProvider = () => {
    if (!selectedServer || !validateForm()) return;
    onSave(
      providerName.trim(),
      selectedServer.id,
      credentialData,
      effectiveMcpConfig,
      selectedTools,
    );
  };

  // Select custom server option
  const handleSelectCustom = () => {
    setSelectedServer(null);
    setIsConfiguring(false);
    setIsCustom(true);
    setTestResult(null);
    setProviderName("");
    setCredentialData({});
    setFormErrors({});
  };

  // Back to catalog from config form
  const handleBack = () => {
    if (leaveOnBack) {
      onCancel();
      return;
    }
    setSelectedServer(null);
    setIsConfiguring(false);
    setIsCustom(false);
    setTestResult(null);
    setAuthResult(null);
    setSelectedTools(null);
    setProviderName("");
    setCredentialData({});
    setFormErrors({});
    setEnvMappingRows([]);
    setHeaderRows([]);
    setWizardStep(0);
  };

  // Prune credential data when form fields change (advanced config removed a field)
  useEffect(() => {
    const validKeys = new Set(formFields.map((f) => f.key));
    setCredentialData((prev) => {
      const pruned = {};
      for (const key of Object.keys(prev)) {
        if (validKeys.has(key)) {
          pruned[key] = prev[key];
        }
      }
      return pruned;
    });
  }, [formFields]);

  // ── Custom Server Form ──
  if (isCustom) {
    if (customPrefill && customPrefill.mcpConfig) {
      const cfg = customPrefill.mcpConfig;
      return (
        <CustomMcpServerForm
          onSave={onSave}
          onBack={() => {
            setCustomPrefill(null);
            handleBack();
          }}
          initialName={customPrefill.name || ""}
          initialCredentialSchema={customPrefill.credentialSchema || {}}
          initialTransport={cfg.transport || "stdio"}
          initialCommand={cfg.command || ""}
          initialArgs={(cfg.args || []).join(" ")}
          initialEnvMappingRows={envMappingToRows(cfg.envMapping, nextRowId)}
          initialUrl={cfg.url || ""}
          initialHeaderRows={headerTemplateToRows(
            cfg.headerTemplate,
            nextRowId,
          )}
          initialMcpConfig={cfg}
          warning={customPrefill.warning || null}
        />
      );
    }
    return <CustomMcpServerForm onSave={onSave} onBack={handleBack} />;
  }

  // ── Stage 2: Configuration Form (3-step Stepper) ──
  if (isConfiguring && selectedServer) {
    return (
      <div className="flex flex-col flex-1 min-h-0">
        {/* Header */}
        <div className="flex items-center gap-3 px-6 pt-6 pb-2">
          <button
            onClick={handleBack}
            className="text-gray-400 hover:text-gray-200 transition-colors"
          >
            <FontAwesomeIcon icon="arrow-left" className="text-lg" />
          </button>
          <div>
            <SubHeading3
              title={`Configure ${selectedServer.name}`}
              padding={false}
            />
            <p className="text-sm opacity-50 mt-1">
              {selectedServer.description ||
                "Configure the MCP server connection"}
            </p>
          </div>
        </div>

        {/* Stepper */}
        <div className="flex-1 min-h-0 flex flex-col">
          <Stepper
            activeStep={wizardStep}
            onStepChange={handleWizardStepChange}
            showNavigation={false}
            className="flex-1 min-h-0 flex flex-col px-6 pt-4"
          >
            {/* ── Step 1: Configure ── */}
            <Stepper.Step label="Configure" description="Name & credentials">
              <div className="flex-1 min-h-0 overflow-y-auto pb-4 space-y-5">
                {/* Server Connection Info */}
                <div className="bg-white/5 border border-white/10 rounded-lg p-4 space-y-3">
                  <p className="text-xs font-semibold opacity-40 uppercase tracking-wider">
                    MCP Server Connection
                  </p>
                  <div className="space-y-2 text-sm">
                    <div className="flex gap-2">
                      <span className="opacity-50 w-24 shrink-0">
                        Transport:
                      </span>
                      <Tag
                        text={
                          isBuiltin
                            ? "Built into Dash"
                            : effectiveMcpConfig.transport === "streamable_http"
                              ? "Streamable HTTP"
                              : "stdio"
                        }
                      />
                    </div>
                    {isBuiltin ? (
                      <div className="flex gap-2">
                        <span className="opacity-50 w-24 shrink-0">Runs:</span>
                        <span className="text-xs opacity-70">
                          Inside Dash — nothing to install
                        </span>
                      </div>
                    ) : effectiveMcpConfig.transport === "streamable_http" ? (
                      <div className="flex gap-2">
                        <span className="opacity-50 w-24 shrink-0">
                          Endpoint:
                        </span>
                        <span className="text-xs opacity-70">
                          Remote hosted server (URL provided below)
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex gap-2">
                          <span className="opacity-50 w-24 shrink-0">
                            Command:
                          </span>
                          <code className="text-xs bg-white/5 px-2 py-0.5 rounded">
                            {effectiveMcpConfig.command}{" "}
                            {(effectiveMcpConfig.args || []).join(" ")}
                          </code>
                        </div>
                        {effectiveMcpConfig.envMapping &&
                          Object.keys(effectiveMcpConfig.envMapping).length >
                            0 && (
                            <div className="flex gap-2">
                              <span className="opacity-50 w-24 shrink-0">
                                Env Vars:
                              </span>
                              <span className="text-xs opacity-70">
                                {Object.keys(
                                  effectiveMcpConfig.envMapping,
                                ).join(", ")}
                              </span>
                            </div>
                          )}
                      </>
                    )}
                  </div>
                </div>

                {/* Advanced Configuration (not for built-ins: nothing to map) */}
                {!isBuiltin && !isConnector && (
                  <AdvancedMcpConfig
                    transport={effectiveMcpConfig.transport || "stdio"}
                    envMappingRows={envMappingRows}
                    onEnvMappingRowsChange={setEnvMappingRows}
                    headerRows={headerRows}
                    onHeaderRowsChange={setHeaderRows}
                  />
                )}

                {/* Provider Name */}
                <div className="flex flex-col gap-2">
                  <FormLabel title="Connection Name" required={true} />
                  <InputText
                    ariaLabel="Connection Name"
                    value={providerName}
                    onChange={(value) => {
                      setProviderName(value);
                      if (formErrors.providerName && value?.trim()) {
                        setFormErrors((prev) => {
                          const next = { ...prev };
                          delete next.providerName;
                          return next;
                        });
                      }
                    }}
                    placeholder={selectedServer.name}
                  />
                  {formErrors.providerName && (
                    <p className="text-sm text-red-400">
                      {formErrors.providerName}
                    </p>
                  )}
                </div>

                {/* Derived Configuration Fields */}
                {formFields.length > 0 && (
                  <>
                    <div className="border-t border-white/10 pt-4">
                      <p className="text-xs font-semibold opacity-40 uppercase tracking-wider">
                        {isBuiltin
                          ? "Settings"
                          : effectiveMcpConfig.transport === "streamable_http"
                            ? "Server Configuration"
                            : "Authentication"}
                      </p>
                    </div>

                    {formFields.map((field) => (
                      <ProviderSettingField
                        key={field.key}
                        field={field}
                        value={credentialData[field.key]}
                        onChange={(value) =>
                          handleCredentialChange(field.key, value)
                        }
                        error={formErrors[field.key]}
                      />
                    ))}
                  </>
                )}
              </div>
            </Stepper.Step>

            {/* ── Conditional: Authorize ── */}
            {hasAuth && (
              <Stepper.Step
                label="Authorize"
                description="OAuth authentication"
              >
                <div className="flex-1 min-h-0 overflow-y-auto pb-4 space-y-5">
                  <div className="flex flex-col items-center justify-center py-8 space-y-4">
                    <Caption>
                      {`Dash opens ${selectedServer.name}'s own sign-in page in your browser. Sign in there, then come back.`}
                    </Caption>
                    <Button
                      title={
                        authResult?.success
                          ? "Authorized"
                          : isAuthorizing
                            ? "Authorizing…"
                            : "Authorize"
                      }
                      disabled={!!authResult?.success || isAuthorizing}
                      onClick={handleAuthorize}
                      size="sm"
                    />
                  </div>
                  {authResult && (
                    <div
                      className={`p-3 rounded-lg text-sm ${
                        authResult.success
                          ? "bg-green-900/30 border border-green-700 text-green-300"
                          : "bg-red-900/30 border border-red-700 text-red-300"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <FontAwesomeIcon
                          icon={
                            authResult.success
                              ? "circle-check"
                              : "circle-exclamation"
                          }
                        />
                        <span>{authResult.message}</span>
                      </div>
                    </div>
                  )}
                  {authResult && !authResult.success && (
                    <div className="bg-white/5 border border-white/10 rounded-lg p-4 space-y-2">
                      <p className="text-xs font-semibold opacity-40 uppercase tracking-wider">
                        Troubleshooting
                      </p>
                      <ul className="text-sm opacity-60 space-y-1 list-disc list-inside">
                        <li>
                          Ensure Node.js and npx are available in your PATH
                        </li>
                        <li>
                          Try running the auth command manually in your terminal
                        </li>
                        <li>Check that your OAuth credentials file is valid</li>
                        <li>
                          If using nvm, ensure the correct Node version is
                          active
                        </li>
                      </ul>
                    </div>
                  )}
                </div>
              </Stepper.Step>
            )}

            {/* ── Test & Tools ── */}
            <Stepper.Step
              label="Test & Tools"
              description="Verify & select tools"
            >
              <div className="flex-1 min-h-0 flex flex-col pb-4 space-y-4">
                <div className="flex items-center gap-3">
                  <Button
                    title={isTesting ? "Fetching…" : "Fetch Tools"}
                    onClick={handleTestConnection}
                    size="sm"
                  />
                  {testResult && (
                    <span
                      className={`text-sm ${testResult.success ? "text-green-400" : "text-red-400"}`}
                    >
                      <FontAwesomeIcon
                        icon={
                          testResult.success
                            ? "circle-check"
                            : "circle-exclamation"
                        }
                        className="mr-1"
                      />
                      {testResult.message}
                    </span>
                  )}
                </div>
                {testResult?.success &&
                  testResult.tools?.length > 0 &&
                  selectedTools && (
                    <ToolSelector
                      tools={testResult.tools}
                      selectedTools={selectedTools}
                      onSelectionChange={setSelectedTools}
                    />
                  )}
                {!testResult && (
                  <div className="text-center py-8 opacity-50">
                    Click &quot;Fetch Tools&quot; to test the connection and
                    discover available tools.
                  </div>
                )}
              </div>
            </Stepper.Step>
          </Stepper>
        </div>

        {/* Custom Footer */}
        <div className="flex-shrink-0 flex flex-row items-center px-6 py-4 border-t border-white/10">
          <div className="flex flex-row gap-2">
            {wizardStep === 0 && (
              <Button3 title="Cancel" onClick={onCancel} size="sm" />
            )}
            {wizardStep > 0 && (
              <Button3
                title="Back"
                onClick={() => setWizardStep(wizardStep - 1)}
                size="sm"
              />
            )}
          </div>
          <div className="flex-1 text-center">
            <span className="text-xs opacity-40">
              Step {wizardStep + 1} of {totalSteps}
            </span>
          </div>
          <div className="flex flex-row gap-2">
            {currentStepType === "configure" && (
              <Button
                title="Next"
                onClick={() => handleWizardStepChange(wizardStep + 1)}
                size="sm"
              />
            )}
            {currentStepType === "authorize" && (
              <Button
                title="Next"
                onClick={() => handleWizardStepChange(wizardStep + 1)}
                disabled={!authResult?.success}
                size="sm"
              />
            )}
            {currentStepType === "testTools" && (
              <Button
                title="Save MCP Server"
                onClick={handleSaveProvider}
                size="sm"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Stage 1: Catalog Browser ──
  // The board's list (Settings New Provider, DASH-342): ‹ Back, "Add MCP
  // server", a search, a row per catalog server, then Your own server.
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto p-6 flex flex-col gap-4">
        {onBack ? (
          <div>
            <Button3 title="‹ Back" size="sm" onClick={onBack} />
          </div>
        ) : null}
        <SubHeading as="h2" title="Add MCP server" padding={false} />
        <SearchInput
          placeholder="Search servers"
          ariaLabel="Search servers"
          value={searchQuery}
          onChange={(value) => setSearchQuery(value)}
        />
        {isLoadingCatalog ? (
          <Caption>Loading catalog…</Caption>
        ) : (
          <div role="list" className="flex flex-col">
            {filteredCatalog.map((server) => (
              <ListRow
                key={server.id}
                testId="mcp-catalog-row"
                icon={<Icon2 icon={getIconForServer(server)} size="h-4 w-4" />}
                title={server.name}
                meta={server.description}
                onClick={() => handleSelectServer(server)}
                control={
                  <FontAwesomeIcon icon="chevron-right" className="h-3 w-3" />
                }
              />
            ))}
            {!filteredCatalog.length ? (
              <Caption>
                {searchQuery
                  ? "No servers match your search"
                  : "No MCP servers available in catalog"}
              </Caption>
            ) : null}
            <ListRow
              testId="mcp-catalog-custom"
              title="Your own server"
              meta="A command on this Mac, or a hosted server's address."
              onClick={handleSelectCustom}
              control={
                <FontAwesomeIcon icon="chevron-right" className="h-3 w-3" />
              }
            />
          </div>
        )}
      </div>
    </div>
  );
};
