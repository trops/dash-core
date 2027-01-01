/**
 * mcpDashServerController.js
 *
 * Manages the hosted MCP server that exposes Dash capabilities to external
 * LLM clients (Claude Desktop, ChatGPT, etc.) via Streamable HTTP transport.
 *
 * This is the MCP *server* — distinct from mcpController.js which is the
 * MCP *client* that connects to external tool servers for widgets.
 *
 * Architecture:
 *   - Node https server bound to 127.0.0.1 (localhost only)
 *   - Other computers the user lets in have their own (networkListener.js)
 *   - Auto-generated self-signed TLS certificate for localhost
 *   - StreamableHTTPServerTransport from @modelcontextprotocol/sdk
 *   - McpServer registers tools and resources
 *   - Bearer token authentication on all requests
 *   - Rate limiting via token bucket (60 req/min)
 */
const https = require("https");
const { randomUUID } = require("crypto");
const { BrowserWindow } = require("electron");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StreamableHTTPServerTransport,
} = require("@modelcontextprotocol/sdk/server/streamableHttp.js");

const settingsController = require("./settingsController");
const { getOrCreateCert, getOrCreateNetworkCert } = require("../mcp/tlsCert");
const {
  createAllowedComputers,
  fileStore,
} = require("../mcp/allowedComputers");
const {
  NETWORK_TOOLS,
  createNetworkListener,
} = require("../mcp/networkListener");

// Tool-name prefixes that indicate a mutation. After a successful call
// to any of these, the renderer is notified via "dash-mcp:state-changed"
// so it can refresh the relevant UI slice (themes, dashboards, widgets,
// providers, etc.) without requiring a manual reload.
const MUTATING_PREFIXES = [
  "create_",
  "add_",
  "remove_",
  "delete_",
  "update_",
  "apply_",
  "install_",
  "move_",
  "set_",
  "configure_",
];

function isMutatingTool(name) {
  return MUTATING_PREFIXES.some((p) => name.startsWith(p));
}

function broadcastStateChanged(toolName, result) {
  // Best-effort parse of the tool's first text content block. MCP tool
  // results are of shape { content: [{ type: "text", text: "<json>" }] }.
  // Expose the parsed JSON as `result` so renderers can act on specifics
  // (e.g. the new dashboard ID from create_dashboard) without a round
  // trip back to fetch state.
  let parsed = null;
  try {
    const firstText = result?.content?.find?.((c) => c.type === "text")?.text;
    if (firstText) parsed = JSON.parse(firstText);
  } catch {
    /* leave null */
  }
  const payload = { toolName, result: parsed };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      try {
        win.webContents.send("dash-mcp:state-changed", payload);
      } catch {
        /* ignore */
      }
    }
  }
}

// --- State ---
let mcpServer = null;
let httpsServer = null;

// Where the server's certificate is kept (tlsCert.js), or null before
// the first start made it.
function certPathOf() {
  try {
    const { app } = require("electron");
    const path = require("path");
    const fs = require("fs");
    const p = path.join(app.getPath("userData"), "certs", "cert.pem");
    return fs.existsSync(p) ? p : null;
  } catch (_e) {
    return null;
  }
}
let transport = null;
let startTime = null;
let connectionCount = 0;
let activeWin = null;

// --- Rate Limiting ---
const RATE_LIMIT = 60; // requests per minute
const RATE_WINDOW = 60 * 1000; // 1 minute in ms
const rateBuckets = new Map(); // ip -> { count, resetAt }

function isRateLimited(ip) {
  const now = Date.now();
  let bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW };
    rateBuckets.set(ip, bucket);
  }
  bucket.count++;
  return bucket.count > RATE_LIMIT;
}

// Clean up stale buckets periodically
let cleanupInterval = null;
function startCleanup() {
  if (cleanupInterval) return;
  cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [ip, bucket] of rateBuckets) {
      if (now > bucket.resetAt) rateBuckets.delete(ip);
    }
  }, RATE_WINDOW);
}
function stopCleanup() {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
  }
  rateBuckets.clear();
}

// --- Tool, Resource & Prompt Registration ---
// These are populated by other modules (DASH-78, DASH-79, etc.)
// Each entry: { name, description, inputSchema, handler }
const registeredTools = [];
const registeredResources = [];
// Each entry: { name, description, args, handler }
const registeredPrompts = [];

