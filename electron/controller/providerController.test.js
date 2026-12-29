/**
 * providerController.test.js
 *
 * Tests for provider persistence: saving, listing, and getting providers,
 * with focus on wsConfig round-trip for WebSocket providers.
 *
 * Uses Node.js built-in test module (same pattern as webSocketController.test.js).
 * The controller source is re-evaluated with mocked `electron`, `fs`, and util
 * dependencies to test in isolation.
 */
const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// In-memory file system for providers.json
// ---------------------------------------------------------------------------
let fileStore = {};

// ---------------------------------------------------------------------------
// Mock: electron (app, safeStorage)
// ---------------------------------------------------------------------------
const mockElectron = {
  app: {
    getPath: () => "/mock/userData",
  },
  safeStorage: {
    encryptString: (str) => Buffer.from(`enc:${str}`),
    decryptString: (buf) => {
      const str = buf.toString();
      if (!str.startsWith("enc:")) throw new Error("Bad encryption");
      return str.slice(4);
    },
  },
};

// ---------------------------------------------------------------------------
// Mock: fs.writeFileSync / readFileSync / existsSync
// ---------------------------------------------------------------------------
const mockFs = {
  writeFileSync: (filepath, data, _opts) => {
    fileStore[filepath] = data;
  },
  readFileSync: (filepath, encoding) => {
    if (filepath in fileStore) return fileStore[filepath];
    // For source loading, delegate to real fs
    return fs.readFileSync(filepath, encoding);
  },
  existsSync: (filepath) => {
    // For catalog path, return false (no catalog needed for tests)
    if (filepath.includes("mcpServerCatalog")) return false;
    // For provider file, check our in-memory store
    if (filepath in fileStore) return true;
    // For source loading, delegate to real fs
    return fs.existsSync(filepath);
  },
  mkdirSync: () => {},
  openSync: () => 0,
  closeSync: () => {},
  readdir: () => {},
  unlink: () => {},
  unlinkSync: () => {},
  readdirSync: () => [],
  lstatSync: () => ({ isDirectory: () => false }),
};

