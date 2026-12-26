/**
 * mcpController.js
 *
 * Manages MCP (Model Context Protocol) server lifecycle in the main process.
 * Handles starting/stopping MCP servers, calling tools, listing tools/resources.
 *
 * Supports two transport types:
 *   - stdio: spawns a local child process (e.g., npx -y @algolia/mcp)
 *   - streamable_http: connects to a remote HTTP endpoint (e.g., https://mcp.us.algolia.com/...)
 *
 * Uses @modelcontextprotocol/sdk for protocol handling.
 */
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const {
  StreamableHTTPClientTransport,
} = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
const path = require("path");
const fs = require("fs");
const os = require("os");
const responseCache = require("../utils/responseCache");
const { gateToolCall, gateToolCallWithJit } = require("../mcp/permissionGate");
const { checkToolArgs } = require("../mcp/checkToolArgs");
const {
  findCatalogEntry,
  markReadOnlyTools,
} = require("../mcp/catalogReadOnly");
const { serverKey, parseServerKey } = require("../utils/mcpServerKey");
const { followChanges, countCall } = require("../mcp/refreshServers");
const { noteConnectionTools } = require("../mcp/connectionTools");
const {
  describeStartFailure,
  describeNetworkFailure,
  StderrTail,
} = require("../utils/mcpStartError");
const { connectedServersFromMap } = require("../bots/toolSources");
const { applyPathScopeToCredentials } = require("../utils/mcpScopeResolver");
const { readEnforceFlag, readJitFlag } = require("../utils/securityFlags");
const {
  isBuiltinTransport,
  createBuiltinTransport,
} = require("../mcp/builtinServers");
const {
  isConnectorTransport,
  createConnectorTransport,
  connectorCatalog,
} = require("../connectors/providerLink");
const { app } = require("electron");
const { providerIssue } = require("../issues/issueSources");

// Issues (issues PRD): a provider that couldn't start or whose sign-in
// expired is recorded; one that starts again resolves it. Best effort.
function noteProvider(fn) {
  try {
    fn(require("./issueController"));
  } catch (_e) {
    // Issues never get in the way of a connection.
  }
}

// Only a provider the user saved gets an issue — not a test start from the
// new-provider form under a name that may never be saved.
function isSavedProvider(win, appId, name) {
  if (!appId || !name) return false;
  try {
    const { providers = [] } =
      require("./providerController").listProviders(win, appId) || {};
    return providers.some((p) => p && p.name === name);
  } catch (_e) {
    return false;
  }
}

/**
 * Load the user's settings.json (or null on absence/parse error). The
 * file is small; reading it on every MCP call is acceptable. If we
 * ever care about overhead, cache + invalidate-on-change.
 */
function loadSettingsForFlags() {
  try {
    const settingsPath = path.join(
      app.getPath("userData"),
      "Dashboard",
      "settings.json",
    );
    if (!fs.existsSync(settingsPath)) return null;
    const raw = fs.readFileSync(settingsPath, "utf8");
    return JSON.parse(raw);
  } catch (_e) {
    return null;
  }
}

// MCP enforcement flag. **Default ON** — only an explicit
// `security.enforceWidgetMcpPermissions: false` in settings.json opts
// out. The Privacy & Security panel surfaces a UI toggle with a
// confirm-on-disable dialog. See electron/utils/securityFlags.js for
// the pinned default semantics.
function isWidgetPermissionEnforcementEnabled() {
  return readEnforceFlag(loadSettingsForFlags());
}

// JIT consent flag. **Default ON.** Same semantics as the enforcement
// flag — explicit false to opt out, otherwise on.
function isJitConsentEnabled() {
  return readJitFlag(loadSettingsForFlags());
}

/**
 * Tool name prefixes considered safe to cache (read-only).
 * Writes/mutations are NOT cached so they always hit the source.
 */
const READ_ONLY_PREFIXES = [
  "list_",
  "get_",
  "read_",
  "search_",
  "resolve_",
  "find_",
  "fetch_",
  "describe_",
];

const WRITE_PREFIXES = [
  "create_",
  "write_",
  "update_",
  "delete_",
  "remove_",
  "append_",
  "set_",
  "put_",
  "post_",
  "patch_",
  "send_",
  "execute_",
  "run_",
];

function isReadOnlyTool(toolName) {
  if (!toolName) return false;
  const lower = toolName.toLowerCase();
  // Explicit write prefix wins (in case a tool starts with read_ but actually writes)
  if (WRITE_PREFIXES.some((p) => lower.startsWith(p))) return false;
  return READ_ONLY_PREFIXES.some((p) => lower.startsWith(p));
}

/**
 * Default TTL for cached MCP tool calls (milliseconds).
 * Short enough to keep data fresh, long enough to dedupe concurrent widget loads.
 */
const DEFAULT_TOOL_CACHE_TTL = 5000;

const IS_WINDOWS = process.platform === "win32";

/**
 * Quote a string for cmd.exe when `shell: true` is in effect. With
 * shell:true on Windows, Node joins command+args into one string and
 * hands it to `cmd.exe /d /s /c`, which tokenizes on whitespace. A
 * path like `C:\Users\First Name\AppData\Local\Programs\Dash\Dash.exe`
 * (what `process.execPath` returns for a packaged app when the user's
 * folder name contains a space) parses as two tokens without quoting
 * and the spawn fails with ENOENT. No-op when the string has no
 * whitespace or quote character.
 */