/**
 * Register a tool to be exposed via the MCP server.
 * Call this before starting the server (or restart after registering).
 */
function registerTool(toolDef) {
  registeredTools.push(toolDef);
}

/**
 * Register a resource to be exposed via the MCP server.
 */
function registerResource(resourceDef) {
  registeredResources.push(resourceDef);
}

/**
 * Register a prompt to be exposed via the MCP server.
 * Prompts are guided entry points that LLM clients display as suggested actions.
 */
function registerPrompt(promptDef) {
  registeredPrompts.push(promptDef);
}

const z = require("zod");
const { jsonSchemaToZod } = require("../mcp/jsonSchemaToZod");
const {
  isToolOn,
  offMessage,
  listToolSwitches,
  withSwitch,
} = require("../mcp/toolSwitches");

/** The user's tool switches (Settings › MCP Server › Tools), read fresh. */
function readToolSwitches() {
  try {
    return getMcpServerSettings(activeWin).tools || {};
  } catch (_e) {
    // Unreadable settings: the defaults (the bot tools stay off).
    return {};
  }
}

/**
 * Apply all registered tools, resources, and prompts to the McpServer instance.
 * A tool that's turned off isn't offered (DASH-37).
 *
 * @param {McpServer} server
 * @param {{ only?: string[] }} [options]  only these tools, and no resources
 *   or prompts (other computers, DASH-371)
 */
function applyRegistrations(server, { only = null } = {}) {
  const switches = readToolSwitches();
  for (const tool of registeredTools) {
    if (only && !only.includes(tool.name)) continue;
    if (!isToolOn(tool.name, registeredTools, switches)) continue;
    const zodSchema = jsonSchemaToZod(tool.inputSchema);
    // Turned off since this request's server was made, or called anyway:
    // it refuses.
    const guarded = async (...args) =>
      isToolOn(tool.name, registeredTools, readToolSwitches())
        ? tool.handler(...args)
        : {
            content: [{ type: "text", text: offMessage(tool.name) }],
            isError: true,
          };
    // Wrap mutating tool handlers so a successful invocation broadcasts
    // "dash-mcp:state-changed" to all renderer windows. Read-only tools
    // (list_, get_, search_) are passed through unwrapped, and so are
    // tools registered `quiet` (the bot tools): what they change reaches
    // the app through its own events, and the broadcast remounts the
    // whole stage (closing Needs you as a bot change arrives, DASH-43).
    const mutating = !tool.quiet && isMutatingTool(tool.name);
    const handler = mutating
      ? async (...args) => {
          const result = await guarded(...args);
          if (result && !result.isError) {
            broadcastStateChanged(tool.name, result);
          }
          return result;
        }
      : guarded;
    // server.tool() expects a raw Zod shape (e.g. { name: z.string() }),
    // NOT a z.object() wrapper. Extract .shape from the Zod object.
    server.tool(tool.name, tool.description, zodSchema.shape || {}, handler);
  }
  if (only) return;
  for (const resource of registeredResources) {
    server.resource(
      resource.name,
      resource.uri,
      resource.metadata || {},
      resource.handler,
    );
  }
  for (const prompt of registeredPrompts) {
    if (prompt.args && Object.keys(prompt.args).length > 0) {
      // Prompt with arguments — use the 4-arg overload
      // Build a Zod-compatible arg schema from our plain arg definitions
      const shape = {};
      for (const [key, def] of Object.entries(prompt.args)) {
        shape[key] = def.required
          ? z.string().describe(def.description)
          : z.string().optional().describe(def.description);
      }
      server.prompt(prompt.name, prompt.description, shape, prompt.handler);
    } else {
      // Prompt with no arguments — use the 2-arg overload
      server.prompt(prompt.name, prompt.description, prompt.handler);
    }
  }
}

// --- Settings Helpers ---
function getMcpServerSettings(win) {
  const result = settingsController.getSettingsForApplication(win);
  const settings = result?.settings || {};
  return settings.mcpDashServer || {};
}

function saveMcpServerSettings(win, mcpSettings) {
  const result = settingsController.getSettingsForApplication(win);
  const settings = result?.settings || {};
  settings.mcpDashServer = mcpSettings;
  settingsController.saveSettingsForApplication(win, settings);
}

