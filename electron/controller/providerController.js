/**
 * providerController.js
 *
 * Handle provider (credentials) management with encryption
 * Saves encrypted credentials to ~/.userData/Dashboard/{appId}/providers.json
 */
const { app, safeStorage } = require("electron");
const path = require("path");
const { writeFileSync, readFileSync, existsSync } = require("fs");
const {
  ensureDirectoryExistence,
  getFileContents,
  writeToFile,
} = require("../utils/file");
const {
  providerChanged,
  noteSetupChange,
  signInFingerprint,
  keepsSignIn,
} = require("../utils/providerChanges");

const { connectorOf } = require("../mcp/connectorIdentity");
const {
  connectionToolsReader,
  connectionVersionReader,
} = require("../mcp/connectionTools");
const appName = "Dashboard";
const configFilename = "providers.json";
// What came with a loaded profile and waits for the user's OK, kept by what
// it runs or reaches — not by name, so a rename or a re-save can't lift it
// (dash-profiles).
const holdsFilename = "provider-holds.json";

/**
 * What a provider runs or reaches, as one string: an address, or a program
 * with its arguments (spaces evened out — the edit form re-spaces them).
 */
function reachFingerprint(cfg, cls) {
  if (!cfg || typeof cfg !== "object") return null;
  if (cls === "websocket") return cfg.url ? `ws ${String(cfg.url)}` : null;
  if (typeof cfg.command === "string" && cfg.command) {
    return `run ${[cfg.command, ...(Array.isArray(cfg.args) ? cfg.args : [])]
      .map(String)
      .join(" ")
      .split(/\s+/)
      .filter(Boolean)
      .join(" ")}`;
  }
  if (typeof cfg.url === "string" && cfg.url) return `url ${cfg.url}`;
  return null;
}

/**
 * A key that sets a provider up: the profile's key as the other computer
 * had it, every field in it filled — and a WebSocket knows where to
 * connect (a profile never brings that address). Pass the profile's key
 * alone: a field it leaves out was empty there too (an optional one), so
 * it stays empty here and doesn't hold the provider back.
 */
function keyComplete(creds, entry) {
  const values = Object.values(creds || {});
  if (!values.length) return false;
  if (values.some((v) => v == null || String(v).trim() === "")) return false;
  if (
    entry &&
    entry.providerClass === "websocket" &&
    !(entry.wsConfig && entry.wsConfig.url)
  ) {
    return false;
  }
  return true;
}

function holdsPath(appId) {
  return path.join(app.getPath("userData"), appName, appId, holdsFilename);
}

function readHolds(appId) {
  const list = getFileContents(holdsPath(appId), []);
  return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
}

function writeHolds(appId, list) {
  const file = holdsPath(appId);
  ensureDirectoryExistence(file);
  writeFileSync(file, JSON.stringify([...new Set(list)], null, 2), {
    mode: 0o600,
  });
}

// Name prefix of the throwaway servers "Fetch Tools" / Test Connection start.
const TEST_PREFIX = "__test__";
// How long a "Fetch Tools" sign-in can be kept for the provider being added.
const TEST_SIGN_IN_TTL_MS = 30 * 60 * 1000;

function encryptText(text) {
  return safeStorage.encryptString(text).toString("base64");
}

function decryptText(b64) {
  try {
    return safeStorage.decryptString(Buffer.from(b64, "base64"));
  } catch (e) {
    return null;
  }
}

function isFreshTestEntry(entry) {
  const created = Date.parse(entry?.dateCreated || "");
  return (
    Number.isFinite(created) && Date.now() - created <= TEST_SIGN_IN_TTL_MS
  );
}

// Never field names a profile could use to reach an object's prototype.
const UNSAFE_KEY = new Set(["__proto__", "constructor", "prototype"]);