function windowsQuote(s) {
  const str = String(s);
  if (!/[\s"]/.test(str)) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Cached shell PATH result (resolved once, reused for all spawns).
 */
let _shellPath = null;

/**
 * Check if a Node.js major version is compatible (v18, v20, or v22).
 * Node v24+ has stricter ESM resolution that breaks some MCP packages.
 */
function isCompatibleNodeVersion(majorVersion) {
  return majorVersion >= 18 && majorVersion <= 22;
}

/**
 * Detect if an error message indicates Node v24+ ESM incompatibility.
 */
function isNodeEsmError(errorText) {
  if (!errorText) return false;
  return (
    errorText.includes("ERR_PACKAGE_PATH_NOT_EXPORTED") ||
    errorText.includes("ERR_MODULE_NOT_FOUND")
  );
}

/**
 * When a catalog entry says `command: "node"`, spawn Electron itself in
 * ELECTRON_RUN_AS_NODE mode rather than the user's system node. This
 * matters in two ways:
 *
 *   1. In a packaged app the MCP server scripts live inside app.asar.
 *      Electron's fs patches understand asar paths; a standalone Node
 *      does not, so system `node` + asar path produces MODULE_NOT_FOUND.
 *   2. The host no longer depends on the user having a compatible Node
 *      version (18–22) installed on PATH — Electron ships its own.
 *
 * Other commands (`npx`, shell scripts, etc.) still run via the
 * resolved shell PATH, so the PATH/nvm discovery elsewhere in this
 * file stays relevant for them.
 */
function resolveNodeCommand(command, env) {
  if (command === "node" && process.versions.electron) {
    return {
      command: process.execPath,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
    };
  }
  return { command, env };
}

/**
 * Get the user's full shell PATH (including nvm, homebrew, volta, etc.).
 * Electron GUI apps on macOS don't inherit the shell PATH, so we
 * resolve it once by invoking a login shell.
 *
 * On systems where Node v24+ is the default, this will prefer a compatible
 * nvm-managed Node version (v18/v20/v22) to avoid ESM resolution errors
 * in MCP packages.
 */
function getShellPath() {
  if (_shellPath !== null) return _shellPath;

  // Windows: skip the POSIX shell-path discovery entirely. The nvm /
  // homebrew / volta fallback dirs below are *nix-specific, and
  // Windows Electron apps typically inherit a working PATH from the
  // launcher. Users managing Node via nvm-windows or fnm should
  // already have their shims on PATH.
  if (IS_WINDOWS) {
    _shellPath = process.env.PATH || "";
    return _shellPath;
  }

  const { execSync } = require("child_process");
  const fallbackDirs = ["/usr/local/bin", "/opt/homebrew/bin"];

  // Scan nvm versions, tracking both latest and best compatible version
  const home = os.homedir();
  let compatibleNvmBin = null;
  if (home) {
    fallbackDirs.push(`${home}/.volta/bin`);
    fallbackDirs.push(`${home}/.nodenv/shims`);
    try {
      const nvmDir = `${home}/.nvm/versions/node`;
      const versions = fs.readdirSync(nvmDir).sort();
      if (versions.length > 0) {
        // Find the highest compatible version (v18/v20/v22)
        for (let i = versions.length - 1; i >= 0; i--) {
          const match = versions[i].match(/^v(\d+)/);
          if (match && isCompatibleNodeVersion(parseInt(match[1], 10))) {
            compatibleNvmBin = `${nvmDir}/${versions[i]}/bin`;
            break;
          }
        }
        // Always add the latest nvm version as fallback
        fallbackDirs.push(`${nvmDir}/${versions[versions.length - 1]}/bin`);
      }
    } catch {}
  }

  try {
    const shell = process.env.SHELL || "/bin/bash";
    const marker = "__DASH_PATH__";
    const raw = execSync(`${shell} -ilc 'echo "${marker}$PATH${marker}"'`, {
      encoding: "utf8",
      timeout: 5000,
    });
    // Extract PATH between markers, stripping session restore noise
    const startIdx = raw.indexOf(marker);
    const endIdx = raw.lastIndexOf(marker);
    if (startIdx !== -1 && endIdx > startIdx) {
      _shellPath = raw
        .substring(startIdx + marker.length, endIdx)
        .replace(/[\r\n]/g, "");
    } else {
      _shellPath = process.env.PATH || "";
    }
  } catch (err) {
    console.warn("[mcpController] Failed to resolve shell PATH:", err.message);
    _shellPath = process.env.PATH || "";
  }

  // Append fallback dirs that aren't already present
  const currentPaths = _shellPath.split(":");
  for (const dir of fallbackDirs) {
    if (!currentPaths.includes(dir)) {
      _shellPath += `:${dir}`;
    }
  }

  // If system Node is v24+, prepend compatible nvm version so it's found first
  if (compatibleNvmBin) {
    try {
      const nodeVersion = execSync(
        `PATH="${_shellPath}" node --version 2>/dev/null`,
        { encoding: "utf8", timeout: 5000 },
      ).trim();
      const majorMatch = nodeVersion.match(/^v(\d+)/);
      if (majorMatch && !isCompatibleNodeVersion(parseInt(majorMatch[1], 10))) {
        console.log(
          `[mcpController] System Node is ${nodeVersion} (incompatible), ` +
            `prepending compatible nvm path: ${compatibleNvmBin}`,
        );
        _shellPath = `${compatibleNvmBin}:${_shellPath}`;
      }
    } catch {}
  }

  console.log("[mcpController] Resolved PATH:", _shellPath);
  return _shellPath;
}

/**
 * Create a clean environment for MCP child processes.
 * Strips npm_* and ELECTRON_* vars that would force the child
 * to use Electron's or npm's Node binary instead of the PATH one.
 */
function cleanEnvForChildProcess() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith("npm_") || key.startsWith("ELECTRON_")) continue;
    env[key] = value;
  }
  env.PATH = getShellPath();
  return env;
}

/**
 * Active MCP server connections
 * Map<string, { client: Client, transport: Transport, tools: Array, status: string }>
 */
const activeServers = new Map();

/**
 * In-flight start promises for deduplication.
 * Prevents multiple simultaneous startServer calls for the same server
 * from spawning duplicate processes (e.g., 4 widgets all calling startServer("Slack")).
 * Map<string, Promise<result>>
 */
const pendingStarts = new Map();

// How many screens use each server (startServerForScreen); a server stops
// when the last one lets it go.
const screenHolds = new Map();
// A screen's stop waiting its moment (stopServerForScreen), by key.
const screenStops = new Map();
const SCREEN_STOP_DELAY_MS = 4000;

/**
 * MCP Server status constants
 */
const STATUS = {
  DISCONNECTED: "disconnected",
  CONNECTING: "connecting",
  CONNECTED: "connected",
  ERROR: "error",
};

/**
 * Interpolate {{fieldName}} placeholders in a string with credential values.
 * Used for streamable_http URL and header templates.
 *
 * @param {string} template - String containing {{fieldName}} placeholders
 * @param {object} credentials - Credential values to interpolate
 * @returns {string} Interpolated string
 */
function interpolate(template, credentials) {
  if (!template || !credentials) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return credentials[key] !== undefined ? credentials[key] : match;
  });
}

/**
 * Refresh a Google OAuth access token before starting the MCP server.
 * This sidesteps the upstream bug where `new google.auth.OAuth2()` is called
 * without client_id/client_secret, preventing token refresh.
 *
 * Uses only Node built-in `https` — no external dependencies.
 *
 * @param {object} tokenRefresh { credentialsPath, oauthKeysPath }
 */
async function refreshGoogleOAuthToken(tokenRefresh) {
  const home = os.homedir();
  const credPath = tokenRefresh.credentialsPath.replace(/^~/, home);
  const keysPath = tokenRefresh.oauthKeysPath.replace(/^~/, home);

  if (!fs.existsSync(credPath) || !fs.existsSync(keysPath)) {
    console.log(
      "[mcpController] Token refresh skipped: credential files not found",
    );
    return;
  }

  const credentials = JSON.parse(fs.readFileSync(credPath, "utf8"));
  const keysFile = JSON.parse(fs.readFileSync(keysPath, "utf8"));
  const keyData = keysFile.installed || keysFile.web;

  if (
    !credentials.refresh_token ||
    !keyData?.client_id ||
    !keyData?.client_secret
  ) {
    console.log(
      "[mcpController] Token refresh skipped: missing refresh_token or client credentials",
    );
    return;
  }

  // Skip if token is still valid (expiry > 5 minutes from now)
  if (
    credentials.expiry_date &&
    credentials.expiry_date > Date.now() + 5 * 60 * 1000
  ) {
    console.log("[mcpController] Token still valid, skipping refresh");
    return;
  }

  console.log("[mcpController] Refreshing Google OAuth token...");

  const https = require("https");
  const postData = [
    `client_id=${encodeURIComponent(keyData.client_id)}`,
    `client_secret=${encodeURIComponent(keyData.client_secret)}`,
    `refresh_token=${encodeURIComponent(credentials.refresh_token)}`,
    "grant_type=refresh_token",
  ].join("&");

  const body = await new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "oauth2.googleapis.com",
        path: "/token",
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          if (res.statusCode === 200) {
            resolve(JSON.parse(data));
          } else {
            reject(
              new Error(`Token refresh failed (${res.statusCode}): ${data}`),
            );
          }
        });
      },
    );
    req.on("error", reject);
    req.write(postData);
    req.end();
  });

  credentials.access_token = body.access_token;
  credentials.expiry_date = Date.now() + (body.expires_in || 3600) * 1000;
  if (body.refresh_token) {
    credentials.refresh_token = body.refresh_token;
  }

  fs.writeFileSync(credPath, JSON.stringify(credentials, null, 2));
  console.log("[mcpController] Google OAuth token refreshed successfully");
}