// --- App ID Resolution ---
/**
 * Resolve the appId: the one recorded at startup, else scan the
 * userData/Dashboard directory for subdirectories containing
 * workspaces.json. Falls back to the default.
 */
function resolveAppId() {
  // The appId recorded at startup is the real one; scanning is the
  // fallback for hosts that never record it.
  const recorded = require("../profile/activeProfile").getAppId();
  if (recorded) return recorded;
  const { app } = require("electron");
  const fs = require("fs");
  const path = require("path");
  const dashboardDir = path.join(app.getPath("userData"), "Dashboard");
  try {
    const entries = fs.readdirSync(dashboardDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const wsFile = path.join(dashboardDir, entry.name, "workspaces.json");
        if (fs.existsSync(wsFile)) {
          return entry.name;
        }
      }
    }
  } catch (e) {
    // Directory may not exist yet
  }
  return "@trops/dash-electron";
}

/**
 * Get the current server context (win + appId) for tool handlers.
 * Returns null if the server is not running.
 */
function getServerContext() {
  if (!activeWin) return null;
  return { win: activeWin, appId: resolveAppId() };
}

// --- Other computers (DASH-371) ---
// Made when first needed: the keychain and userData aren't ready on require.
let others = null;
// The stop in progress: a start waits for it, so reopening Dash's window just
// after closing it doesn't find the server "already running" and then lose it.
let stopping = null;
function otherComputers() {
  if (others) return others;
  const { app, safeStorage } = require("electron");
  const path = require("path");
  const { createSecretBox } = require("../bots/secretBox");
  const userData = app.getPath("userData");
  const certFor = (address) =>
    getOrCreateNetworkCert(path.join(userData, "certs"), address);
  const computers = createAllowedComputers({
    ...fileStore(path.join(userData, "other-computers.json")),
    secretBox: createSecretBox(safeStorage),
  });
  const listener = createNetworkListener({
    computers,
    certFor,
    handle: answerOtherComputer,
  });
  others = { computers, listener, certFor };
  return others;
}

/** One MCP request from another computer: NETWORK_TOOLS, answered as JSON. */
async function answerOtherComputer(req, res, body) {
  const reqServer = new McpServer({ name: "dash-electron", version: "1.0.0" });
  applyRegistrations(reqServer, { only: NETWORK_TOOLS });
  const reqTransport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    reqServer.close().catch(() => {});
  });
  // The SDK refuses a request that doesn't say it takes a stream too, which a
  // plain web request doesn't. It reads the raw headers.
  req.rawHeaders = req.rawHeaders
    .filter((_v, i, all) => all[i - (i % 2)].toLowerCase() !== "accept")
    .concat("Accept", "application/json, text/event-stream");
  await reqServer.connect(reqTransport);
  await reqTransport.handleRequest(req, res, body);
}

/** What Settings shows. Never a key. */
function otherComputersState() {
  const { computers, listener, certFor } = otherComputers();
  const { on, computers: list } = computers.list();
  const { listening, problem, address, port, moved } = listener.status();
  let certificate = null;
  if (on && address) {
    try {
      certificate = certFor(address).cert;
    } catch (err) {
      console.error("[mcpDashServer] No certificate:", err && err.message);
    }
  }
  return {
    on,
    running: !!httpsServer,
    listening,
    problem,
    moved,
    url: address ? `https://${address}:${port}/mcp` : null,
    certificate,
    computers: list.map(({ id, name, address: a, lastUsedAt }) => ({
      id,
      name,
      address: a,
      lastUsedAt,
    })),
  };
}