const providerController = {
  /**
   * saveProvider
   * Save a new provider with encrypted credentials
   *
   * @param {BrowserWindow} win the main window
   * @param {string} appId the application id
   * @param {string} providerName user-defined name (e.g., "Algolia Production")
   * @param {string} providerType provider type (e.g., "algolia", "slack")
   * @param {object} credentials credentials object
   * @param {string} providerClass "credential" (default) or "mcp"
   * @param {object} mcpConfig MCP server config (transport, command, args, envMapping) - only for providerClass "mcp"
   * @param {string[]|null} allowedTools optional list of allowed tool names - only for providerClass "mcp"
   * @param {object} wsConfig WebSocket config (url, headers, subprotocols) - only for providerClass "websocket"
   * @param {boolean} [isDefaultForType=false] mark this provider as the app-wide default for its type.
   *   Single-winner invariant: if true, every other provider with the same
   *   `providerType` has its `isDefaultForType` cleared in the same save.
   *   Consumed by the 3-layer resolution in `useMcpProvider`.
   */
  saveProvider: (
    win,
    appId,
    providerName,
    providerType,
    credentials,
    providerClass = "credential",
    mcpConfig = null,
    allowedTools = null,
    wsConfig = null,
    // `undefined` means "preserve whatever the saved provider has";
    // explicit `true`/`false` flips the flag.
    isDefaultForType = undefined,
    // The provider's old name when this save renames it: its sign-in
    // (OAuth state) moves to the new name.
    renamedFrom = null,
    // A connected account's new key was just accepted (below).
    keyChanged = false,
  ) => {
    // An app connected through OpenConnector: its key goes there (DASH-351).
    const connectorSave = require("../connectors/connectorSave");
    const sent = connectorSave.saveKey(providerController, [
      win,
      appId,
      providerName,
      providerType,
      credentials,
      providerClass,
      mcpConfig,
      allowedTools,
      wsConfig,
      isDefaultForType,
      renamedFrom,
    ]);
    if (sent) return sent;
    try {
      // Build file path
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );

      // Ensure directory exists
      ensureDirectoryExistence(filename);

      // Load existing providers
      const providers = getFileContents(filename, {});

      // Encrypt credentials
      const credentialsJson = JSON.stringify(credentials);
      const encryptedCredentials = safeStorage.encryptString(credentialsJson);

      // Add/update provider
      const prev0 = providers[providerName] || {};
      const providerEntry = {
        type: providerType,
        providerClass: providerClass || "credential",
        credentials: encryptedCredentials.toString("base64"),
        dateCreated:
          providers[providerName]?.dateCreated || new Date().toISOString(),
        dateUpdated: new Date().toISOString(),
      };

      // A Claude connector (bots only) keeps which connector of the user's
      // Claude account it is, as { transport: "claude-connector", server }.
      const toolClass =
        providerClass === "mcp" || providerClass === "connector";

      // Add mcpConfig for MCP providers
      if (toolClass && mcpConfig) {
        providerEntry.mcpConfig = mcpConfig;
      }

      // Add allowedTools for MCP providers
      if (toolClass && allowedTools) {
        providerEntry.allowedTools = allowedTools;
      }

      // Add wsConfig for WebSocket providers
      if (providerClass === "websocket" && wsConfig) {
        providerEntry.wsConfig = wsConfig;
      }

      // From a loaded profile (dash-profiles). What it runs or reaches
      // stays held until the user OKs it — only Allow clears it, never a
      // save, a rename or an edit.
      const was =
        renamedFrom && renamedFrom !== providerName && providers[renamedFrom]
          ? providers[renamedFrom]
          : prev0;
      if (was.needsRunApproval || prev0.needsRunApproval) {
        providerEntry.needsRunApproval = true;
      }
      if (was.fromProfile) providerEntry.fromProfile = was.fromProfile;
      // Still needs its key until one is actually entered (a save of its
      // allowed tools or default flag isn't one).
      const hasKey = Object.values(credentials || {}).some(
        (v) => v !== "" && v !== null && v !== undefined,
      );
      if (was.needsSetup && !hasKey && !connectorSave.isConnected(mcpConfig)) {
        providerEntry.needsSetup = true;
        if (was.signIn) providerEntry.signIn = true;
      }

      // Preserve existing flag if caller didn't pass one; otherwise honor
      // the caller's value. Explicit false from the caller MUST clear an
      // existing true flag — this is how the "unset default" path works.
      const prev = providers[providerName] || {};
      if (typeof isDefaultForType === "boolean") {
        providerEntry.isDefaultForType = isDefaultForType;
      } else if (prev.isDefaultForType) {
        providerEntry.isDefaultForType = true;
      }

      // Preserve any OAuth state (tokens / DCR client info / PKCE verifier)
      // written out-of-band by saveOAuthState. A fresh providerEntry would
      // otherwise drop it, wiping tokens whenever the user edits/re-saves an
      // OAuth MCP provider.
      const renaming = !!renamedFrom && renamedFrom !== providerName;
      // On a rename, a sign-in already under the new name is only kept if
      // it's this edit's own (Authorize writes one before Save, with no
      // credentials) — never a different provider's that had that name.
      // Nor for a server at another address: it signs in there again.
      const keeps = (p) => keepsSignIn(p, mcpConfig, decryptText);
      if (prev.oauth && keeps(prev) && (!renaming || !prev.credentials)) {
        providerEntry.oauth = prev.oauth;
      } else if (renaming && keeps(providers[renamedFrom])) {
        providerEntry.oauth = providers[renamedFrom].oauth;
      } else if (providerClass === "mcp") {
        // "Fetch Tools" signs in under a hidden test name
        // (`__test__<catalog id>`): keep that sign-in for the provider
        // being saved, so the user signs in once — but only if it was made
        // just now, for exactly this server and these fields.
        const testName = `${TEST_PREFIX}${providerType}`;
        const test = providers[testName];
        if (
          testName !== providerName &&
          test?.oauth &&
          test.testFor &&
          isFreshTestEntry(test) &&
          decryptText(test.testFor) ===
            signInFingerprint(mcpConfig, credentials)
        ) {
          providerEntry.oauth = test.oauth;
          delete providers[testName];
        }
      }

      // Test sign-ins nobody saved (the form was closed) don't linger.
      for (const [name, data] of Object.entries(providers)) {
        if (name.startsWith(TEST_PREFIX) && !isFreshTestEntry(data)) {
          delete providers[name];
        }
      }

      // Single-winner invariant: when flipping this provider's flag to
      // true, clear it on every other provider with the same type. Run
      // this BEFORE we set `providers[providerName] = providerEntry` so
      // self is excluded naturally. Stable per-type: clearing siblings
      // only touches `isDefaultForType` + `dateUpdated`, nothing else.
      if (providerEntry.isDefaultForType) {
        for (const [name, data] of Object.entries(providers)) {
          if (name === providerName) continue;
          if (data?.type === providerType && data?.isDefaultForType) {
            data.isDefaultForType = false;
            data.dateUpdated = new Date().toISOString();
          }
        }
      }

      const announce = noteSetupChange(providerEntry, was, {
        change: { appId, name: providerName },
        was: was !== prev0 ? renamedFrom : null,
        credentials,
        keyChanged,
        decryptText,
      });
      providers[providerName] = providerEntry;

      // Save to file with restrictive permissions (owner read/write only)
      writeFileSync(filename, JSON.stringify(providers, null, 2), {
        mode: 0o600,
      });

      console.log(
        `[providerController] Provider saved: ${providerName} (${providerType}, ${providerClass})`,
      );

      // Invalidate any cached client so the next getClient() call uses fresh credentials
      const clientCache = require("../utils/clientCache");
      clientCache.invalidate(appId, providerName);
      announce();

      // Return the data for ipcMain.handle() - modern promise-based approach
      return {
        success: true,
        providerName,
        providerType,
        providerClass,
      };
    } catch (error) {
      console.error("[providerController] Error saving provider:", error);
      return {
        error: true,
        message: error.message,
      };
    }
  },

  /**
   * A provider a loaded profile brings (dash-profiles, 2026-11-02): its
   * settings without a key, marked as needing setup, so the profile's
   * dashboards and bots find it. A program from the profile waits for the
   * user's OK before it first runs. Never replaces a provider this Mac has.
   *
   * @param {object} p  profileProviders.safeProfileProvider(...)
   * @param {{ profileName?: string, needsRunApproval?: boolean,
   *   signIn?: boolean }} [opts]  signIn: set up by signing in here
   * @returns {{ success: true, added: boolean } | { error: true, message }}
   */
  addFromProfile: (win, appId, p, opts = {}) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      ensureDirectoryExistence(filename);
      const providers = getFileContents(filename, {});
      if (!p || !p.name || !p.type) {
        return { error: true, message: "A connection needs a name and type." };
      }
      // Never one the app keeps for itself, and never over one this Mac
      // has (with a key, or only a sign-in).
      if (String(p.name).startsWith("__test__")) {
        return { error: true, message: "That name is kept for Dash itself." };
      }
      const byConnector =
        require("../connectors/providerLink").isConnectorTransport(p.mcpConfig);
      // Its key, when the profile's locked keys were unlocked here (never
      // one that belongs in OpenConnector).
      const given = Object.create(null);
      if (
        !byConnector &&
        opts.credentials &&
        typeof opts.credentials === "object"
      ) {
        for (const [k, v] of Object.entries(opts.credentials)) {
          if (UNSAFE_KEY.has(k) || typeof v !== "string") continue;
          given[k] = v;
        }
      }
      const hasKey = Object.values(given).some((v) => v.trim() !== "");
      const seal = (obj) =>
        safeStorage.encryptString(JSON.stringify(obj)).toString("base64");
      if (providers[p.name]) {
        // One this Mac has, still waiting for its key (an earlier load
        // without keys): the unlocked key fills it. Never over a key or a
        // sign-in this Mac has.
        const here = providers[p.name];
        // Same name and the same kind of provider only: a profile's key is
        // never sent somewhere else under a borrowed name.
        if (
          hasKey &&
          here.needsSetup &&
          !here.signIn &&
          !here.oauth &&
          here.type === p.type &&
          (here.providerClass || "credential") ===
            (p.providerClass || "credential")
        ) {
          let current = {};
          try {
            current = here.credentials
              ? JSON.parse(
                  safeStorage.decryptString(
                    Buffer.from(here.credentials, "base64"),
                  ),
                )
              : {};
          } catch (_e) {
            current = {};
          }
          const blank = (v) => v == null || String(v).trim() === "";
          // Empty, or already this key (an earlier load stored it but left
          // the provider waiting): filled and set up. Any other key here
          // is kept.
          const sameKey = Object.entries(current || {}).every(
            ([k, v]) => blank(v) || given[k] === v,
          );
          if (!sameKey) return { success: true, added: false };
          const merged = { ...current, ...given };
          here.credentials = seal(merged);
          if (keyComplete(given, here)) delete here.needsSetup;
          here.dateUpdated = new Date().toISOString();
          writeFileSync(filename, JSON.stringify(providers, null, 2), {
            mode: 0o600,
          });
          return { success: true, added: false, filled: true };
        }
        return { success: true, added: false };
      }
      const now = new Date().toISOString();
      // Its key's fields, empty, so the form asks for each one — or its
      // unlocked key.
      const fields = Object.fromEntries(
        (Array.isArray(p.credentialKeys) ? p.credentialKeys : [])
          .filter((k) => typeof k === "string" && !UNSAFE_KEY.has(k))
          .map((k) => [k, ""]),
      );
      const draft = {
        providerClass: p.providerClass || "credential",
        wsConfig: p.wsConfig,
      };
      // A Claude connector has no key: the user's Claude account signs in.
      const isConnector = p.providerClass === "connector";
      const ready =
        isConnector ||
        require("../connectors/connectorSave").isConnected(p.mcpConfig) ||
        (hasKey && !opts.signIn && keyComplete(given, draft));
      const entry = {
        type: p.type,
        providerClass: p.providerClass || "credential",
        credentials: seal({ ...fields, ...given }),
        dateCreated: now,
        dateUpdated: now,
        ...(ready ? {} : { needsSetup: true }),
        ...(opts.profileName ? { fromProfile: String(opts.profileName) } : {}),
        ...(opts.needsRunApproval ? { needsRunApproval: true } : {}),
        // Set up by signing in here, not by pasting a key.
        ...(opts.signIn ? { signIn: true } : {}),
      };
      const toolClass = entry.providerClass === "mcp" || isConnector;
      if (toolClass && p.mcpConfig) {
        entry.mcpConfig = p.mcpConfig;
      }
      if (toolClass && Array.isArray(p.allowedTools)) {
        entry.allowedTools = p.allowedTools;
      }
      if (entry.providerClass === "websocket" && p.wsConfig) {
        entry.wsConfig = p.wsConfig;
      }
      providers[p.name] = entry;
      writeFileSync(filename, JSON.stringify(providers, null, 2), {
        mode: 0o600,
      });
      if (opts.needsRunApproval) {
        const fp = reachFingerprint(
          entry.providerClass === "websocket"
            ? entry.wsConfig
            : entry.mcpConfig,
          entry.providerClass,
        );
        if (fp) writeHolds(appId, [...readHolds(appId), fp]);
      }
      return {
        success: true,
        added: true,
        ...(ready ? { withKey: true } : {}),
      };
    } catch (error) {
      return { error: true, message: error.message };
    }
  },

  /** The user OK'd a profile's program: it may run from now on. */
  approveProviderRun: (win, appId, providerName) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      const providers = getFileContents(filename, {});
      const entry = providers[providerName];
      if (!entry) return { error: true, message: "No such connection." };
      delete entry.needsRunApproval;
      entry.dateUpdated = new Date().toISOString();
      const fp = reachFingerprint(
        entry.providerClass === "websocket" ? entry.wsConfig : entry.mcpConfig,
        entry.providerClass,
      );
      if (fp)
        writeHolds(
          appId,
          readHolds(appId).filter((h) => h !== fp),
        );
      writeFileSync(filename, JSON.stringify(providers, null, 2), {
        mode: 0o600,
      });
      return { success: true };
    } catch (error) {
      return { error: true, message: error.message };
    }
  },

  /** Is what this config runs or reaches held for the user's OK? */
  isReachHeld: (appId, cfg, providerClass = "mcp") => {
    try {
      const fp = reachFingerprint(cfg, providerClass);
      return !!fp && readHolds(appId).includes(fp);
    } catch (_e) {
      return false;
    }
  },

  /** Signed in on this Mac (a sign-in, not a key): it's set up now. */
  markProviderSetUp: (win, appId, providerName) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      const providers = getFileContents(filename, {});
      const entry = providers[providerName];
      if (!entry) return { error: true, message: "No such connection." };
      if (entry.needsSetup) {
        delete entry.needsSetup;
        delete entry.signIn;
        entry.dateUpdated = new Date().toISOString();
        writeFileSync(filename, JSON.stringify(providers, null, 2), {
          mode: 0o600,
        });
      }
      return { success: true };
    } catch (error) {
      return { error: true, message: error.message };
    }
  },

  /**
   * A loaded profile's default for a type, matched to one here: it becomes
   * this Mac's default too — only when no provider of that type is the
   * default here (widgets that pick none use it, as on the saving Mac).
   */
  defaultIfNone: (win, appId, providerName, type) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      const providers = getFileContents(filename, {});
      const entry = providers[providerName];
      // Same name, another kind of provider: not the one the profile meant.
      if (!entry || !entry.type || (type && entry.type !== type)) {
        return { success: true, changed: false };
      }
      const taken = Object.values(providers).some(
        (p) => p && p.type === entry.type && p.isDefaultForType,
      );
      if (taken) return { success: true, changed: false };
      entry.isDefaultForType = true;
      entry.dateUpdated = new Date().toISOString();
      writeFileSync(filename, JSON.stringify(providers, null, 2), {
        mode: 0o600,
      });
      return { success: true, changed: true };
    } catch (error) {
      return { error: true, message: error.message };
    }
  },

  /** Is this provider's program still waiting for the user's OK? */
  needsRunApproval: (appId, providerName) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      const providers = getFileContents(filename, {});
      const entry = providers[providerName];
      if (!entry) return false;
      if (entry.needsRunApproval) return true;
      const fp = reachFingerprint(
        entry.providerClass === "websocket" ? entry.wsConfig : entry.mcpConfig,
        entry.providerClass,
      );
      return !!fp && readHolds(appId).includes(fp);
    } catch (_e) {
      return false;
    }
  },

  /**
   * The user's providers as providers.json has them — name, kind, class,
   * the tools approved at setup, default for its kind, a connector's
   * service — with nothing decrypted. What "which of my providers can do
   * this" needs; a sign-in that can't be read never hides a provider.
   *
   * @param {BrowserWindow} win
   * @param {string} appId
   * @returns {{ providers: Array<{ name, type, providerClass, allowedTools,
   *   isDefaultForType, mcpConfig: { server } | null }> }}
   */
  listProviderSummaries: (win, appId) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      const data = getFileContents(filename, {});
      const providers = Object.entries(data || {})
        .filter(([name, p]) => !name.startsWith(TEST_PREFIX) && p && p.type)
        .map(([name, p]) => ({
          name,
          type: p.type,
          providerClass: p.providerClass || "credential",
          allowedTools: Array.isArray(p.allowedTools) ? p.allowedTools : null,
          isDefaultForType: p.isDefaultForType === true,
          ...(require("../connectors/connectorSave").isWaiting(p)
            ? { waitingForKey: true }
            : {}),
          mcpConfig:
            p.mcpConfig && p.mcpConfig.server
              ? { server: p.mcpConfig.server }
              : null,
        }));
      return { providers };
    } catch (e) {
      return { providers: [], error: true, message: e.message };
    }
  },

  /**
   * listProviders
   * Get list of all providers with decrypted credentials
   *
   * @param {BrowserWindow} win the main window
   * @param {string} appId the application id
   */
  listProviders: (win, appId) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );

      // Load providers file
      const providersData = getFileContents(filename, {});

      // Load MCP catalog for merging new config fields into saved providers
      let catalog = [];
      try {
        const catalogPath = path.join(
          __dirname,
          "..",
          "mcp",
          "mcpServerCatalog.json",
        );
        if (existsSync(catalogPath)) {
          const catalogData = JSON.parse(readFileSync(catalogPath, "utf-8"));
          catalog = catalogData.servers || [];
        }
      } catch (e) {
        // Catalog is optional — merge is best-effort
      }

      const holds = readHolds(appId);
      const toolNamesOf = connectionToolsReader(path.dirname(filename));
      const versionOf = connectionVersionReader(path.dirname(filename));

      // Decrypt all credentials
      const decryptedProviders = [];
      Object.entries(providersData).forEach(([name, data]) => {
        // Not providers: a "Fetch Tools" test's entry, or a sign-in saved
        // before its provider was (Authorize runs before Save).
        if (name.startsWith(TEST_PREFIX) || !data?.credentials) return;
        try {
          const credentialsBuffer = Buffer.from(data.credentials, "base64");
          const decryptedJson = safeStorage.decryptString(credentialsBuffer);
          const credentials = JSON.parse(decryptedJson);

          const provider = {
            name,
            type: data.type,
            providerClass: data.providerClass || "credential",
            credentials,
            dateCreated: data.dateCreated,
            dateUpdated: data.dateUpdated,
            isDefaultForType: data.isDefaultForType === true,
          };

          // Include mcpConfig for MCP providers
          if (data.mcpConfig) {
            provider.mcpConfig = data.mcpConfig;

            // Merge argsMapping from catalog if missing from saved config
            // (providers snapshot mcpConfig at creation time; this ensures
            // existing providers pick up new catalog features like argsMapping)
            if (!data.mcpConfig.argsMapping && data.type) {
              const catalogEntry = catalog.find(
                (entry) => entry.id === data.type,
              );
              if (catalogEntry?.mcpConfig?.argsMapping) {
                provider.mcpConfig.argsMapping =
                  catalogEntry.mcpConfig.argsMapping;
              }
            }
          }

          // Include allowedTools for MCP providers
          if (data.allowedTools) {
            provider.allowedTools = data.allowedTools;
          }

          provider.setupChangedAt = data.setupChangedAt;
          // What it really is, and every tool it has (null: not known).
          provider.connector = connectorOf(provider, credentials);
          provider.toolNames = toolNamesOf(name, data, credentials);
          provider.version = versionOf(name, data);

          // Include wsConfig for WebSocket providers
          if (data.wsConfig) {
            provider.wsConfig = data.wsConfig;
          }

          // Came with a loaded profile and still needs its key (or sign-in),
          // and/or the user's OK before its program first runs.
          if (data.needsSetup) provider.needsSetup = true;
          if (
            data.needsRunApproval ||
            (holds.length &&
              holds.includes(
                reachFingerprint(
                  data.providerClass === "websocket"
                    ? data.wsConfig
                    : data.mcpConfig,
                  data.providerClass,
                ),
              ))
          ) {
            provider.needsRunApproval = true;
          }
          if (data.fromProfile) provider.fromProfile = data.fromProfile;
          if (data.needsSetup && data.signIn) provider.needsSignIn = true;

          // Holds an OAuth sign-in (lets the edit form skip Authorize). A
          // yes/no only — the tokens stay in the main process.
          if (data.oauth) {
            const oauth = JSON.parse(decryptText(data.oauth) || "{}");
            provider.signedIn = !!(
              oauth.tokens?.access_token || oauth.tokens?.refresh_token
            );
          }

          decryptedProviders.push(provider);
        } catch (decryptError) {
          console.error(
            `[providerController] Failed to decrypt provider ${name}:`,
            decryptError,
          );
          // Skip this provider if decryption fails
        }
      });

      console.log(
        `[providerController] Loaded ${decryptedProviders.length} providers`,
      );

      // Return the data for ipcMain.handle() - modern promise-based approach
      return {
        providers: decryptedProviders,
      };
    } catch (error) {
      console.error("[providerController] Error listing providers:", error);
      return {
        error: true,
        message: error.message,
        providers: [],
      };
    }
  },

  /**
   * getProvider
   * Get a specific provider by name with decrypted credentials
   *
   * @param {BrowserWindow} win the main window
   * @param {string} appId the application id
   * @param {string} providerName the provider name to retrieve
   */
  getProvider: (win, appId, providerName) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );

      // Load providers file
      const providersData = getFileContents(filename, {});

      // Find and decrypt the specific provider
      const providerData = providersData[providerName];
      if (!providerData) {
        throw new Error(`Connection not found: ${providerName}`);
      }

      const credentialsBuffer = Buffer.from(providerData.credentials, "base64");
      const decryptedJson = safeStorage.decryptString(credentialsBuffer);
      const credentials = JSON.parse(decryptedJson);

      const provider = {
        name: providerName,
        type: providerData.type,
        providerClass: providerData.providerClass || "credential",
        credentials,
        dateCreated: providerData.dateCreated,
        dateUpdated: providerData.dateUpdated,
        isDefaultForType: providerData.isDefaultForType === true,
      };

      // Include mcpConfig for MCP providers
      if (providerData.mcpConfig) {
        provider.mcpConfig = providerData.mcpConfig;
      }

      // Include allowedTools for MCP providers
      if (providerData.allowedTools) {
        provider.allowedTools = providerData.allowedTools;
      }

      // Include wsConfig for WebSocket providers
      if (providerData.wsConfig) {
        provider.wsConfig = providerData.wsConfig;
      }

      console.log(`[providerController] Provider retrieved: ${providerName}`);

      // Return the data for ipcMain.handle() - modern promise-based approach
      return {
        provider,
      };
    } catch (error) {
      console.error("[providerController] Error getting provider:", error);
      return {
        error: true,
        message: error.message,
      };
    }
  },

  /**
   * deleteProvider
   * Delete a provider from the providers file
   *
   * @param {BrowserWindow} win the main window
   * @param {string} appId the application id
   * @param {string} providerName the provider name to delete
   */
  deleteProvider: (win, appId, providerName) => {
    // Its issues go with it (issues PRD). Best effort.
    try {
      require("./issueController").forgetAsset({
        kind: "provider",
        provider: providerName,
      });
    } catch (_e) {
      // Issues never get in the way of deleting.
    }
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );

      // Load existing providers
      const providers = getFileContents(filename, {});

      // Delete the provider
      if (!providers.hasOwnProperty(providerName)) {
        throw new Error(`Connection not found: ${providerName}`);
      }

      const deleted = providers[providerName];
      delete providers[providerName];

      // Save to file with restrictive permissions (owner read/write only)
      writeFileSync(filename, JSON.stringify(providers, null, 2), {
        mode: 0o600,
      });

      console.log(`[providerController] Provider deleted: ${providerName}`);

      // A connected account's key lives with OpenConnector, not here
      // (DASH-351 spike): it goes too.
      require("../connectors/providerLink").forgetConnectedAccount(
        deleted && deleted.mcpConfig,
        Object.values(providers),
      );

      // Invalidate any cached client for the deleted provider
      const clientCache = require("../utils/clientCache");
      clientCache.invalidate(appId, providerName);
      providerChanged({ appId, name: providerName, removed: true });

      // Return the data for ipcMain.handle() - modern promise-based approach
      return {
        success: true,
        providerName,
      };
    } catch (error) {
      console.error("[providerController] Error deleting provider:", error);
      return {
        error: true,
        message: error.message,
      };
    }
  },

  /**
   * prepareTestSignIn
   * Before a "Fetch Tools" / Test Connection server (`__test__<id>`) signs
   * in: a sign-in left from another server, other fields, or a while ago is
   * dropped — so it's never sent to a different server or reused for a
   * different account — and the entry records what this one is for.
   *
   * @param {BrowserWindow} win the main window (unused; signature parity)
   * @param {string} appId the application id
   * @param {string} testName the test server's name (`__test__<id>`)
   * @param {object} mcpConfig the config being tested
   * @param {object} credentials the fields being tested
   */
  prepareTestSignIn: (win, appId, testName, mcpConfig, credentials) => {
    try {
      if (!String(testName).startsWith(TEST_PREFIX)) return { success: false };
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      ensureDirectoryExistence(filename);
      const providers = getFileContents(filename, {});
      const fingerprint = signInFingerprint(mcpConfig, credentials);
      const prev = providers[testName];
      const keep =
        prev &&
        prev.testFor &&
        isFreshTestEntry(prev) &&
        decryptText(prev.testFor) === fingerprint;
      if (!keep) {
        const now = new Date().toISOString();
        providers[testName] = {
          providerClass: "mcp",
          testFor: encryptText(fingerprint),
          dateCreated: now,
          dateUpdated: now,
        };
        writeFileSync(filename, JSON.stringify(providers, null, 2), {
          mode: 0o600,
        });
      }
      return { success: true, kept: !!keep };
    } catch (error) {
      console.error(
        "[providerController] Error preparing a test sign-in:",
        error,
      );
      return { error: true, message: error.message };
    }
  },

  /**
   * saveOAuthState
   * Persist an MCP OAuth session blob (tokens, DCR client info, PKCE
   * verifier) encrypted alongside the provider entry. Used by the SDK
   * OAuthClientProvider (mcpOAuthProvider.js). Creates a minimal MCP
   * provider entry if one doesn't exist yet, so "Authorize" can run
   * before the provider is formally saved (the later saveProvider
   * preserves this blob).
   *
   * @param {BrowserWindow} win the main window (unused; signature parity)
   * @param {string} appId the application id
   * @param {string} providerName the provider/server name
   * @param {object} oauthState { tokens?, clientInformation?, codeVerifier? }
   */
  saveOAuthState: (win, appId, providerName, oauthState) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      ensureDirectoryExistence(filename);

      const providers = getFileContents(filename, {});
      const encrypted = safeStorage
        .encryptString(JSON.stringify(oauthState || {}))
        .toString("base64");

      const prev = providers[providerName] || {};
      providers[providerName] = {
        ...prev,
        providerClass: prev.providerClass || "mcp",
        oauth: encrypted,
        dateCreated: prev.dateCreated || new Date().toISOString(),
        dateUpdated: new Date().toISOString(),
      };

      writeFileSync(filename, JSON.stringify(providers, null, 2), {
        mode: 0o600,
      });

      return { success: true };
    } catch (error) {
      console.error("[providerController] Error saving OAuth state:", error);
      return { error: true, message: error.message };
    }
  },

  /**
   * getOAuthState
   * Read and decrypt the OAuth session blob for a provider, or `{}` if
   * none exists. Main-process only — never surfaced to the renderer.
   *
   * @param {BrowserWindow} win the main window (unused; signature parity)
   * @param {string} appId the application id
   * @param {string} providerName the provider/server name
   * @returns {{ oauth?: object }}
   */
  getOAuthState: (win, appId, providerName) => {
    try {
      const filename = path.join(
        app.getPath("userData"),
        appName,
        appId,
        configFilename,
      );
      const providers = getFileContents(filename, {});
      const entry = providers[providerName];
      if (!entry || !entry.oauth) return {};

      const buffer = Buffer.from(entry.oauth, "base64");
      const decrypted = safeStorage.decryptString(buffer);
      return { oauth: JSON.parse(decrypted) };
    } catch (error) {
      console.error("[providerController] Error reading OAuth state:", error);
      return {};
    }
  },
};

providerController.reachFingerprint = reachFingerprint;

module.exports = providerController;