/**
 * Connect a streamable_http MCP server that authenticates via OAuth 2.0,
 * using the SDK's native OAuthClientProvider.
 *
 * Drives the connect → UnauthorizedError → finishAuth → reconnect dance:
 *   - With valid (or refreshable) tokens, the first connect succeeds and no
 *     browser opens (fast path).
 *   - Otherwise the SDK opens the system browser via
 *     `redirectToAuthorization`, throws UnauthorizedError, and we wait for
 *     the loopback callback, exchange the code, then reconnect.
 *
 * The authorized reconnect uses a FRESH transport because the first
 * transport already called `start()` and cannot be restarted. `finishAuth`
 * runs on the original transport so it reuses that attempt's discovery state.
 *
 * @returns {Promise<{ client, transport }>} a connected client + transport
 */
/**
 * The OAuth provider for a server, its client id / callback port filled in
 * from the provider's own fields (e.g. Salesforce's Consumer Key) — for a
 * connect and for Authorize alike.
 */
function oauthProviderFor({ win, appId, serverName, mcpConfig, credentials }) {
  const {
    createMcpOAuthProvider,
    resolveOAuthConfig,
  } = require("../mcp/mcpOAuthProvider");
  const { oauth, missing } = resolveOAuthConfig(mcpConfig.oauth, credentials);
  if (missing.length) {
    throw new Error(
      `Sign-in needs this connection's ${missing.join(", ")}. Add it in the connection's settings and try again.`,
    );
  }
  // A "Fetch Tools" server (`__test__<id>`) never reuses a sign-in made
  // for another server, other fields, or a while ago.
  if (String(serverName).startsWith("__test__")) {
    require("./providerController").prepareTestSignIn(
      win,
      appId,
      serverName,
      mcpConfig,
      credentials,
    );
  }
  return createMcpOAuthProvider({
    win,
    appId,
    serverName,
    mcpConfig: { ...mcpConfig, oauth },
  });
}