// --- Controller ---
const mcpDashServerController = {
  /**
   * Start the MCP Dash server.
   * @param {BrowserWindow} win
   * @param {Object} options - { port?: number }
   */
  startServer: async (win, options = {}) => {
    if (stopping) await stopping;
    if (httpsServer) {
      return {
        success: false,
        error: "Server is already running",
      };
    }

    try {
      const serverSettings = getMcpServerSettings(win);
      const port = options.port || serverSettings.port || 3141;
      const token =
        serverSettings.token || mcpDashServerController.getOrCreateToken(win);

      // Create McpServer
      mcpServer = new McpServer({
        name: "dash-electron",
        version: "1.0.0",
      });

      // Generate or load TLS certificate
      const { app } = require("electron");
      const path = require("path");
      const certsDir = path.join(app.getPath("userData"), "certs");
      const tlsCert = getOrCreateCert(certsDir);

      // Apply registered tools and resources
      applyRegistrations(mcpServer);

      // Create HTTPS server with auth and rate limiting
      httpsServer = https.createServer(
        { key: tlsCert.key, cert: tlsCert.cert },
        async (req, res) => {
          const ip = req.socket.remoteAddress || req.connection.remoteAddress;

          // Rate limiting
          if (isRateLimited(ip)) {
            res.writeHead(429, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Rate limit exceeded" }));
            return;
          }

          // Bearer token auth
          const authHeader = req.headers.authorization;
          if (!authHeader || authHeader !== `Bearer ${token}`) {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Unauthorized" }));
            return;
          }

          // Handle MCP requests on /mcp path
          if (req.url === "/mcp" || req.url?.startsWith("/mcp")) {
            try {
              // Stateless mode: create a fresh server + transport per request
              const reqServer = new McpServer({
                name: "dash-electron",
                version: "1.0.0",
              });
              applyRegistrations(reqServer);
              const reqTransport = new StreamableHTTPServerTransport({
                sessionIdGenerator: undefined,
              });
              await reqServer.connect(reqTransport);
              connectionCount++;
              await reqTransport.handleRequest(req, res);
            } catch (err) {
              console.error("[mcpDashServer] Error handling MCP request:", err);
              if (!res.headersSent) {
                res.writeHead(500, {
                  "Content-Type": "application/json",
                });
                res.end(
                  JSON.stringify({
                    error: "Internal server error",
                  }),
                );
              }
            }
          } else {
            // Health check endpoint
            if (req.url === "/health" && req.method === "GET") {
              res.writeHead(200, {
                "Content-Type": "application/json",
              });
              res.end(
                JSON.stringify({
                  status: "ok",
                  server: "dash-electron-mcp",
                  version: "1.0.0",
                }),
              );
              return;
            }
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Not found" }));
          }
        },
      );

      // Bind to localhost only
      await new Promise((resolve, reject) => {
        httpsServer.on("error", (err) => {
          httpsServer = null;
          mcpServer = null;
          // Other computers connect only while this server runs.
          if (others) others.listener.stop();
          if (err.code === "EADDRINUSE") {
            reject(
              new Error(
                `Port ${port} is already in use. Choose a different port in Settings.`,
              ),
            );
          } else {
            reject(err);
          }
        });
        httpsServer.listen(port, "127.0.0.1", () => {
          resolve();
        });
      });

      startTime = Date.now();
      connectionCount = 0;
      activeWin = win;
      startCleanup();

      // Save enabled state
      saveMcpServerSettings(win, {
        ...serverSettings,
        enabled: true,
        port,
        token,
      });

      // Other computers, if the user lets them. A problem there is shown in
      // Settings and never stops this server.
      try {
        await otherComputers().listener.start();
      } catch (err) {
        console.error("[mcpDashServer] Other computers:", err && err.message);
      }

      console.log(
        `[mcpDashServer] Server started on https://127.0.0.1:${port}/mcp`,
      );

      return {
        success: true,
        port,
        url: `https://127.0.0.1:${port}/mcp`,
      };
    } catch (err) {
      console.error("[mcpDashServer] Failed to start server:", err);
      httpsServer = null;
      mcpServer = null;
      return {
        success: false,
        error: err.message,
      };
    }
  },

  /**
   * Stop the MCP Dash server.
   */
  stopServer: async (win) => {
    if (stopping) await stopping;
    if (!httpsServer) {
      return { success: true, message: "Server was not running" };
    }

    let stopped;
    stopping = new Promise((resolve) => (stopped = resolve));
    const main = httpsServer;
    try {
      stopCleanup();
      if (others) await others.listener.stop();

      await new Promise((resolve) => {
        main.close(() => resolve());
        // Force close after 5 seconds
        setTimeout(() => resolve(), 5000);
      });

      if (mcpServer) {
        try {
          await mcpServer.close();
        } catch (e) {
          // Ignore close errors
        }
      }

      httpsServer = null;
      mcpServer = null;
      transport = null;
      startTime = null;
      connectionCount = 0;
      activeWin = null;

      // Update settings
      if (win) {
        const serverSettings = getMcpServerSettings(win);
        saveMcpServerSettings(win, {
          ...serverSettings,
          enabled: false,
        });
      }

      console.log("[mcpDashServer] Server stopped");
      return { success: true };
    } catch (err) {
      console.error("[mcpDashServer] Error stopping server:", err);
      return { success: false, error: err.message };
    } finally {
      stopping = null;
      stopped();
    }
  },

  /**
   * Restart the server (stop + start).
   */
  restartServer: async (win, options = {}) => {
    await mcpDashServerController.stopServer(win);
    return mcpDashServerController.startServer(win, options);
  },

  /**
   * Get server status.
   */
  getStatus: (win) => {
    const serverSettings = getMcpServerSettings(win);
    return {
      running: !!httpsServer,
      enabled: serverSettings.enabled || false,
      port: serverSettings.port || 3141,
      connectionCount,
      uptime: startTime ? Math.floor((Date.now() - startTime) / 1000) : 0,
      toolCount: registeredTools.length,
      resourceCount: registeredResources.length,
      // Its self-made certificate: a client trusts it through
      // NODE_EXTRA_CA_CERTS (Settings › MCP Server shows how).
      certPath: certPathOf(),
    };
  },

  /**
   * Get or create the bearer token.
   */
  getOrCreateToken: (win) => {
    const serverSettings = getMcpServerSettings(win);
    if (serverSettings.token) {
      return serverSettings.token;
    }
    const token = randomUUID();
    saveMcpServerSettings(win, { ...serverSettings, token });
    return token;
  },

  /**
   * Auto-start server if enabled in settings.
   * Called from dash-electron on app ready.
   */
  autoStart: async (win) => {
    const serverSettings = getMcpServerSettings(win);
    if (serverSettings.enabled) {
      console.log("[mcpDashServer] Auto-starting server...");
      return mcpDashServerController.startServer(win, {
        port: serverSettings.port,
      });
    }
    return { success: false, message: "Server not enabled" };
  },

  /**
   * Settings › MCP Server › Tools: every tool with its switch, in groups
   * (DASH-37): [{ name, description, group, groupLabel, on, defaultOff }].
   */
  listTools: (win) =>
    listToolSwitches(registeredTools, getMcpServerSettings(win).tools || {}),

  /** Turn one tool on or off; returns the new list. */
  setToolOn: (win, name, on) => {
    const serverSettings = getMcpServerSettings(win);
    const next = withSwitch(
      registeredTools,
      serverSettings.tools || {},
      String(name || ""),
      on,
    );
    if (!next) throw new Error(`No MCP tool named "${name}".`);
    saveMcpServerSettings(win, { ...serverSettings, tools: next });
    return mcpDashServerController.listTools(win);
  },

  /** Is a tool on right now? (A handler's own check — defence in depth.) */
  isToolOn: (name) => isToolOn(name, registeredTools, readToolSwitches()),

  // --- Settings › MCP Server › Other computers (DASH-371) ---
  getOtherComputers: () => otherComputersState(),

  setOtherComputersOn: async (on) => {
    const { computers, listener } = otherComputers();
    computers.setOn(on);
    await listener.sync();
    return otherComputersState();
  },

  /** { ok, field?, error?, state } */
  addOtherComputer: async ({ name, address } = {}) => {
    const { computers, listener } = otherComputers();
    const { ok, field, error } = computers.add({ name, address });
    if (ok) await listener.sync();
    return { ok, field, error, state: otherComputersState() };
  },

  removeOtherComputer: async (id) => {
    const { computers, listener } = otherComputers();
    const gone = computers.remove(id);
    if (gone) listener.drop(gone.address);
    await listener.sync();
    return otherComputersState();
  },

  newOtherComputerKey: async (id) => {
    const { computers, listener } = otherComputers();
    const changed = computers.renewKey(id);
    if (!changed) throw new Error("That computer isn't on the list.");
    listener.drop(changed.address);
    return otherComputersState();
  },

  // As `token`: dash-electron's debug window hides that name, so a copied
  // key never shows there.
  getOtherComputerKey: (id) => ({
    token: otherComputers().computers.keyOf(id),
  }),

  // Expose registration functions for other controllers
  registerTool,
  registerResource,
  registerPrompt,
  getServerContext,
  // For tests: what a request's server is given.
  _applyRegistrations: applyRegistrations,
  _answerOtherComputer: answerOtherComputer,
};

module.exports = mcpDashServerController;