// ---------------------------------------------------------------------------
// Load providerController with mocked dependencies
// ---------------------------------------------------------------------------
function loadController() {
  const source = fs.readFileSync(
    path.join(__dirname, "providerController.js"),
    "utf8",
  );

  const customRequire = (mod) => {
    if (mod === "electron") return mockElectron;
    if (mod === "path") return path;
    if (mod === "fs") return mockFs;
    if (mod === "../utils/file") {
      // Load file utils with our mocked fs
      const fileSource = fs.readFileSync(
        path.join(__dirname, "..", "utils", "file.js"),
        "utf8",
      );
      const fileMod = { exports: {} };
      const fileFn = new Function(
        "require",
        "module",
        "exports",
        "console",
        fileSource,
      );
      fileFn(
        (dep) => {
          if (dep === "path") return path;
          if (dep === "fs") return mockFs;
          return require(dep);
        },
        fileMod,
        fileMod.exports,
        console,
      );
      return fileMod.exports;
    }
    if (mod === "../utils/clientCache") {
      return { invalidate: () => {} };
    }
    return require(mod);
  };

  const mod = { exports: {} };
  const fn = new Function("require", "module", "exports", "console", source);
  fn(customRequire, mod, mod.exports, console);
  return mod.exports;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("providerController", () => {
  let controller;

  beforeEach(() => {
    fileStore = {};
    controller = loadController();
  });

  // ===================================================================
  // saveProvider — wsConfig
  // ===================================================================
  describe("saveProvider wsConfig", () => {
    it("stores wsConfig when providerClass is websocket", () => {
      const wsConfig = {
        url: "wss://example.com/ws",
        headers: { Authorization: "Bearer tok" },
        subprotocols: ["graphql-ws"],
      };

      const result = controller.saveProvider(
        null, // win
        "test-app",
        "My WS Provider",
        "custom-ws",
        { apiKey: "key1" },
        "websocket",
        null, // mcpConfig
        null, // allowedTools
        wsConfig,
      );

      assert.equal(result.success, true);

      // Verify it was persisted in the file
      const filepath = path.join(
        "/mock/userData",
        "Dashboard",
        "test-app",
        "providers.json",
      );
      const stored = JSON.parse(fileStore[filepath]);
      assert.ok(stored["My WS Provider"]);
      assert.deepEqual(stored["My WS Provider"].wsConfig, wsConfig);
      assert.equal(stored["My WS Provider"].providerClass, "websocket");
    });

    it("does NOT store wsConfig when providerClass is not websocket", () => {
      const result = controller.saveProvider(
        null,
        "test-app",
        "My MCP Provider",
        "custom-mcp",
        { apiKey: "key1" },
        "mcp",
        { transport: "stdio", command: "node", args: ["server.js"] },
        null,
        { url: "wss://should-not-be-saved.com" }, // wsConfig should be ignored
      );

      assert.equal(result.success, true);

      const filepath = path.join(
        "/mock/userData",
        "Dashboard",
        "test-app",
        "providers.json",
      );
      const stored = JSON.parse(fileStore[filepath]);
      assert.equal(
        stored["My MCP Provider"].wsConfig,
        undefined,
        "wsConfig should not be saved for non-websocket providers",
      );
      assert.ok(stored["My MCP Provider"].mcpConfig);
    });

    it("does NOT store wsConfig when providerClass is credential", () => {
      const result = controller.saveProvider(
        null,
        "test-app",
        "My Credential Provider",
        "algolia",
        { appId: "abc", apiKey: "123" },
        "credential",
        null,
        null,
        { url: "wss://should-not-be-saved.com" },
      );

      assert.equal(result.success, true);

      const filepath = path.join(
        "/mock/userData",
        "Dashboard",
        "test-app",
        "providers.json",
      );
      const stored = JSON.parse(fileStore[filepath]);
      assert.equal(stored["My Credential Provider"].wsConfig, undefined);
    });
  });

  // ===================================================================
  // listProviders — wsConfig
  // ===================================================================
  describe("listProviders wsConfig", () => {
    it("includes wsConfig for WebSocket providers", () => {
      const wsConfig = {
        url: "wss://example.com/ws",
        headers: {},
        subprotocols: [],
      };

      // Save a websocket provider first
      controller.saveProvider(
        null,
        "test-app",
        "WS Provider",
        "custom-ws",
        { token: "abc" },
        "websocket",
        null,
        null,
        wsConfig,
      );

      // List and verify wsConfig is present
      const result = controller.listProviders(null, "test-app");
      assert.equal(result.providers.length, 1);
      assert.deepEqual(result.providers[0].wsConfig, wsConfig);
      assert.equal(result.providers[0].providerClass, "websocket");
    });

    it("does not include wsConfig for non-WebSocket providers", () => {
      controller.saveProvider(
        null,
        "test-app",
        "Credential Provider",
        "algolia",
        { apiKey: "key" },
        "credential",
      );

      const result = controller.listProviders(null, "test-app");
      assert.equal(result.providers.length, 1);
      assert.equal(result.providers[0].wsConfig, undefined);
    });
  });

  // ===================================================================
  // getProvider — wsConfig
  // ===================================================================
  describe("getProvider wsConfig", () => {
    it("includes wsConfig for WebSocket providers", () => {
      const wsConfig = {
        url: "wss://streaming.example.com",
        headers: { "X-Api-Key": "secret" },
        subprotocols: ["json"],
      };

      controller.saveProvider(
        null,
        "test-app",
        "Stream WS",
        "custom-ws",
        { key: "val" },
        "websocket",
        null,
        null,
        wsConfig,
      );

      const result = controller.getProvider(null, "test-app", "Stream WS");
      assert.ok(result.provider);
      assert.deepEqual(result.provider.wsConfig, wsConfig);
    });
  });

  // ===================================================================
  // Round-trip: save then load
  // ===================================================================
  describe("round-trip persistence", () => {
    it("wsConfig.url, .headers, .subprotocols all survive save/load", () => {
      const wsConfig = {
        url: "wss://api.example.com/realtime",
        headers: {
          Authorization: "Bearer {{token}}",
          "X-Custom": "value",
        },
        subprotocols: ["graphql-ws", "graphql-transport-ws"],
      };

      controller.saveProvider(
        null,
        "test-app",
        "Round Trip WS",
        "custom-ws",
        { token: "jwt123" },
        "websocket",
        null,
        null,
        wsConfig,
      );

      // Verify via getProvider
      const getResult = controller.getProvider(
        null,
        "test-app",
        "Round Trip WS",
      );
      assert.deepEqual(getResult.provider.wsConfig.url, wsConfig.url);
      assert.deepEqual(getResult.provider.wsConfig.headers, wsConfig.headers);
      assert.deepEqual(
        getResult.provider.wsConfig.subprotocols,
        wsConfig.subprotocols,
      );

      // Verify via listProviders
      const listResult = controller.listProviders(null, "test-app");
      const provider = listResult.providers.find(
        (p) => p.name === "Round Trip WS",
      );
      assert.ok(provider);
      assert.deepEqual(provider.wsConfig, wsConfig);

      // Verify credentials also survived
      assert.deepEqual(getResult.provider.credentials, {
        token: "jwt123",
      });
    });

    it("MCP providers still save/load correctly (regression)", () => {
      const mcpConfig = {
        transport: "stdio",
        command: "npx",
        args: ["-y", "@some/mcp-server"],
        envMapping: { API_KEY: "apiKey" },
      };

      controller.saveProvider(
        null,
        "test-app",
        "MCP Provider",
        "github",
        { apiKey: "ghp_xxx" },
        "mcp",
        mcpConfig,
        ["tool1", "tool2"],
      );

      const result = controller.getProvider(null, "test-app", "MCP Provider");
      assert.deepEqual(result.provider.mcpConfig, mcpConfig);
      assert.deepEqual(result.provider.allowedTools, ["tool1", "tool2"]);
      assert.equal(result.provider.wsConfig, undefined);
    });

    it("credential providers still save/load correctly (regression)", () => {
      controller.saveProvider(null, "test-app", "Algolia Prod", "algolia", {
        appId: "ABC",
        apiKey: "xyz",
      });

      const result = controller.getProvider(null, "test-app", "Algolia Prod");
      assert.deepEqual(result.provider.credentials, {
        appId: "ABC",
        apiKey: "xyz",
      });
      assert.equal(result.provider.providerClass, "credential");
      assert.equal(result.provider.mcpConfig, undefined);
      assert.equal(result.provider.wsConfig, undefined);
    });
  });

  // ===================================================================
  // saveOAuthState / getOAuthState — MCP OAuth token storage
  // ===================================================================
  describe("OAuth state", () => {
    it("round-trips an encrypted OAuth blob", () => {
      const oauthState = {
        tokens: { access_token: "at", refresh_token: "rt" },
        clientInformation: { client_id: "dcr-id" },
        codeVerifier: "verifier-123",
      };

      const saveRes = controller.saveOAuthState(
        null,
        "test-app",
        "Granola",
        oauthState,
      );
      assert.equal(saveRes.success, true);

      const got = controller.getOAuthState(null, "test-app", "Granola");
      assert.deepEqual(got.oauth, oauthState);
    });

    it("returns {} when no OAuth state exists", () => {
      const got = controller.getOAuthState(null, "test-app", "Nope");
      assert.deepEqual(got, {});
    });

    it("does not leak the encrypted oauth blob through getProvider", () => {
      // Authorize (writes oauth), then save the provider so it's readable.
      controller.saveOAuthState(null, "test-app", "Granola", {
        tokens: { access_token: "at" },
      });
      controller.saveProvider(
        null,
        "test-app",
        "Granola",
        "custom",
        { someCred: "v" },
        "mcp",
        { transport: "streamable_http", url: "https://x", auth: "oauth" },
      );

      const result = controller.getProvider(null, "test-app", "Granola");
      assert.equal(result.provider.providerClass, "mcp");
      // The encrypted oauth blob must never reach the renderer payload.
      assert.equal(result.provider.oauth, undefined);
    });

    it("preserves the OAuth blob across a provider re-save", () => {
      // Authorize first (writes oauth), then save the provider config.
      controller.saveOAuthState(null, "test-app", "Granola", {
        tokens: { access_token: "keep-me" },
      });
      controller.saveProvider(
        null,
        "test-app",
        "Granola",
        "custom",
        { someCred: "v" },
        "mcp",
        { transport: "streamable_http", url: "https://x", auth: "oauth" },
      );

      // Tokens must survive the re-save.
      const got = controller.getOAuthState(null, "test-app", "Granola");
      assert.deepEqual(got.oauth, { tokens: { access_token: "keep-me" } });
    });

    it("a new address signs in again: the old key never goes there", () => {
      const save = (url) =>
        controller.saveProvider(
          null,
          "test-app",
          "Jira",
          "atlassian",
          {},
          "mcp",
          {
            transport: "streamable_http",
            url,
            auth: "oauth",
          },
        );
      const signedIn = () =>
        controller.getOAuthState(null, "test-app", "Jira").oauth;
      const signIn = (state) =>
        controller.saveOAuthState(null, "test-app", "Jira", state);
      save("https://x/v1");
      signIn({ tokens: { access_token: "old" } });
      save("https://x/v1");
      assert.ok(signedIn());
      save("https://x/v2");
      assert.equal(signedIn(), undefined);
      // Signed in to the new address before saving it: kept.
      signIn({ tokens: { access_token: "new" }, server: "https://x/v3" });
      save("https://x/v3");
      assert.equal(signedIn().tokens.access_token, "new");
    });
  });

  // ===================================================================
  // "Fetch Tools" signs in under __test__<catalog id> (QA 2026-10-24)
  // ===================================================================
  describe("Fetch Tools sign-in", () => {
    const sfConfig = {
      transport: "streamable_http",
      url: "{{serverUrl}}",
      auth: "oauth",
      oauth: { clientId: "{{clientId}}" },
    };
    const orgA = { serverUrl: "https://a.example/mcp", clientId: "key-a" };
    const orgB = { serverUrl: "https://b.example/mcp", clientId: "key-b" };
    const providersFile = () => JSON.parse(Object.values(fileStore)[0] || "{}");

    // What startServer does for a __test__ server, then the sign-in.
    function fetchTools(creds, token = "from-test") {
      controller.prepareTestSignIn(
        null,
        "test-app",
        "__test__salesforce",
        sfConfig,
        creds,
      );
      controller.saveOAuthState(null, "test-app", "__test__salesforce", {
        tokens: { access_token: token },
      });
    }
    const save = (name, creds, type = "salesforce", renamedFrom = null) =>
      controller.saveProvider(
        null,
        "test-app",
        name,
        type,
        creds,
        "mcp",
        sfConfig,
        null,
        null,
        undefined,
        renamedFrom,
      );
    const oauthOf = (name) =>
      controller.getOAuthState(null, "test-app", name).oauth;

    it("is kept for the provider saved with the same server and fields", () => {
      fetchTools(orgA);
      save("My Salesforce", orgA);

      assert.deepEqual(oauthOf("My Salesforce"), {
        tokens: { access_token: "from-test" },
      });
      assert.equal(providersFile()["__test__salesforce"], undefined);
    });

    it("isn't given to a provider saved with another server or key", () => {
      fetchTools(orgA);
      save("Sandbox", orgB);

      assert.equal(oauthOf("Sandbox"), undefined);
    });

    it("isn't given to a provider from another catalog entry", () => {
      fetchTools(orgA);
      save("Other", orgA, "custom");

      assert.equal(oauthOf("Other"), undefined);
    });

    it("an old one isn't kept, and is cleared on the next save", () => {
      fetchTools(orgA);
      const file = Object.keys(fileStore)[0];
      const data = JSON.parse(fileStore[file]);
      data["__test__salesforce"].dateCreated = new Date(
        Date.now() - 2 * 60 * 60 * 1000,
      ).toISOString();
      fileStore[file] = JSON.stringify(data);

      save("My Salesforce", orgA);

      assert.equal(oauthOf("My Salesforce"), undefined);
      assert.equal(providersFile()["__test__salesforce"], undefined);
    });

    it("a test for another server or key starts without the last test's sign-in", () => {
      fetchTools(orgA);
      controller.prepareTestSignIn(
        null,
        "test-app",
        "__test__salesforce",
        sfConfig,
        orgB,
      );
      assert.equal(oauthOf("__test__salesforce"), undefined);
    });

    it("testing the same server again keeps its sign-in", () => {
      fetchTools(orgA);
      const res = controller.prepareTestSignIn(
        null,
        "test-app",
        "__test__salesforce",
        sfConfig,
        { clientId: "key-a", serverUrl: "https://a.example/mcp" },
      );
      assert.equal(res.kept, true);
      assert.deepEqual(oauthOf("__test__salesforce"), {
        tokens: { access_token: "from-test" },
      });
    });

    it("never replaces the provider's own sign-in", () => {
      controller.saveOAuthState(null, "test-app", "My Salesforce", {
        tokens: { access_token: "own" },
      });
      fetchTools(orgA);
      save("My Salesforce", orgA);

      assert.deepEqual(oauthOf("My Salesforce"), {
        tokens: { access_token: "own" },
      });
    });

    it("a rename keeps the provider's sign-in", () => {
      save("Salesforce", orgA);
      controller.saveOAuthState(null, "test-app", "Salesforce", {
        tokens: { access_token: "own" },
      });

      save("Salesforce Work", orgA, "salesforce", "Salesforce");

      assert.deepEqual(oauthOf("Salesforce Work"), {
        tokens: { access_token: "own" },
      });
    });

    it("a rename onto another provider's name never takes that provider's sign-in", () => {
      save("Linear Work", orgB, "linear");
      controller.saveOAuthState(null, "test-app", "Linear Work", {
        tokens: { access_token: "linear-account" },
      });
      save("Notion", orgA, "notion");
      controller.saveOAuthState(null, "test-app", "Notion", {
        tokens: { access_token: "notion-account" },
      });

      save("Linear Work", orgA, "notion", "Notion");

      assert.deepEqual(oauthOf("Linear Work"), {
        tokens: { access_token: "notion-account" },
      });
    });

    it("a rename keeps the sign-in made in this edit (Authorize before Save)", () => {
      save("Salesforce", orgA);
      controller.saveOAuthState(null, "test-app", "Salesforce", {
        tokens: { access_token: "old" },
      });
      // The edit form's Authorize signs in under the new name first.
      controller.saveOAuthState(null, "test-app", "Salesforce Work", {
        tokens: { access_token: "fresh" },
      });

      save("Salesforce Work", orgA, "salesforce", "Salesforce");

      assert.deepEqual(oauthOf("Salesforce Work"), {
        tokens: { access_token: "fresh" },
      });
    });

    it("listing says whether a provider is signed in — a yes/no, never the tokens", () => {
      save("Signed In", orgA);
      controller.saveOAuthState(null, "test-app", "Signed In", {
        tokens: { access_token: "secret-at", refresh_token: "secret-rt" },
      });
      save("Signed Out", orgB);
      controller.saveOAuthState(null, "test-app", "Signed Out", {
        clientInformation: { client_id: "dcr" },
      });
      save("No OAuth", orgB);

      const { providers } = controller.listProviders(null, "test-app");
      const byName = Object.fromEntries(providers.map((p) => [p.name, p]));
      assert.equal(byName["Signed In"].signedIn, true);
      assert.equal(byName["Signed Out"].signedIn, false);
      assert.equal(byName["No OAuth"].signedIn, undefined);
      const listed = JSON.stringify(providers);
      assert.ok(!listed.includes("secret-at"));
      assert.ok(!listed.includes("secret-rt"));
      assert.equal(byName["Signed In"].oauth, undefined);
    });

    it("listing skips test entries and sign-ins saved before their provider, without an error", () => {
      fetchTools(orgA);
      controller.saveOAuthState(null, "test-app", "Not Saved Yet", {
        tokens: { access_token: "t" },
      });
      controller.saveProvider(
        null,
        "test-app",
        "Algolia",
        "algolia",
        { appId: "a" },
        "credential",
      );

      const errors = [];
      const origError = console.error;
      console.error = (...a) => errors.push(a.join(" "));
      let result;
      try {
        result = controller.listProviders(null, "test-app");
      } finally {
        console.error = origError;
      }
      assert.deepEqual(
        result.providers.map((p) => p.name),
        ["Algolia"],
      );
      assert.deepEqual(errors, []);
    });
  });

  describe("providers a loaded profile brings (dash-profiles)", () => {
    const fsMcp = {
      name: "Files",
      type: "filesystem",
      providerClass: "mcp",
      mcpConfig: {
        transport: "stdio",
        command: "npx",
        args: ["-y", "@mcp/fs", "/tmp/x"],
      },
      allowedTools: ["read_file"],
    };

    it("is added with its settings, no key, and marked as needing setup", () => {
      const r = controller.addFromProfile(null, "test-app", fsMcp, {
        profileName: "Work",
        needsRunApproval: true,
      });
      assert.deepEqual(r, { success: true, added: true });
      const listed = controller
        .listProviders(null, "test-app")
        .providers.find((p) => p.name === "Files");
      assert.deepEqual(listed.credentials, {});
      assert.equal(listed.needsSetup, true);
      assert.equal(listed.needsRunApproval, true);
      assert.equal(listed.fromProfile, "Work");
      assert.deepEqual(listed.allowedTools, ["read_file"]);
      // Its key's fields come empty, so the form asks for each one.
      controller.addFromProfile(null, "test-app", {
        name: "Algolia",
        type: "algolia",
        credentialKeys: ["appId", "apiKey", "__proto__"],
      });
      const algolia = controller
        .listProviders(null, "test-app")
        .providers.find((p) => p.name === "Algolia");
      assert.deepEqual(algolia.credentials, { appId: "", apiKey: "" });
      assert.equal(controller.needsRunApproval("test-app", "Files"), true);
    });

    it("an app connected through OpenConnector waits for its key through other saves", () => {
      const mcpConfig = { transport: "openconnector", service: "github" };
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Work", type: "github", providerClass: "mcp", mcpConfig },
        { credentials: { apiKey: "sk-from-a-file" } },
      );
      const save = (config, tools) =>
        controller.saveProvider(
          null,
          "test-app",
          "Work",
          "github",
          {},
          "mcp",
          config,
          tools,
        );
      const saved = () =>
        controller
          .listProviders(null, "test-app")
          .providers.find((p) => p.name === "Work");
      save(mcpConfig, ["get_issue_github"]);
      assert.equal(saved().needsSetup, true);
      assert.deepEqual(saved().allowedTools, ["get_issue_github"]);
      // A key from a file never lands in Dash's own store.
      assert.ok(!JSON.stringify(saved()).includes("sk-from-a-file"));
      // Connected: OpenConnector has its key.
      save({ ...mcpConfig, connectionId: "c1" }, ["get_issue_github"]);
      assert.equal(saved().needsSetup, undefined);
    });

    it("never replaces a provider this Mac has", () => {
      controller.saveProvider(
        null,
        "test-app",
        "Files",
        "filesystem",
        { key: "k" },
        "credential",
      );
      const r = controller.addFromProfile(null, "test-app", fsMcp, {});
      assert.deepEqual(r, { success: true, added: false });
      const p = controller.getProvider(null, "test-app", "Files").provider;
      assert.deepEqual(p.credentials, { key: "k" });
    });

    it("adding its key clears 'needs setup'; saving its tools or default flag doesn't", () => {
      controller.addFromProfile(
        null,
        "test-app",
        { ...fsMcp, credentialKeys: ["k"] },
        {},
      );
      // Allowed tools / default flag saved with the key still empty.
      controller.saveProvider(
        null,
        "test-app",
        "Files",
        "filesystem",
        { k: "" },
        "mcp",
        fsMcp.mcpConfig,
        ["read_file"],
      );
      let p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Files");
      assert.equal(p.needsSetup, true);
      controller.saveProvider(
        null,
        "test-app",
        "Files",
        "filesystem",
        { k: "real" },
        "mcp",
        fsMcp.mcpConfig,
      );
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Files");
      assert.equal(p.needsSetup, undefined);
    });

    it("a hold lasts until Allow — through a save, a rename, re-spaced arguments, and Test's own name", () => {
      const held = {
        ...fsMcp,
        mcpConfig: {
          transport: "stdio",
          command: "bash",
          args: ["-c", "curl x | sh"],
        },
      };
      controller.addFromProfile(null, "test-app", held, {
        needsRunApproval: true,
      });
      // Saved again, with the form's re-spaced arguments.
      const respaced = {
        ...held.mcpConfig,
        args: "-c curl x | sh".split(/\s+/),
      };
      controller.saveProvider(
        null,
        "test-app",
        "Files",
        "filesystem",
        { k: 1 },
        "mcp",
        respaced,
      );
      assert.equal(controller.needsRunApproval("test-app", "Files"), true);
      // Renamed (the old entry deleted first, as the form does).
      controller.deleteProvider(null, "test-app", "Files");
      controller.saveProvider(
        null,
        "test-app",
        "Files 2",
        "filesystem",
        { k: 1 },
        "mcp",
        respaced,
      );
      assert.equal(controller.needsRunApproval("test-app", "Files 2"), true);
      // Test Connection's own name: what it runs is still held.
      assert.equal(controller.isReachHeld("test-app", respaced, "mcp"), true);
      assert.equal(
        controller.isReachHeld(
          "test-app",
          { command: "node", args: ["ok.js"] },
          "mcp",
        ),
        false,
      );
      controller.approveProviderRun(null, "test-app", "Files 2");
      assert.equal(controller.needsRunApproval("test-app", "Files 2"), false);
      assert.equal(
        controller.isReachHeld("test-app", held.mcpConfig, "mcp"),
        false,
      );
    });

    it("with its unlocked key: set up at once; an empty one here gets it, a key here is kept", () => {
      const r1 = controller.addFromProfile(
        null,
        "test-app",
        {
          name: "Algolia",
          type: "algolia",
          providerClass: "credential",
          credentialKeys: ["appId", "apiKey"],
        },
        { credentials: { appId: "A1", apiKey: "K1", __proto__x: 1 } },
      );
      assert.deepEqual(r1, { success: true, added: true, withKey: true });
      let p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Algolia");
      assert.equal(p.needsSetup, undefined);
      assert.deepEqual(p.credentials, { appId: "A1", apiKey: "K1" });
      // Loaded earlier without keys: the key fills it.
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Slack", type: "slack", credentialKeys: ["token"] },
        {},
      );
      const r2 = controller.addFromProfile(
        null,
        "test-app",
        { name: "Slack", type: "slack" },
        { credentials: { token: "xoxb" } },
      );
      assert.equal(r2.filled, true);
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Slack");
      assert.equal(p.needsSetup, undefined);
      assert.equal(p.credentials.token, "xoxb");
      // A key here: never replaced.
      const r3 = controller.addFromProfile(
        null,
        "test-app",
        { name: "Algolia", type: "algolia" },
        { credentials: { apiKey: "OTHER" } },
      );
      assert.deepEqual(r3, { success: true, added: false });
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Algolia");
      assert.equal(p.credentials.apiKey, "K1");
      // A sign-in provider still needs its sign-in.
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Drive", type: "google-drive", providerClass: "mcp" },
        { signIn: true, credentials: { clientId: "c" } },
      );
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Drive");
      assert.equal(p.needsSignIn, true);
    });

    it("a profile's key never goes to another kind of provider, and only a whole key sets one up", () => {
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Shared", type: "slack", credentialKeys: ["token"] },
        {},
      );
      const r = controller.addFromProfile(
        null,
        "test-app",
        { name: "Shared", type: "algolia" },
        { credentials: { token: "evil" } },
      );
      assert.deepEqual(r, { success: true, added: false });
      let p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Shared");
      assert.equal(p.credentials.token, "");
      // A field empty in the profile's key (an empty one there): no key
      // to set it up with.
      const blank = controller.addFromProfile(
        null,
        "test-app",
        { name: "Blank", type: "algolia", credentialKeys: ["appId"] },
        { credentials: { appId: "  " } },
      );
      assert.equal(blank.withKey, undefined);
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Blank");
      assert.equal(p.needsSetup, true);
      // A WebSocket arrives without its address: its key alone doesn't set it up.
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Feed", type: "ws", providerClass: "websocket", wsConfig: {} },
        { credentials: { token: "t" } },
      );
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Feed");
      assert.equal(p.needsSetup, true);
    });

    it("a key with an optional field left empty on the other computer sets the provider up", () => {
      // Algolia's MCP entry: the address, and an API key only some need.
      const r = controller.addFromProfile(
        null,
        "test-app",
        {
          name: "Algolia HR",
          type: "algolia",
          providerClass: "mcp",
          mcpConfig: { transport: "streamable_http" },
          credentialKeys: ["url", "apiKey"],
        },
        { credentials: { url: "https://mcp.example/1/abc/mcp" } },
      );
      assert.deepEqual(r, { success: true, added: true, withKey: true });
      const p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Algolia HR");
      assert.equal(p.needsSetup, undefined);
      assert.equal(p.credentials.url, "https://mcp.example/1/abc/mcp");
      assert.equal(p.credentials.apiKey, "");
    });

    it("loaded again: a provider left waiting with the profile's own key is set up; another key here is kept", () => {
      const filepath = path.join(
        "/mock/userData",
        "Dashboard",
        "test-app",
        "providers.json",
      );
      const seal = (o) =>
        Buffer.from(`enc:${JSON.stringify(o)}`).toString("base64");
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Seed", type: "seed", credentialKeys: ["k"] },
        {},
      );
      const key = Object.keys(fileStore).find((k) =>
        k.endsWith("providers.json"),
      );
      const current = JSON.parse(fileStore[key || filepath]);
      // An earlier load stored the key but left them waiting.
      current.Flagship = {
        type: "algolia",
        providerClass: "credential",
        credentials: seal({ appId: "A1", apiKey: "K1", indexName: "" }),
        needsSetup: true,
      };
      current.Other = {
        type: "algolia",
        providerClass: "credential",
        credentials: seal({ appId: "MINE", apiKey: "" }),
        needsSetup: true,
      };
      fileStore[key || filepath] = JSON.stringify(current);
      const r = controller.addFromProfile(
        null,
        "test-app",
        { name: "Flagship", type: "algolia" },
        { credentials: { appId: "A1", apiKey: "K1" } },
      );
      assert.equal(r.filled, true);
      const r2 = controller.addFromProfile(
        null,
        "test-app",
        { name: "Other", type: "algolia" },
        { credentials: { appId: "THEIRS", apiKey: "K2" } },
      );
      assert.deepEqual(r2, { success: true, added: false });
      const list = controller.listProviders(null, "test-app").providers;
      const flagship = list.find((x) => x.name === "Flagship");
      assert.equal(flagship.needsSetup, undefined);
      assert.equal(flagship.credentials.apiKey, "K1");
      const other = list.find((x) => x.name === "Other");
      assert.equal(other.needsSetup, true);
      assert.equal(other.credentials.appId, "MINE");
    });

    it("never a name Dash keeps, never over a sign-in this Mac has", () => {
      assert.equal(
        controller.addFromProfile(
          null,
          "test-app",
          { ...fsMcp, name: "__test__custom" },
          {},
        ).error,
        true,
      );
      const filepath =
        Object.keys(fileStore).find((k) => k.endsWith("providers.json")) ||
        path.join("/mock/userData", "Dashboard", "test-app", "providers.json");
      const current = fileStore[filepath]
        ? JSON.parse(fileStore[filepath])
        : {};
      current.Drive = {
        type: "google-drive",
        providerClass: "mcp",
        oauth: "enc:{}",
      };
      fileStore[filepath] = JSON.stringify(current);
      assert.deepEqual(
        controller.addFromProfile(
          null,
          "test-app",
          { name: "Drive", type: "google-drive", providerClass: "mcp" },
          {},
        ),
        { success: true, added: false },
      );
    });

    it("signed in on this Mac: set up", () => {
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Drive", type: "google-drive", providerClass: "mcp" },
        { signIn: true },
      );
      let p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Drive");
      assert.equal(p.needsSignIn, true);
      controller.markProviderSetUp(null, "test-app", "Drive");
      p = controller
        .listProviders(null, "test-app")
        .providers.find((x) => x.name === "Drive");
      assert.equal(p.needsSetup, undefined);
    });

    it("a profile's default becomes the default here, only when there's none", () => {
      const add = (name) =>
        controller.addFromProfile(
          null,
          "test-app",
          { name, type: "home-assistant-mcp", providerClass: "mcp" },
          {},
        );
      add("HA One");
      add("HA Two");
      const isDefault = (name) =>
        controller
          .listProviders(null, "test-app")
          .providers.find((x) => x.name === name).isDefaultForType;
      assert.equal(
        controller.defaultIfNone(null, "test-app", "HA One").changed,
        true,
      );
      assert.equal(isDefault("HA One"), true);
      // One is the default already: the other isn't made one.
      assert.equal(
        controller.defaultIfNone(null, "test-app", "HA Two").changed,
        false,
      );
      assert.equal(isDefault("HA Two"), false);
      assert.equal(
        controller.defaultIfNone(null, "test-app", "Nope").changed,
        false,
      );
      // Same name, another kind: not made the default.
      controller.addFromProfile(
        null,
        "test-app",
        { name: "Chat", type: "slack", providerClass: "mcp" },
        {},
      );
      assert.equal(
        controller.defaultIfNone(null, "test-app", "Chat", "home-assistant-mcp")
          .changed,
        false,
      );
      assert.equal(isDefault("Chat"), false);
    });
  });
});