async function connectStreamableHttpWithOAuth(urlObj, oauthProvider) {
  const {
    UnauthorizedError,
  } = require("@modelcontextprotocol/sdk/client/auth.js");

  await oauthProvider._startLoopback();
  try {
    const client = new Client({ name: "dash", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(urlObj, {
      authProvider: oauthProvider,
    });
    try {
      await client.connect(transport);
      return { client, transport };
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) throw err;
      console.log(
        "[mcpController] OAuth required — waiting for browser authorization...",
      );
      const code = await oauthProvider._waitForCode();
      await transport.finishAuth(code);

      const client2 = new Client({ name: "dash", version: "1.0.0" });
      const transport2 = new StreamableHTTPClientTransport(urlObj, {
        authProvider: oauthProvider,
      });
      await client2.connect(transport2);
      return { client: client2, transport: transport2 };
    }
  } finally {
    oauthProvider._stopLoopback();
  }
}

/**
 * A request failed because of the server's sign-in, and the SDK (which
 * renews tokens on its own) couldn't fix it:
 *   - the sign-in expired and couldn't be renewed (UnauthorizedError), or
 *   - an OAuth server turned down even the renewed token (the SDK's 401
 *     "after successful authentication" — e.g. the account can't use this
 *     server; signing in again usually won't help).
 * The server is disconnected so it isn't left failing every call while
 * marked connected. Returns the message to show, or null for any other
 * error (a 401 from a server without OAuth is a bad key — left as is).
 */
async function signInExpired(error, win, serverName, workspaceId, server) {
  const {
    UnauthorizedError,
  } = require("@modelcontextprotocol/sdk/client/auth.js");
  const {
    StreamableHTTPError,
  } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const isTurnedDown = (err) =>
    err instanceof StreamableHTTPError &&
    err.code === 401 &&
    /after successful authentication/.test(err.message || "");
  const expired = error instanceof UnauthorizedError;
  if (!expired) {
    if (!server?.usesOAuth || !isTurnedDown(error)) return null;
    // The SDK flags "renewed, then 401 again" per connection, not per
    // request: a request sent with the old token while another one renewed
    // it sees the flag too. Try once more — if that works, the sign-in is
    // fine and only this call failed.
    try {
      await server.client.listTools();
      return null;
    } catch (retryError) {
      if (
        !isTurnedDown(retryError) &&
        !(retryError instanceof UnauthorizedError)
      )
        return null;
    }
  }
  // Only the connection that failed: one that has since reconnected (and
  // signed in again) stays up.
  if (
    server &&
    activeServers.get(serverKey(workspaceId, serverName)) === server
  ) {
    try {
      await mcpController.stopServer(win, serverName, workspaceId);
    } catch (e) {
      // Already gone — nothing to disconnect.
    }
  }
  const message = expired
    ? `${serverName}'s sign-in has expired and couldn't be renewed, so Dash disconnected it. You'll be asked to sign in again the next time it connects.`
    : `${serverName} turned down Dash's sign-in even after renewing it, so Dash disconnected it. Check that your account can use this server, then connect again.`;
  noteProvider((issues) =>
    issues.record(
      providerIssue({ provider: serverName, error: message, signIn: true }),
    ),
  );
  return message;
}

const mcpController = {
  /**
   * startServer
   * Start an MCP server with the given config and credentials
   *
   * Slice 3a: server instances are keyed by `(workspaceId, serverName)`
   * so two workspaces using the same server type get separate processes.
   * Pass `null`/`undefined` workspaceId to land on the legacy
   * NO_WORKSPACE bucket (e.g. dash MCP server tools, AI Builder previews).
   *
   * Slice 3b: when `security.enforceWidgetMcpPermissions` is on AND a
   * non-empty `pathScope` is supplied, the scope's allowed paths
   * override the server's existing path-style credentials before the
   * catalog's argsMapping spreads them into spawn args. This scopes
   * the server's OS-level capability to the union of widget grants on
   * the active workspace.
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName unique name for this server instance
   * @param {object} mcpConfig { transport, command, args, envMapping }
   * @param {object} credentials decrypted credentials object
   * @param {string|null} workspaceId active workspace id (Slice 3a)
   * @param {object|null} pathScope { readPaths, writePaths, allowedPaths } (Slice 3b)
   * @returns {{ success, serverName, tools, status } | { error, message }}
   */
  startServer: async (
    win,
    serverName,
    mcpConfig,
    credentials,
    workspaceId,
    pathScope = null,
    appId = null,
  ) => {
    const key = serverKey(workspaceId, serverName);
    // Slice 3b: when the gate is enforced, override credentials with
    // the workspace's union of granted paths so the spawned process
    // can't see anything broader than the user has consented to.
    if (
      isWidgetPermissionEnforcementEnabled() &&
      pathScope &&
      Array.isArray(pathScope.allowedPaths) &&
      pathScope.allowedPaths.length > 0
    ) {
      credentials = applyPathScopeToCredentials(credentials, pathScope);
    }
    // A program that came with a loaded profile runs only after the user
    // OKs it (dash-profiles: profileProviders.js).
    if (appId) {
      const providerController = require("./providerController");
      if (
        providerController.needsRunApproval(appId, serverName) ||
        providerController.isReachHeld(appId, mcpConfig, "mcp")
      ) {
        return {
          error: true,
          needsRunApproval: true,
          message: `"${serverName}" came with a profile and runs a program on this Mac. Review it in Connections and allow it before it runs.`,
        };
      }
    }
    // 1. Already connected? Return existing connection
    const existing = activeServers.get(key);
    if (existing && existing.status === STATUS.CONNECTED && existing.client) {
      console.log(`[mcpController] Server already connected: ${key}`);
      return {
        success: true,
        serverName,
        tools: existing.tools,
        resources: existing.resources,
        status: STATUS.CONNECTED,
      };
    }

    // 2. Already starting? Piggyback on the pending promise
    if (pendingStarts.has(key)) {
      console.log(
        `[mcpController] Server already starting, deduplicating: ${key}`,
      );
      return pendingStarts.get(key);
    }

    // 3. Fresh start — wrap in a promise and track it
    const startPromise = (async () => {
      // A stdio server's recent stderr — the real reason when it exits
      // during startup (e.g. a missing token).
      let stderrTail = null;
      let readOnlyTools = null;
      try {
        // Stop if in stale/error state
        if (activeServers.has(key)) {
          await mcpController.stopServer(win, serverName, workspaceId);
        }

        // Merge with catalog entry to pick up updated command/args
        // (saved provider config may reference a stale or archived package)
        try {
          const { catalog } = mcpController.getCatalog(win);
          // Read-only tools the catalog lists for servers that don't
          // annotate their own (matched by name or command + args).
          readOnlyTools =
            findCatalogEntry(catalog, serverName, mcpConfig)?.readOnlyTools ||
            null;
          // Same name and same kind: a "Notion" signed in to in the browser
          // isn't the catalog's older Notion program.
          const kind = (c) => c?.transport || "stdio";
          const catalogEntry = (catalog || []).find(
            (entry) =>
              entry.name === serverName &&
              kind(entry.mcpConfig) === kind(mcpConfig),
          );
          // Built-ins have no command to refresh from the catalog.
          if (catalogEntry?.mcpConfig && !isBuiltinTransport(mcpConfig)) {
            const cat = catalogEntry.mcpConfig;
            if (cat.command) mcpConfig.command = cat.command;
            if (cat.args) mcpConfig.args = [...cat.args];
            if (cat.staticEnv) mcpConfig.staticEnv = cat.staticEnv;
            if (cat.tokenRefresh) mcpConfig.tokenRefresh = cat.tokenRefresh;
            if (cat.envMapping) {
              mcpConfig.envMapping = {
                ...mcpConfig.envMapping,
                ...cat.envMapping,
              };
            }
          }
        } catch (catalogErr) {
          // Non-fatal: proceed with saved config if catalog lookup fails
        }

        console.log(
          `[mcpController] Starting server: ${serverName} (transport: ${
            mcpConfig.transport || "stdio"
          })`,
        );

        // Create transport based on type
        let transport;
        // OAuth state, populated below for OAuth streamable_http servers.
        // When set, the connect step runs the interactive OAuth dance
        // (which builds its own transport) instead of the generic connect.
        let oauthProvider = null;
        let oauthUrl = null;
        if (isBuiltinTransport(mcpConfig)) {
          // Built-in provider (e.g. Web Fetch): runs inside Dash, linked to
          // the client in memory — no process to spawn, nothing to install.
          transport = await createBuiltinTransport(mcpConfig, credentials, {
            serverName,
          });
        } else if (isConnectorTransport(mcpConfig)) {
          // A connected account (DASH-351 spike): its allowed actions as
          // tools, linked in memory. Off without the connectors flag.
          transport = await createConnectorTransport({
            serverName,
            appId,
            mcpConfig,
            credentials,
          });
        } else if (mcpConfig.transport === "streamable_http") {
          // Remote HTTP transport - connect to a hosted MCP server
          const url = interpolate(mcpConfig.url, credentials);
          if (!url) {
            throw new Error("Streamable HTTP transport requires a URL");
          }

          if (mcpConfig.auth === "oauth" || mcpConfig.oauth) {
            // OAuth 2.0 server (e.g. Granola, Linear): authenticate via the
            // SDK's native OAuthClientProvider + browser flow + token
            // refresh. Transport is created during the connect dance below.
            oauthProvider = oauthProviderFor({
              win,
              appId,
              serverName,
              mcpConfig,
              credentials,
            });
            oauthUrl = new URL(url);
          } else {
            // Build request headers from headerTemplate
            const headers = {};
            if (mcpConfig.headerTemplate && credentials) {
              Object.entries(mcpConfig.headerTemplate).forEach(
                ([headerName, template]) => {
                  headers[headerName] = interpolate(template, credentials);
                },
              );
            }

            transport = new StreamableHTTPClientTransport(new URL(url), {
              requestInit: {
                headers,
              },
            });
          }
        } else {
          // stdio transport (default) - spawn a local child process
          const env = cleanEnvForChildProcess();
          if (mcpConfig.envMapping && credentials) {
            Object.entries(mcpConfig.envMapping).forEach(
              ([envVar, credentialKey]) => {
                if (credentials[credentialKey] !== undefined) {
                  env[envVar] = credentials[credentialKey];
                }
              },
            );
          }

          // Merge static env vars from mcpConfig (with ~ expansion)
          if (mcpConfig.staticEnv) {
            Object.entries(mcpConfig.staticEnv).forEach(([envVar, value]) => {
              env[envVar] = value.replace(/^~/, os.homedir());
            });
          }

          // Pre-start token refresh (e.g., Google OAuth)
          if (mcpConfig.tokenRefresh) {
            try {
              await refreshGoogleOAuthToken(mcpConfig.tokenRefresh);
            } catch (err) {
              console.warn(
                "[mcpController] Token refresh failed, continuing:",
                err.message,
              );
            }
          }

          // Build args - start with static args, then append dynamic args from credentials
          const args = [...(mcpConfig.args || [])];
          if (mcpConfig.argsMapping && credentials) {
            Object.entries(mcpConfig.argsMapping).forEach(
              ([credentialKey, config]) => {
                const value = credentials[credentialKey];
                if (value && config.type === "interpolate") {
                  // Its place is inside the args ("--repository {repoPath}").
                  for (let i = 0; i < args.length; i++) {
                    if (typeof args[i] !== "string") continue;
                    args[i] = args[i].split(config.placeholder).join(value);
                  }
                } else if (value) {
                  if (config.type === "split" && config.delimiter) {
                    args.push(
                      ...value
                        .split(config.delimiter)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    );
                  } else {
                    args.push(value);
                  }
                }
              },
            );
          }

          // Interpolate {{MCP_DIR}} in args to resolve local MCP server scripts
          const mcpDir = path.join(__dirname, "..", "mcp");
          for (let i = 0; i < args.length; i++) {
            if (
              typeof args[i] === "string" &&
              args[i].includes("{{MCP_DIR}}")
            ) {
              args[i] = args[i].replace(/\{\{MCP_DIR\}\}/g, mcpDir);
            }
          }

          const resolved = resolveNodeCommand(mcpConfig.command, env);
          transport = new StdioClientTransport({
            command: resolved.command,
            args,
            env: resolved.env,
            stderr: "pipe",
          });
          stderrTail = new StderrTail();
          if (transport.stderr) {
            transport.stderr.on("data", (chunk) => {
              stderrTail.push(chunk);
              process.stderr.write(chunk);
            });
          }
        }

        // Update status to connecting
        activeServers.set(key, {
          client: null,
          transport,
          tools: [],
          resources: [],
          status: STATUS.CONNECTING,
          workspaceId: workspaceId || null,
          serverName,
        });

        // Create / connect MCP client. OAuth servers run the interactive
        // connect → authorize → reconnect dance, which yields its own
        // client + transport (a fresh transport is required for the
        // authorized reconnect).
        let client;
        if (oauthProvider) {
          const oauthResult = await connectStreamableHttpWithOAuth(
            oauthUrl,
            oauthProvider,
          );
          client = oauthResult.client;
          transport = oauthResult.transport;
        } else {
          client = new Client({
            name: "dash",
            version: "1.0.0",
          });
          // Connect to the server
          await client.connect(transport);
        }

        // List available tools
        let tools = [];
        try {
          const toolsResult = await client.listTools();
          tools = markReadOnlyTools(toolsResult.tools || [], readOnlyTools);
        } catch (toolsError) {
          console.warn(
            `[mcpController] Could not list tools for ${serverName}:`,
            toolsError.message,
          );
        }

        // List available resources
        let resources = [];
        try {
          const resourcesResult = await client.listResources();
          resources = resourcesResult.resources || [];
        } catch (resourcesError) {
          // Resources are optional, many servers don't support them
        }

        const seen = { appId, name: serverName, mcpConfig, credentials, tools };
        noteConnectionTools({
          ...seen,
          version: client.getServerVersion?.()?.version,
        });

        // Store the active connection
        activeServers.set(key, {
          client,
          transport,
          tools,
          readOnlyTools,
          resources,
          status: STATUS.CONNECTED,
          workspaceId: workspaceId || null,
          serverName,
          // Signs in with OAuth: a 401 from it is about that sign-in.
          usesOAuth: !!oauthProvider,
          // To start it again when its connection changes.
          start: { win, pathScope, appId },
        });

        console.log(
          `[mcpController] Server connected: ${key} (${tools.length} tools, ${resources.length} resources)`,
        );
        noteProvider((issues) =>
          issues.resolveAsset({ kind: "provider", provider: serverName }),
        );

        return {
          success: true,
          serverName,
          tools,
          resources,
          status: STATUS.CONNECTED,
        };
      } catch (error) {
        console.error(
          `[mcpController] Error starting server ${serverName}:`,
          error,
        );

        // Detect Node v24+ ESM compatibility errors and provide actionable message
        let errorMessage = error.message;
        // A remote server that couldn't be reached: why, in plain words
        // (fetch only says "fetch failed"), and what fixes it.
        let fix = null;
        const network =
          mcpConfig && mcpConfig.transport === "streamable_http"
            ? describeNetworkFailure(
                error,
                interpolate(mcpConfig.url, credentials),
              )
            : null;
        if (network) {
          errorMessage = network.message;
          fix = network.fix || null;
        } else if (isNodeEsmError(error.message)) {
          errorMessage =
            "This MCP server is incompatible with your system Node.js version. " +
            "Install Node.js v22 (LTS) using nvm and restart the app.";
        } else {
          // "Connection closed" says nothing; use the server's own reason.
          errorMessage = describeStartFailure({
            serverName,
            message: error.message,
            stderr: stderrTail ? stderrTail.text() : "",
          });
        }

        if (isSavedProvider(win, appId, serverName)) {
          noteProvider((issues) =>
            issues.record(
              providerIssue({ provider: serverName, error: errorMessage }),
            ),
          );
        }
        // Mark as error state
        activeServers.set(key, {
          client: null,
          transport: null,
          tools: [],
          resources: [],
          status: STATUS.ERROR,
          error: errorMessage,
          ...(fix ? { fix } : {}),
          workspaceId: workspaceId || null,
          serverName,
        });

        return {
          error: true,
          message: errorMessage,
          ...(fix ? { fix } : {}),
          serverName,
          status: STATUS.ERROR,
        };
      } finally {
        pendingStarts.delete(key);
      }
    })();

    pendingStarts.set(key, startPromise);
    return startPromise;
  },

  /**
   * authorizeServer
   * Run the interactive OAuth 2.0 authorization flow on demand for a
   * custom streamable_http MCP server (the Settings "Authorize" button
   * and the re-auth banner). Opens the system browser, completes the
   * flow, and persists tokens encrypted. A subsequent startServer hits
   * the valid-token fast path with no browser.
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the provider/server name
   * @param {object} mcpConfig must be streamable_http with auth: "oauth"
   * @param {object} credentials decrypted credentials (for URL interpolation)
   * @param {string} appId application id (token storage namespace)
   * @returns {Promise<{ success, serverName, tools } | { error, message }>}
   */
  authorizeServer: async (win, serverName, mcpConfig, credentials, appId) => {
    try {
      if (
        !mcpConfig ||
        mcpConfig.transport !== "streamable_http" ||
        !(mcpConfig.auth === "oauth" || mcpConfig.oauth)
      ) {
        return {
          error: true,
          message: "Server is not configured for OAuth authorization",
        };
      }

      const url = interpolate(mcpConfig.url, credentials);
      if (!url) {
        return {
          error: true,
          message: "Streamable HTTP transport requires a URL",
        };
      }

      const oauthProvider = oauthProviderFor({
        win,
        appId,
        serverName,
        mcpConfig,
        credentials,
      });

      const { client } = await connectStreamableHttpWithOAuth(
        new URL(url),
        oauthProvider,
      );

      // Verify the connection by listing tools, then close — startServer
      // will reconnect later using the freshly stored tokens.
      let tools = [];
      try {
        const toolsResult = await client.listTools();
        tools = toolsResult.tools || [];
      } catch (_e) {
        // Tools optional for the auth check
      }
      try {
        await client.close();
      } catch (_e) {
        /* ignore close errors */
      }

      console.log(
        `[mcpController] OAuth authorization succeeded for ${serverName} (${tools.length} tools)`,
      );
      return { success: true, serverName, tools };
    } catch (error) {
      console.error(
        `[mcpController] OAuth authorization failed for ${serverName}:`,
        error,
      );
      // Couldn't reach it at all: why, in plain words.
      const network = describeNetworkFailure(
        error,
        interpolate(mcpConfig && mcpConfig.url, credentials),
      );
      return network
        ? {
            error: true,
            message: network.message,
            ...(network.fix ? { fix: network.fix } : {}),
          }
        : { error: true, message: error.message };
    }
  },

  /**
   * A screen (a dashboard, a widget preview) starts a server it uses: it's
   * counted, so another screen letting it go doesn't stop it under this
   * one. Each screen counts once (its widgets share it in the renderer).
   */
  startServerForScreen: async (win, serverName, ...rest) => {
    // rest: mcpConfig, credentials, workspaceId, pathScope, appId
    const key = serverKey(rest[2], serverName);
    screenHolds.set(key, (screenHolds.get(key) || 0) + 1);
    if (screenStops.has(key)) {
      clearTimeout(screenStops.get(key));
      screenStops.delete(key);
    }
    return mcpController.startServer(win, serverName, ...rest);
  },

  /**
   * A screen lets a server go: it stops only when no screen uses it — a
   * preview closing can't stop the one the next preview just started.
   */
  stopServerForScreen: async (win, serverName, workspaceId) => {
    const key = serverKey(workspaceId, serverName);
    const left = (screenHolds.get(key) || 0) - 1;
    if (left > 0) {
      screenHolds.set(key, left);
      return { success: true, serverName, stillInUse: true };
    }
    screenHolds.delete(key);
    // A moment later, and only if no screen took it back meanwhile — a
    // screen mounted twice (dev) or a preview replaced by the next one
    // starts it again right away.
    const timer = setTimeout(() => {
      screenStops.delete(key);
      if ((screenHolds.get(key) || 0) > 0) return;
      mcpController.stopServer(win, serverName, workspaceId).catch(() => {});
    }, SCREEN_STOP_DELAY_MS);
    if (timer && typeof timer.unref === "function") timer.unref();
    screenStops.set(key, timer);
    return { success: true, serverName, stopping: true };
  },

  /**
   * stopServer
   * Stop a running MCP server
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the server to stop
   * @param {string|null} workspaceId active workspace id (Slice 3a)
   * @returns {{ success, serverName } | { error, message }}
   */
  stopServer: async (win, serverName, workspaceId) => {
    const key = serverKey(workspaceId, serverName);
    // Stopped outright (a test, a failed sign-in): no screen holds it now.
    screenHolds.delete(key);
    try {
      // Wait for any in-flight start to finish before stopping
      if (pendingStarts.has(key)) {
        try {
          await pendingStarts.get(key);
        } catch (e) {
          /* stopping anyway */
        }
      }

      const server = activeServers.get(key);
      if (!server) {
        return {
          success: true,
          serverName,
          message: "Server was not running",
        };
      }

      console.log(`[mcpController] Stopping server: ${key}`);
      // A start meanwhile mustn't be handed this one as "connected".
      server.status = STATUS.DISCONNECTED;

      // Close the client connection
      if (server.client) {
        try {
          await server.client.close();
        } catch (closeError) {
          console.warn(
            `[mcpController] Error closing client for ${key}:`,
            closeError.message,
          );
        }
      }

      // Unless a new one took its place while this one closed.
      if (activeServers.get(key) === server) activeServers.delete(key);

      console.log(`[mcpController] Server stopped: ${key}`);

      return {
        success: true,
        serverName,
      };
    } catch (error) {
      console.error(`[mcpController] Error stopping server ${key}:`, error);
      // Clean up anyway
      activeServers.delete(key);
      return {
        error: true,
        message: error.message,
      };
    }
  },

  /**
   * callTool
   * Call a tool on a running MCP server
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the server to call the tool on
   * @param {string} toolName the tool to call
   * @param {object} args arguments for the tool
   * @param {Array<string>} allowedTools optional whitelist of allowed tool names
   * @param {string|null} widgetId the widget originating the call (Slice 1+2)
   * @param {string|null} workspaceId the active workspace (Slice 3a) — used
   *                       to scope the server process per workspace.
   *                       Slice 3b will tie path scope to this id.
   * @returns {{ result } | { error, message }}
   */
  callTool: async (
    win,
    serverName,
    toolName,
    args,
    allowedTools = null,
    widgetId = null,
    workspaceId = null,
    token = null,
  ) => {
    const key = serverKey(workspaceId, serverName);
    let server = null;
    try {
      // Per-widget manifest gate. Activated by the
      // security.enforceWidgetMcpPermissions setting. When enabled
      // and a widgetId is supplied, the widget's persisted grant
      // determines what tools and paths are allowed.
      //
      // JIT consent: when security.enableJitConsent is also on, the
      // gate escalates "no grant" denials into a runtime prompt
      // (jitConsent.requestApproval → renderer modal → grant write +
      // re-evaluate). Other denial reasons (path traversal, malformed
      // args, etc.) stay synchronous.
      //
      // **Order: gate runs BEFORE the server-connected check.** A
      // permission denial is a semantic answer ("you can't ask for
      // this"); a server-not-connected error is operational state
      // ("we couldn't reach the thing"). Running the gate first
      // (a) lets JIT prompt even when the server isn't started yet —
      // critical for testability and for first-call scenarios where
      // startServer happens after the gate decides — and (b) avoids
      // leaking server-running state through error timing to a
      // probing widget that doesn't have permission anyway.
      // Slice 1 (additive): if a mount token is supplied it's the
      // trusted identity source; widgetId is verified-or-overwritten
      // inside the gate via mountTokenRegistry. Gate gets to run
      // whenever EITHER token or widgetId is present.
      if (isWidgetPermissionEnforcementEnabled() && (widgetId || token)) {
        const gateReq = { widgetId, token, serverName, toolName, args };
        const gate = isJitConsentEnabled()
          ? await gateToolCallWithJit(gateReq, { enableJit: true })
          : gateToolCall(gateReq);
        if (!gate.allow) {
          throw new Error(`Widget permission gate: ${gate.reason}`);
        }
      }

      server = activeServers.get(key);
      // Restarting (its connection was just changed): the call waits for it.
      if ((!server || !server.client) && pendingStarts.has(key)) {
        await pendingStarts.get(key);
        server = activeServers.get(key);
      }
      if (!server || !server.client) {
        throw new Error(`Server not connected: ${key}`);
      }

      // Legacy renderer-supplied allowedTools whitelist. Kept for
      // backward compatibility with callers that pre-date the
      // manifest-based gate. Once the manifest gate is enforced
      // everywhere, this can be removed.
      if (allowedTools && !allowedTools.includes(toolName)) {
        throw new Error(
          `Tool "${toolName}" is not in the allowed tools list for this widget. Allowed: ${allowedTools.join(
            ", ",
          )}`,
        );
      }

      // Checked against the tool's own schema: a tool it doesn't have or a
      // required input left out is said plainly, before anything is sent.
      let argProblem = checkToolArgs(server.tools, toolName, args, {
        strict: false,
      });
      // Not in the tools it listed at start: it may have gained it since
      // (a hosted server names tools per index) — ask once more.
      if (
        argProblem &&
        !(server.tools || []).some((t) => t && t.name === toolName) &&
        typeof server.client.listTools === "function"
      ) {
        try {
          const fresh = await server.client.listTools();
          server.tools = markReadOnlyTools(
            fresh.tools || [],
            server.readOnlyTools,
          );
          argProblem = checkToolArgs(server.tools, toolName, args, {
            strict: false,
          });
        } catch (_e) {
          argProblem = null; // couldn't ask: let the server answer
        }
      }
      if (argProblem) throw new Error(argProblem);

      const doCall = async () => {
        console.log(`[mcpController] Calling tool: ${key}/${toolName}`);
        const result = await countCall(server, () =>
          server.client.callTool({
            name: toolName,
            arguments: args || {},
          }),
        );
        return {
          success: true,
          result,
        };
      };

      // Cache read-only tool calls with in-flight dedup. Cache key is
      // scoped per (workspace, server, tool, args) so two workspaces
      // calling the same read on the same server type don't share a
      // cached response — they're separate processes with potentially
      // different scopes (Slice 3b will make that explicit).
      if (isReadOnlyTool(toolName)) {
        const cacheKey = `mcp:${key}:${toolName}:${JSON.stringify(args || {})}`;
        // Awaited (here and below) so a failed call lands in the catch.
        return await responseCache.get(cacheKey, doCall, {
          ttl: DEFAULT_TOOL_CACHE_TTL,
        });
      }

      // Write/mutation: invalidate any cached reads for this server
      // (safest default — broad invalidation when state changes)
      responseCache.invalidatePrefix(`mcp:${key}:`);
      return await doCall();
    } catch (error) {
      console.error(
        `[mcpController] Error calling tool ${serverName}/${toolName}:`,
        error,
      );
      const expired = await signInExpired(
        error,
        win,
        serverName,
        workspaceId,
        server,
      );
      return {
        error: true,
        message: expired || error.message,
      };
    }
  },

  /**
   * listTools
   * List available tools for a running MCP server
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the server name
   * @param {string|null} workspaceId active workspace id (Slice 3a)
   * @returns {{ tools } | { error, message }}
   */
  listTools: async (win, serverName, workspaceId) => {
    const key = serverKey(workspaceId, serverName);
    let server = null;
    try {
      server = activeServers.get(key);
      if (!server || !server.client) {
        throw new Error(`Server not connected: ${key}`);
      }

      // Refresh tool list from server
      const toolsResult = await server.client.listTools();
      const tools = markReadOnlyTools(
        toolsResult.tools || [],
        server.readOnlyTools,
      );

      // Update cached tools
      server.tools = tools;

      return {
        success: true,
        tools,
      };
    } catch (error) {
      console.error(
        `[mcpController] Error listing tools for ${serverName}:`,
        error,
      );
      const expired = await signInExpired(
        error,
        win,
        serverName,
        workspaceId,
        server,
      );
      return {
        error: true,
        message: expired || error.message,
      };
    }
  },

  /**
   * listResources
   * List available resources for a running MCP server
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the server name
   * @param {string|null} workspaceId active workspace id (Slice 3a)
   * @returns {{ resources } | { error, message }}
   */
  listResources: async (win, serverName, workspaceId) => {
    const key = serverKey(workspaceId, serverName);
    try {
      const server = activeServers.get(key);
      if (!server || !server.client) {
        throw new Error(`Server not connected: ${key}`);
      }

      const resourcesResult = await server.client.listResources();
      const resources = resourcesResult.resources || [];

      // Update cached resources
      server.resources = resources;

      return {
        success: true,
        resources,
      };
    } catch (error) {
      console.error(
        `[mcpController] Error listing resources for ${serverName}:`,
        error,
      );
      return {
        error: true,
        message: error.message,
      };
    }
  },

  /**
   * readResource
   * Read a specific resource from a running MCP server
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the server name
   * @param {string} uri the resource URI
   * @param {string|null} workspaceId active workspace id (Slice 3a)
   * @returns {{ resource } | { error, message }}
   */
  readResource: async (win, serverName, uri, workspaceId) => {
    const key = serverKey(workspaceId, serverName);
    try {
      const server = activeServers.get(key);
      if (!server || !server.client) {
        throw new Error(`Server not connected: ${key}`);
      }

      const result = await server.client.readResource({ uri });

      return {
        success: true,
        resource: result,
      };
    } catch (error) {
      console.error(
        `[mcpController] Error reading resource ${uri} from ${serverName}:`,
        error,
      );
      return {
        error: true,
        message: error.message,
      };
    }
  },

  /**
   * getServerStatus
   * Get the connection status of a server
   *
   * @param {BrowserWindow} win the main window
   * @param {string} serverName the server name
   * @returns {{ status, tools, error }}
   */
  getServerStatus: (win, serverName, workspaceId) => {
    const key = serverKey(workspaceId, serverName);
    const server = activeServers.get(key);
    if (!server) {
      return {
        serverName,
        status: STATUS.DISCONNECTED,
        tools: [],
        resources: [],
      };
    }

    return {
      serverName,
      status: server.status,
      tools: server.tools || [],
      resources: server.resources || [],
      error: server.error || null,
    };
  },

  /**
   * getCatalog
   * Load the MCP server seed catalog
   *
   * @param {BrowserWindow} win the main window
   * @returns {{ catalog } | { error, message }}
   */
  getCatalog: (win) => {
    try {
      const catalogPath = path.join(
        __dirname,
        "..",
        "mcp",
        "mcpServerCatalog.json",
      );

      if (!fs.existsSync(catalogPath)) {
        return {
          catalog: [],
        };
      }

      const catalogData = fs.readFileSync(catalogPath, "utf8");
      const catalog = JSON.parse(catalogData);

      return {
        success: true,
        catalog: [...(catalog.servers || []), ...connectorCatalog()],
      };
    } catch (error) {
      console.error("[mcpController] Error loading catalog:", error);
      return {
        error: true,
        message: error.message,
        catalog: [],
      };
    }
  },

  /**
   * getKnownExternalCatalog
   * Load the curated allow-list of MCP servers known to exist outside the
   * built-in catalog. Used by the AI Widget Builder to suggest installable
   * servers and as the trust boundary for `install_known_mcp_server` —
   * the install tool will reject any id that doesn't appear here.
   *
   * @returns {{ success, servers } | { error, message, servers }}
   */
  getKnownExternalCatalog: () => {
    try {
      const catalogPath = path.join(
        __dirname,
        "..",
        "mcp",
        "knownExternalMcpServers.json",
      );

      if (!fs.existsSync(catalogPath)) {
        return { success: true, servers: [] };
      }

      const catalogData = fs.readFileSync(catalogPath, "utf8");
      const catalog = JSON.parse(catalogData);

      return {
        success: true,
        servers: catalog.servers || [],
      };
    } catch (error) {
      console.error(
        "[mcpController] Error loading known-external catalog:",
        error,
      );
      return {
        error: true,
        message: error.message,
        servers: [],
      };
    }
  },

  /** Servers in the public MCP Registry, for Settings › Connections. */
  searchApps: (query) => require("../mcp/appSearch").searchApps(query),

  /**
   * listConnectedServers
   * Returns all connected servers with their cached tool lists.
   * Used by bots + the LLM tool picker to discover available MCP tools.
   *
   * `serverName` is the real server name and `workspaceId` its bucket
   * (null = no workspace) — activeServers is keyed "<workspace>::<server>",
   * and returning that compound key as `serverName` broke name matching.
   *
   * @returns {Array<{ serverName, workspaceId, tools, resources, status }>}
   */
  listConnectedServers: () =>
    connectedServersFromMap(activeServers, STATUS.CONNECTED),

  /**
   * runAuth
   * Run a one-shot auth command (e.g., OAuth browser flow) for an MCP server
   *
   * @param {BrowserWindow} win the main window
   * @param {object} mcpConfig { transport, command, args, envMapping }
   * @param {object} credentials decrypted credentials object
   * @param {object} authCommand { command, args }
   * @returns {{ success } | { error, message }}
   */
  runAuth: async (win, mcpConfig, credentials, authCommand) => {
    const { spawn } = require("child_process");

    const env = cleanEnvForChildProcess();

    // Pre-auth setup: copy credential files to expected locations
    if (authCommand.setup?.copyCredential) {
      const { from, to } = authCommand.setup.copyCredential;
      const sourcePath = credentials?.[from];
      if (sourcePath) {
        const destPath = to.replace(/^~/, os.homedir());
        const destDir = require("path").dirname(destPath);
        try {
          fs.mkdirSync(destDir, { recursive: true });
          fs.copyFileSync(sourcePath, destPath);
        } catch (err) {
          return {
            error: true,
            message: `Failed to copy OAuth keys: ${err.message}`,
          };
        }
      }
    }

    // Inject credentials as env vars using the same envMapping as startServer
    if (mcpConfig?.envMapping && credentials) {
      Object.entries(mcpConfig.envMapping).forEach(
        ([envVar, credentialKey]) => {
          if (credentials[credentialKey] !== undefined) {
            env[envVar] = credentials[credentialKey];
          }
        },
      );
    }

    // Merge static env vars from authCommand (e.g., AUTH_SERVER_PORT)
    if (authCommand.env) {
      Object.entries(authCommand.env).forEach(([key, value]) => {
        env[key] = value;
      });
    }

    // Merge static env vars from authCommand with ~ expansion
    if (authCommand.staticEnv) {
      Object.entries(authCommand.staticEnv).forEach(([key, value]) => {
        env[key] = value.replace(/^~/, os.homedir());
      });
    }

    // Interpolate {{MCP_DIR}} in authCommand args (same as startServer)
    const mcpDir = path.join(__dirname, "..", "mcp");
    const resolvedArgs = (authCommand.args || []).map((arg) =>
      typeof arg === "string" && arg.includes("{{MCP_DIR}}")
        ? arg.replace(/\{\{MCP_DIR\}\}/g, mcpDir)
        : arg,
    );

    return new Promise((resolve) => {
      const resolvedCmd = resolveNodeCommand(authCommand.command, env);
      const spawnCmd = IS_WINDOWS
        ? windowsQuote(resolvedCmd.command)
        : resolvedCmd.command;
      const spawnArgs = IS_WINDOWS
        ? resolvedArgs.map(windowsQuote)
        : resolvedArgs;
      const proc = spawn(spawnCmd, spawnArgs, {
        env: resolvedCmd.env,
        stdio: ["ignore", "pipe", "pipe"],
        // Needed so Windows can launch .cmd/.bat wrappers (npx.cmd, etc).
        shell: IS_WINDOWS,
      });

      let stdout = "";
      let stderr = "";
      proc.stdout.on("data", (data) => {
        stdout += data.toString();
      });
      proc.stderr.on("data", (data) => {
        stderr += data.toString();
      });

      const timeout = setTimeout(() => {
        proc.kill();
        resolve({ error: true, message: "Auth timed out (120s)" });
      }, 120000);

      proc.on("close", (code) => {
        clearTimeout(timeout);
        if (code === 0) {
          resolve({ success: true });
        } else {
          const detail = stderr.trim() || stdout.trim() || "";
          // Detect Node v24+ ESM compatibility errors and provide actionable message
          if (isNodeEsmError(detail)) {
            resolve({
              error: true,
              message:
                "This MCP server is incompatible with your system Node.js version. " +
                "Install Node.js v22 (LTS) using nvm and restart the app.",
            });
            return;
          }
          resolve({
            error: true,
            message: `Auth exited with code ${code}${detail ? ": " + detail : ""}`,
          });
        }
      });

      proc.on("error", (err) => {
        clearTimeout(timeout);
        resolve({ error: true, message: err.message });
      });
    });
  },

  /**
   * stopAllServers
   * Stop all running MCP servers (called on app quit)
   */
  stopAllServers: async () => {
    // Wait for any in-flight starts to settle before stopping
    if (pendingStarts.size > 0) {
      await Promise.allSettled([...pendingStarts.values()]);
    }

    console.log(
      `[mcpController] Stopping all servers (${activeServers.size} active)`,
    );
    const promises = [];
    // Slice 3a: keys are compound `(workspaceId, serverName)`. Parse
    // to call stopServer with the original args.
    for (const [key] of activeServers) {
      const { workspaceId, serverName } = parseServerKey(key);
      promises.push(mcpController.stopServer(null, serverName, workspaceId));
    }
    await Promise.allSettled(promises);
    console.log("[mcpController] All servers stopped");
  },

  /**
   * stopServersForWorkspace
   * Stop every server keyed under the given workspaceId. Called when
   * a workspace unmounts so its scoped MCP processes don't leak.
   *
   * @param {string} workspaceId the workspace whose servers to stop
   */
  stopServersForWorkspace: async (workspaceId) => {
    if (!workspaceId) return;
    const promises = [];
    for (const [key] of activeServers) {
      const parsed = parseServerKey(key);
      if (parsed.workspaceId !== workspaceId) continue;
      promises.push(
        mcpController.stopServer(null, parsed.serverName, workspaceId),
      );
    }
    if (promises.length === 0) return;
    console.log(
      `[mcpController] Stopping ${promises.length} server(s) for workspace ${workspaceId}`,
    );
    await Promise.allSettled(promises);
  },
};

module.exports = mcpController;
module.exports._screenStopDelay = () => SCREEN_STOP_DELAY_MS;
// A connection was saved or deleted: its running copies follow.
followChanges({ activeServers, pendingStarts, mcpController, responseCache });

module.exports.refreshGoogleOAuthToken = refreshGoogleOAuthToken;
