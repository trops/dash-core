# PRD: MCP Provider Integration

## Status & Metadata

| Field              | Value                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------- |
| **Status**         | Phase 1-3: Complete, Phase 4: In Progress, Phase 5: Future, Phase 6 (OAuth): Implemented |
| **Version**        | 1.3.0                                                                                    |
| **Author**         | Product Team                                                                             |
| **Created**        | 2026-02-17                                                                               |
| **Last Updated**   | 2026-06-24                                                                               |
| **Target Release** | Phase 1-2: Q2 2026, Phase 3-4: Q3 2026                                                   |
| **Priority**       | P1 - High                                                                                |
| **Component**      | MCP Provider System                                                                      |
| **Epic**           | External Service Integration via MCP                                                     |

---

## Executive Summary

MCP (Model Context Protocol) servers can serve as a new class of provider in Dash, enabling widget developers to use tools from external services (Slack, GitHub, Notion, Gmail, etc.) **without bundling their API libraries** into the Electron app. New integrations become possible without recompiling -- just install an MCP server and configure credentials.

**Key Goals:**

- Extend the existing provider system with a new `providerClass: "mcp"` alongside credential providers
- Ship a curated seed catalog of well-known MCP servers with pre-filled configs and credential schemas
- Provide a `useMcpProvider` hook for widget developers with least-privilege tool scoping
- Build Settings UI for browsing, configuring, and testing MCP servers

**Success Criteria:**

- Widget developers can use MCP tools without bundling API libraries
- Users can add and configure MCP servers from a curated catalog in < 60 seconds
- MCP providers coexist with credential providers in the same `providers.json` storage
- Tool scoping enforces least-privilege access per widget

---

## Context & Background

### Current Provider System

Dash has a provider system where widgets access external services via encrypted API credentials:

- **Storage:** `providers.json`, encrypted with Electron `safeStorage`
- **Controller:** `providerController.js` handles CRUD operations and encryption
- **Widget access:** Widget developers declare required providers with a `credentialSchema`, and access them at runtime via the `useWidgetProviders()` hook
- **UI:** Settings > Providers section for managing credential providers

### The MCP Opportunity

MCP servers expose standardized JSON-RPC interfaces for calling tools, listing resources, and reading data from external services. By treating MCP servers as a new class of provider:

1. **No library bundling** -- New integrations (Slack, GitHub, Notion) don't require recompiling the Electron app
2. **Standardized protocol** -- All MCP servers use the same `tools/call`, `tools/list`, `resources/list`, `resources/read` interface
3. **Growing ecosystem** -- Hundreds of MCP servers already exist for popular services
4. **Credential reuse** -- MCP servers accept auth tokens as environment variables, which map naturally to encrypted credential storage

### Seeding Strategy

Two approaches for populating available MCP servers:

1. **Static catalog (Phase 2)** -- Ship a curated JSON file of well-known MCP servers with pre-filled configs and credential schemas. Better UX, curated credential schemas, works offline.
2. **Registry discovery (Phase 5, future)** -- Query the official MCP Registry API (`registry.modelcontextprotocol.io/v0/servers`) to let users browse/search available servers. Broader coverage, but credential schemas must be auto-detected.

**Recommendation:** Start with the static catalog. It provides the credential schema that the MCP Registry API does not -- this is what makes the static approach a better first step.

### Target Users

1. **Widget Developer (Dev)** -- Builds widgets that consume external service data. Wants to call MCP tools (search, send_message, list_files) without managing API clients.
2. **Dashboard Admin (Admin)** -- Manages provider credentials and MCP server configurations. Wants a curated catalog with clear setup instructions.
3. **End User (User)** -- Adds widgets to dashboards. Expects MCP-backed widgets to work the same as credential-backed widgets, with clear permission prompts for which tools a widget will use.

---

## Architecture Overview

```
+-------------------------------------------------------------+
| Electron Main Process                                       |
|                                                             |
|  providerController.js --- providers.json (encrypted)       |
|       |                    { providerClass: "credential" }  |
|       |                    { providerClass: "mcp" }         |
|  mcpController.js ----+                                     |
|       |               |                                     |
|  +----v---------------v--------------------------+          |
|  | Active MCP Servers (Map)                      |          |
|  |  "GitHub MCP" -> StdioClientTransport         |          |
|  |  "Slack MCP"  -> StdioClientTransport         |          |
|  +-----------------------------------------------+          |
|       | IPC (mcp:call-tool, mcp:list-tools, etc.)           |
+-------------------------------------------------------------+
         |
+-------------------------------------------------------------+
| Renderer (React)                                            |
|                                                             |
|  AppWrapper -> loads all providers (credential + MCP)       |
|       |                                                     |
|  AppContext.providers = { ... }                              |
|       |  (NOTE: use AppContext, NOT DashboardContext —        |
|       |   see Implementation Notes below)                    |
|       |                                                     |
|  Widget                                                     |
|    useWidgetProviders() -> credentials (existing)           |
|    useMcpProvider("slack") -> { callTool, tools, ... } (new)|
+-------------------------------------------------------------+
```

---

## Data Model

MCP providers live in the **same `providers.json`** alongside credential providers, distinguished by `providerClass`:

```json
{
  "Algolia Production": {
    "type": "algolia",
    "providerClass": "credential",
    "credentials": "<encrypted>",
    "dateCreated": "...",
    "dateUpdated": "..."
  },
  "GitHub MCP": {
    "type": "github",
    "providerClass": "mcp",
    "credentials": "<encrypted>",
    "mcpConfig": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "envMapping": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "token"
      }
    },
    "dateCreated": "...",
    "dateUpdated": "..."
  }
}
```

**Field definitions:**

- `providerClass`: `"credential"` (default/legacy) or `"mcp"`
- `credentials`: Encrypted auth tokens the MCP server needs (e.g., API keys, access tokens)
- `mcpConfig`: Unencrypted server connection config (transport, command, args)
- `mcpConfig.envMapping`: Maps env var names to credential field names (MCP servers expect auth as env vars)

**Backward compatible** -- Existing providers without `providerClass` default to `"credential"`.

---

## Static Seed Catalog

**File:** `public/lib/mcp/mcpServerCatalog.json`

A curated list of well-known MCP servers with pre-filled configs:

| Service      | Package                                   | Transport | Auth Required                           |
| ------------ | ----------------------------------------- | --------- | --------------------------------------- |
| GitHub       | `@modelcontextprotocol/server-github`     | stdio     | Personal Access Token                   |
| Slack        | `slack-mcp-server` (korotovsky)           | stdio     | Bot / User OAuth / Browser session pair |
| Notion       | `@notionhq/notion-mcp-server`             | stdio     | API Key                                 |
| Google Drive | `@anthropic/gdrive-mcp-server`            | stdio     | OAuth credentials                       |
| Brave Search | `@anthropic/brave-search-mcp-server`      | stdio     | API Key                                 |
| Filesystem   | `@modelcontextprotocol/server-filesystem` | stdio     | None (path config)                      |
| Postgres     | `@anthropic/postgres-mcp-server`          | stdio     | Connection string                       |
| Linear       | `linear-mcp-server`                       | stdio     | API Key                                 |

Each catalog entry includes: `name`, `description`, `icon`, `mcpConfig`, `credentialSchema`, `tags`.

The catalog provides the credential schema that the MCP Registry API does not -- this is what makes the static approach a better first step.

---

## MCP Server Lifecycle (Main Process)

**New file:** `public/lib/controller/mcpController.js`

Uses `@modelcontextprotocol/sdk` for protocol handling:

| Method                                      | Purpose                                                       |
| ------------------------------------------- | ------------------------------------------------------------- |
| `startServer(name, mcpConfig, credentials)` | Spawn stdio process or connect HTTP, run initialize handshake |
| `stopServer(name)`                          | Kill process or close connection                              |
| `callTool(name, toolName, args)`            | Send `tools/call` JSON-RPC request                            |
| `listTools(name)`                           | Return cached tool list from server                           |
| `listResources(name)`                       | Return available resources                                    |
| `readResource(name, uri)`                   | Fetch specific resource content                               |
| `getServerStatus(name)`                     | `"disconnected"` / `"connecting"` / `"connected"` / `"error"` |

**Transport handling:**

- **stdio** -- Spawns child process with credentials mapped to env vars via `envMapping`
- **http** -- Connects via Streamable HTTP with auth headers

---

## Widget Integration

### Tool Scoping (Least-Privilege)

Widget developers declare **which specific MCP tools** they need -- not blanket access to the entire server. This is enforced at runtime.

**Widget declaration:**

```javascript
requiredProviders: [
  {
    type: "algolia",
    providerClass: "mcp",
    required: true,
    allowedTools: ["search", "browse"], // Only these tools are accessible
    // Omitting allowedTools = access to all tools (opt-in restriction)
  },
];
```

**Enforcement layers:**

1. **Hook level** -- `useMcpProvider` filters the `tools` list to only return allowed tools, and `callTool` rejects calls to tools not in the whitelist
2. **Main process level** -- `mcpController.callTool()` checks widget's `allowedTools` before forwarding to the MCP server (defense in depth)
3. **UI transparency** -- When adding a widget, the user sees which tools it will use (like mobile app permissions: "This widget will use: search, browse")

**Example: Algolia search widget only needs `search`:**

```javascript
// Widget config
requiredProviders: [
  {
    type: "algolia",
    providerClass: "mcp",
    allowedTools: ["search"], // Cannot call admin/settings tools
  },
];

// Widget code
// callTool("search", ...) works
// callTool("delete_index", ...) is rejected
```

**Benefits:**

- Users can see exactly what a widget will do with an MCP server before adding it
- Prevents a search widget from accidentally (or maliciously) calling destructive tools
- Catalog entries can include `recommendedTools` per use case to guide widget developers

### `useMcpProvider` Hook

**New hook:** `src/hooks/useMcpProvider.js`

```javascript
const { callTool, tools, isConnected } = useMcpProvider("slack");

// Only tools declared in allowedTools are available
// callTool rejects anything not in the widget's allowedTools list
// NOTE: Tool names are server-specific — use the tools list to discover names
const result = await callTool("conversations_add_message", {
  channel_id: "C08HVFXHBR3",
  payload: "Hello from Dash!",
});
```

**Returns:** `{ isConnected, isConnecting, error, tools, callTool, resources, readResource, connect, disconnect }`

- `tools` -- Filtered to only the widget's `allowedTools` (if specified)
- `callTool` -- Rejects calls to tools not in `allowedTools` with a clear error

Works alongside existing `useWidgetProviders()` -- a widget can use both credential and MCP providers.

---

## UI Flow

### Settings > Providers

- Sidebar shows all providers with an icon distinguishing credential vs MCP
- "Add Provider" offers two paths: "API Credentials" (existing) or "MCP Server" (new)

### MCP Server Picker (new component)

- Searchable grid/list from the seed catalog
- Select a server -> pre-filled credential form from catalog's `credentialSchema`
- "Test Connection" button: starts server, lists tools, shows them, then stops
- "Custom MCP Server" option for arbitrary servers not in catalog

### Widget-Level

- `ProviderErrorBoundary` / `MissingProviderPrompt` updated to handle `providerClass: "mcp"`
- `ProviderSelector` "Create New" tab shows `McpServerPicker` when MCP provider needed
- **Tool permissions display** -- When adding a widget that uses MCP, show which tools it will access (e.g., "This widget uses: search, browse" from the Algolia MCP server). Similar to mobile app permission prompts -- the user grants informed consent.

---

## Phased Implementation

### Phase 1: Data Model + Storage -- COMPLETE

**Goal:** Extend `providerController.js` to accept `providerClass` and `mcpConfig` fields. Add MCP event constants. No UI changes -- just the storage layer.

**Files:**

- Modify `public/lib/controller/providerController.js` -- Accept `providerClass` and `mcpConfig` fields
- New `public/lib/events/mcpEvents.js` -- MCP IPC event constants
- New `src/Api/events/mcpEvents.js` -- Mirror event constants for renderer

**Verification:** PASSED

- Save/load an MCP provider via IPC
- `providers.json` contains `providerClass: "mcp"` and `mcpConfig`
- Existing credential providers continue to work unchanged

---

### Phase 2: MCP Server Lifecycle -- COMPLETE

**Goal:** New `mcpController.js` in main process. Install `@modelcontextprotocol/sdk`. Wire IPC handlers. Create seed catalog.

**Files:**

- New `public/lib/controller/mcpController.js` -- MCP server lifecycle management
- New `public/lib/api/mcpApi.js` -- Preload bridge for MCP IPC
- New `public/lib/mcp/mcpServerCatalog.json` -- Static seed catalog (8 servers)
- Modify `public/electron.js` -- Register MCP IPC handlers
- Modify `public/lib/api/mainApi.js` -- Expose MCP API to renderer
- Modify `package.json` -- Add `@modelcontextprotocol/sdk` dependency

**Verification:** PASSED

- Started Slack MCP server from widget, listed tools, called tools, stopped cleanly
- Stdio transport works end-to-end with credential-to-env-var mapping

---

### Phase 3: Widget Hook -- COMPLETE

**Goal:** New `useMcpProvider.js` hook. Small updates to `AppWrapper.js` to pass `providerClass` through.

**Files:**

- New `src/hooks/useMcpProvider.js` -- React hook for widget MCP access
- Modify `src/Context/App/AppWrapper.js` -- Pass `providerClass` through provider loading
- Modify `src/Widget/Widget.js` -- Include `selectedProviders` in WidgetContext
- Modify `src/Components/Layout/Builder/LayoutBuilder.js` -- Read providers from AppContext, route MCP creation to McpServerPicker
- Modify `src/Components/Layout/Builder/LayoutGridContainer.js` -- Read providers from AppContext
- New `src/Widgets/McpTest/` -- Reference widget for testing MCP connectivity

**Verification:** PASSED

- McpTest widget connects to Slack MCP server
- Tool list populates with 8 Slack tools
- `conversations_add_message` sends messages successfully
- `allowedTools` scoping filters tools at hook level and rejects unauthorized calls
- 30-second timeout prevents indefinite hangs

---

### Phase 4: Settings UI + Catalog Picker

**Goal:** New `McpServerPicker.js` and `McpProviderDetail.js` components. Extend existing provider UI.

**Files:**

- New `src/Components/Provider/McpServerPicker.js` -- Catalog browser component
- New `src/Components/Provider/McpProviderDetail.js` -- MCP provider detail/config view
- Modify `src/Components/Settings/ProvidersSection.js` -- Add MCP provider path
- Modify `src/Components/Provider/ProviderDetail.js` -- Handle MCP provider display
- Modify `src/Components/Provider/ProviderSelector.js` -- Add MCP option to "Create New"

**Verification:**

- Open Settings > Providers
- Add an MCP server from catalog
- Test connection, verify tools listed
- Create a widget that uses the MCP provider

---

### Phase 5: Registry Discovery (Future)

**Goal:** Add `McpRegistryBrowser.js` that queries the official MCP Registry API. Auto-detect credential needs from registry metadata. Server health monitoring and auto-reconnect.

**Files:**

- New `src/Components/Provider/McpRegistryBrowser.js` -- Registry search/browse UI
- Modify `public/lib/controller/mcpController.js` -- Add health monitoring and auto-reconnect
- Modify `McpServerPicker.js` -- Add "Browse Registry" tab alongside catalog

**Verification:**

- Browse registry, install a server not in the catalog
- Verify auto-detected credential schema works
- Verify server health monitoring reconnects after transient failures

---

### Phase 6: Interactive OAuth 2.0 for Custom MCP Servers — IMPLEMENTED (2026-06-24)

**Goal:** Let a user add a custom remote (`streamable_http`) MCP server that
authenticates with standard OAuth 2.0 (e.g. Granola, Linear), click
"Authorize", complete a system-browser consent flow, and have the connection
work with automatic token refresh. Resolves the long-standing open question
("OAuth flow support for MCP servers"). Distinct from the bundled Google
servers, which use a catalog-only subprocess auth model (`runAuth` +
`authCommand`) not available to custom servers.

**Approach:** Wire the MCP SDK's native `OAuthClientProvider`
(`@modelcontextprotocol/sdk` ≥ 1.26) into the `streamable_http` transport.
The SDK handles PKCE, Dynamic Client Registration (DCR), metadata discovery,
and token refresh; Dash supplies the browser + loopback-redirect + encrypted
token storage.

**Config shape** (on the provider's `mcpConfig`):

```json
{
  "transport": "streamable_http",
  "url": "https://mcp.example.com",
  "auth": "oauth",
  "oauth": {
    "scopes": "read write",
    "clientId": "optional",
    "clientSecret": "optional"
  }
}
```

`clientId`/`clientSecret` are only needed for servers without DCR.

**Files:**

- New `electron/mcp/mcpOAuthProvider.js` — `OAuthClientProvider`
  implementation: loopback HTTP server on `127.0.0.1:<ephemeral>/callback`,
  `shell.openExternal` browser launch, PKCE/DCR/token persistence.
- Modify `electron/controller/mcpController.js` — `connectStreamableHttpWithOAuth`
  (connect → `UnauthorizedError` → `finishAuth` → reconnect with a fresh
  transport), OAuth branch in `startServer`, new `authorizeServer` method,
  `appId` threaded into `startServer`.
- Modify `electron/controller/providerController.js` — `saveOAuthState` /
  `getOAuthState` (encrypted, in the same `providers.json`, never returned to
  the renderer); `saveProvider` preserves the `oauth` blob across edits.
- Modify `electron/events/mcpEvents.js`, `electron/api/mcpApi.js` —
  `MCP_AUTHORIZE` channel + `authorize` bridge.
- Modify `src/Api/ElectronDashboardApi.ts` (+ `IDashboardApi.ts`,
  `WebDashboardApi.ts`) — `mcpAuthorize`, `appId` on `mcpStartServer`.
- Modify `src/Components/Settings/details/CustomMcpServerForm.js` — auth-type
  selector (None / API key / OAuth 2.0), scopes + advanced client fields,
  Authorize wizard step.
- Modify `src/hooks/useMcpProvider.js` — pass `appId` so the widget start
  path reuses stored tokens.
- dash-electron: `public/electron.js` `MCP_AUTHORIZE` handler + `appId`;
  `McpReauthBanner` generalized to re-authorize OAuth servers.

**Notes & decisions:**

- The authorized reconnect uses a **fresh transport** — the first transport
  already called `start()` and cannot be restarted; `finishAuth` runs on the
  original transport to reuse its discovery state.
- Tokens auto-refresh via the SDK (`saveTokens`); a hard refresh failure
  surfaces `UnauthorizedError`, caught by the generalized re-auth banner.
- Loopback binds to `127.0.0.1` only; 120s authorization timeout.
- **Verification:** 12 new unit tests (`mcpOAuthProvider.test.js`) + OAuth
  state round-trip tests in `providerController.test.js` +
  `connectStreamableHttpWithOAuth` dance tests in `mcpController.test.js`.

### Phase 7: Claude connector providers (bots) — Implemented 2026-11-07

> **2026-12-15 — DASH-342 (screen map 38): "Claude connector" is now "LLM
> connector"** in the UI: New provider's fourth kind, the kind label, the
> list row, its status and the **LLM connectors** list it's added from,
> and its How it connects says "Claude's connectors (the main LLM)". Each
> is named for its LLM: a new one is saved as "Gmail (Claude)" (AC1's
> "Google Calendar" / "Google Calendar (Claude connector)" naming is
> replaced), and one added before shows as its connector plus "(Claude)".
> The provider shape below is unchanged. The bot form's "All · MCP · Claude
> connectors" switch (AC10) is renamed with the bot window (screen map 38).
> In the MCP server setup, the tool step says "Widgets and bots can use
> only the tools ticked here." See app-navigation AC21.

**User story (MCP-CC-001):** As a user who already connected Gmail, Google
Calendar, Drive or Slack in my Claude account (claude.ai › Settings ›
Connectors), I want my bots to use those connectors without setting up a
Google project or an MCP server in Dash.

**Acceptance criteria:**

1. ✅ Providers › New has a 4th kind, **Claude connector** (bots only). It
   lists the connectors in the Claude account the user's Claude Code CLI is
   signed in to, with each one's status (Connected / Sign in on claude.ai /
   Couldn't connect) and its tool count; **Add** opens its setup (its tools,
   Back, **Add provider**) — nothing is saved until Add provider. It's named
   for the connector ("Google Calendar", or "Google Calendar (Claude
   connector)" beside a provider already called that) and listed by the
   connector's name with a **Claude connector** chip.
2. ✅ Claude Code not installed, or not signed in with a Claude account:
   says so, how to sign in, and **Check again**.
3. ✅ A Claude connector provider's detail: which of its tools bots may use
   (Read-only / Changes things / Deletes, Read-only only, Select all). New
   ones start with their read-only tools on.
4. ✅ The bot form has AI model before Providers (the model source decides
   what it can use) and lists Claude connectors with the other providers;
   off the subscription they can't be ticked, and a bot already granted one
   is warned, with **Run this bot on my Claude subscription**.
5. ✅ A run of a bot with a Claude connector off the subscription stops
   before it starts, saying why (an API key loads no connectors).
6. ✅ A run on the subscription gets only its granted connectors (the rest
   are hidden), only their allowed tools, and each call goes through the
   bot's approval policy like any provider. Activity shows the tool under
   its provider.
7. ✅ Widgets never get one (later round: a relay through a short Claude
   Code session).
8. ✅ Every card that asks to allow a bot's tool call (notifications, the
   bot's page, Bots monitor, chat, Dash team approvals, MCP tasks) shows
   what it will do: the command, file, address, or the values it sends.
9. ✅ Bots are told today's date (date only, so the cached prompt holds):
   their instructions replace Claude Code's own prompt, and without it a bot
   asked about "today" asked to run `date`.
10. ✅ (2026-11-09) The bot form's Providers list tags each provider **MCP**
    or **Claude connector** beside its name. With 6 or more providers it
    has a search, an **All · MCP · Claude connectors** switch with counts
    (only when both kinds are there) and **Picked only**. Filters change
    what shows, never what's picked: a line under the list says
    "N picked · showing X of Y", notes picked providers the filters hide
    (with **Show all**), and nothing matching shows **Clear filters**
    (`src/Components/Settings/details/botProviderFilter.js`).
11. ✅ (2026-12-15, DASH-343, screen map mark 42) Choosing the Anthropic API
    key in Settings › AI models › **Run AI with** asks first, as before, and
    the "Run AI with your API key?" dialog also names every bot that uses an
    LLM connector (a Claude connector provider) and follows Settings › AI
    (no model source of its own), with its dashboard and the connector:
    "An API key has no LLM connectors. Mail summarizer (Inbox summary) uses
    Gmail (Claude), so it won't run until it picks another account in its
    dashboard's Connections." (AC5 stops such a run before it starts; this
    says so before the switch.) Leads count; a bot with its own model source
    stays on it and isn't named. With no such bot the note doesn't show.
    (`aiSettingsText.connectorBots` / `connectorBotsNote`.)

**How it works:**

- `electron/bots/claudeConnectors.js` lists the connectors with the Agent
  SDK's `mcpServerStatus()` on a session that never sends a message (no
  model call, no cost), `ENABLE_CLAUDEAI_MCP_SERVERS=true`, no settings,
  and waits for ones still connecting. `claude auth status` says whether
  the CLI is signed in with a Claude account. Cached in the main process
  (`bots.listClaudeConnectors({ refresh })`).
- Provider shape: `providerClass: "connector"`, `type: "claude-connector"`,
  no credentials, `mcpConfig: { transport: "claude-connector", server:
"claude.ai Gmail" }`, `allowedTools` as the ceiling.
- `toolSources.resolveBotConnectors` gives the run its granted connectors
  and their tools by the CLI's names (`mcp__claude_ai_Gmail__<tool>`);
  `ensureBotServers` never starts one.
- `claudeAgentEngine`: with connectors, `ENABLE_CLAUDEAI_MCP_SERVERS=true`,
  `strictMcpConfig: false` (strict mode also drops the account's
  connectors), `settingSources: []` still, `disallowedTools` hides every
  connector not granted, and `canUseTool` lets a connector tool through
  only for a granted connector and an allowed tool, then the Dash gate.

**Tested live (2026-11-07, this Mac's Claude login):** the listing returned
Gmail (30 tools), Google Calendar (9), Slack (13), Atlassian (41), Claude
Docs (8) and Google Drive (needs sign-in) in ~6 s; `disallowedTools`
hid Slack from a run; with `ANTHROPIC_API_KEY` set, no connectors loaded.

---

## Implementation Notes & Lessons Learned

Notes captured during Phase 1-3 implementation and end-to-end testing with the Slack MCP server.

### Provider Data Source: AppContext, NOT DashboardContext

**Critical architecture note:** Widgets and hooks must read provider data from `AppContext`, not `DashboardContext`.

`DashboardWrapper` creates `AppWrapper` as its **child**, but uses `useContext(AppContext)` — since it sits **above** `AppWrapper` in the tree, it only reads the default (empty) context value. This means `DashboardContext.providers` is **always `{}`**.

**Affected files and fixes applied:**

- `LayoutGridContainer.js` — reads providers from `AppContext` directly
- `LayoutBuilder.js` — reads providers from `AppContext` directly
- `useMcpProvider.js` — reads provider data from `AppContext.providers` (not `dashboard.providers`)

### Widget selectedProviders Must Be Explicit in WidgetContext

`Widget.js` destructures `selectedProviders` out of `...props` as a named parameter. If it's not explicitly included in the `WidgetContext.Provider` value, it won't be available to hooks via `widgetContext.widgetData.selectedProviders`.

**Fix:** `Widget.js` now explicitly includes `selectedProviders` in `widgetData`:

```javascript
<WidgetContext.Provider value={{
    widgetData: { uuid, uuidString, selectedProviders, ...props }
}}>
```

### Provider Lookup Chain

`useMcpProvider` resolves the selected provider name via a two-level lookup:

1. **Widget-level** (preferred): `widgetData.selectedProviders[providerType]` — set by `handleSelectProvider` on the layout item
2. **Workspace-level** (fallback): `workspace.workspaceData.selectedProviders[widgetId][providerType]`
3. **Dashboard-level** (DASH-335): `workspace.workspaceData.serviceAccounts[providerType]` — Dashboard settings › Connections' "Default for this dashboard"
4. **App default**: the provider of the type flagged `isDefaultForType`

### Tool Names Are Server-Specific

MCP tool names are defined by each server implementation. They are **not standardized** across servers of the same type. For example, the `slack-mcp-server` (korotovsky) server uses:

| Tool Name                            | Purpose                                                  |
| ------------------------------------ | -------------------------------------------------------- |
| `channels_list`                      | List channels                                            |
| `conversations_add_message`          | Post a message (channel_id, payload, optional thread_ts) |
| `conversations_history`              | Read channel messages                                    |
| `conversations_replies`              | Read thread replies                                      |
| `conversations_search_messages`      | Search messages workspace-wide                           |
| `users_search`                       | Find users by name / email                               |
| `reactions_add` / `reactions_remove` | Manage emoji reactions                                   |
| `conversations_unreads`              | List unread messages                                     |

**Best practice:** Always use the `tools` list returned by `useMcpProvider` to discover actual tool names and their `inputSchema`, rather than hardcoding names.

### Slack Auth Modes (3 options, pick one)

| Mode            | Env Var                                         | Notes                                                                 |
| --------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| Bot             | `SLACK_MCP_XOXB_TOKEN` (xoxb-)                  | Same as old setup. Bot only sees channels it's invited to; no search. |
| User OAuth      | `SLACK_MCP_XOXP_TOKEN` (xoxp-)                  | Sees everything the user can see, limited search.                     |
| Browser session | `SLACK_MCP_XOXC_TOKEN` + `SLACK_MCP_XOXD_TOKEN` | Full visibility + full search. No admin approval needed.              |

Posting (`conversations_add_message`) is gated by `SLACK_MCP_ADD_MESSAGE_TOOL=true` — the catalog sets this via `staticEnv` so widgets that depend on posting work out of the box.

### Slack Bot Channel Membership

Slack bots must be **invited to a channel** before they can post or read. Without membership, `conversations_add_message` returns `{"ok":false,"error":"not_in_channel"}`. This affects xoxb mode only; user-OAuth and browser-session modes see every channel the corresponding user/account sees.

**Fix:** In Slack, type `/invite @BotName` in the target channel, or use the channel's **Integrations** tab to add the app. Or switch to user-OAuth / browser-session mode.

### Tool Call Timeouts

MCP tool calls can hang indefinitely if the underlying API is unresponsive (e.g., missing OAuth scopes, rate limits, network issues). `useMcpProvider.callTool` includes a **30-second timeout** that rejects with a clear error message.

### MCP Server on First Use (Not App Launch)

MCP servers start **on first use** — when a widget calls `connect()` or auto-connects on mount. They are **not** started on app launch. This keeps startup fast and avoids spawning unused processes.

### Tool Scoping: Both Hook and Main Process

Tool scoping is enforced at **both** levels (defense in depth):

1. **Hook level** — `useMcpProvider` filters the `tools` array and rejects `callTool` requests for tools not in `allowedTools`
2. **Main process level** — `mcpController.callTool` checks `allowedTools` before forwarding to the MCP server

### Multi-Widget Server Deduplication & Reference Counting

When multiple widgets on the same dashboard use the same MCP provider (e.g., 4 widgets all calling `useMcpProvider("slack")`), each hook instance previously fired its own `mcpStartServer` IPC call. Because `startServer` stopped any existing server before starting fresh, this caused cascading stop→start→stop→start cycles — a restart loop that prevented stable connections.

**Root cause:** Per-hook-instance `connectingRef` guards prevented duplicate calls _within_ a single hook instance but not _across_ instances. Four hook instances = four independent IPC calls = four restarts.

**Fix: Deduplication at two levels:**

1. **Main process (`mcpController.js`)** — `pendingStarts` Map tracks in-flight start promises per server name. Three-way branch in `startServer`:
   - Already connected (`activeServers` has a `CONNECTED` entry) → return cached result immediately
   - Already starting (`pendingStarts` has an entry) → return the same promise (all callers share one result)
   - Fresh start → wrap in a tracked promise, clean up in `finally`

   `stopServer` awaits any in-flight `pendingStarts` entry before stopping, preventing a stop from racing a start. `stopAllServers` waits for all pending starts to settle before shutdown.

2. **Renderer (`useMcpProvider.js`)** — Module-level `serverStates` and `pendingConnects` Maps shared across all hook instances:
   - `serverStates` caches connection results + `consumerCount` per server
   - `pendingConnects` deduplicates in-flight IPC calls (only the first hook instance fires IPC; others `await` the same promise)

**Reference counting** prevents one widget's unmount from killing the server for other widgets:

- On successful connect: `consumerCount++`
- On disconnect/unmount: `consumerCount--`; only calls `mcpStopServer` when count reaches 0

**Dashboard switching behavior:** When switching dashboards, React unmounts all widgets (layout key changes). Each cleanup decrements `consumerCount`. When the last widget unmounts, `consumerCount` hits 0 → `mcpStopServer` fires → server stops. New dashboard's widgets mount → auto-connect fires → server starts fresh. No stray servers left running.

**Verification:**

- Open a workspace with 4 widgets using the same MCP server
- Electron logs show exactly ONE "Starting server: Slack" / "Server connected: Slack"
- Disconnect/reconnect from one widget → one stop, one start
- Close one widget while others remain → server stays running (`consumerCount > 0`)
- Switch workspace tabs → one stop on leave, one start on return

### A Changed Connection Reaches Everything Running (2026-12-24)

A server runs once per dashboard and once shared, each started with the key of that moment. Settings used to restart only the shared one, so a dashboard's bots kept the old key, even in a new conversation, until Dash restarted.

- Saving a new key or settings, renaming or deleting a connection is announced in the main process (`electron/utils/providerChanges.js`); every running copy is replaced (`electron/mcp/refreshServers.js`). A call that's going finishes first (up to 60 seconds); a call made during the restart waits for it.
- Saving only the allowed tools or the default flag restarts nothing: they're read for every run.
- A continued conversation is told what changed in its bot's connections, tools and skills since its last message (`electron/bots/setupChanges.js`). The note goes to the bot only; the user's message is kept as they wrote it.

### Which Connector a Connection Is, and Which a Widget Needs (2026-12-24)

A connection's name is whatever the user typed. What it really is (its **connector**) has its own ID, worked out from its saved config, never typed:

| Connection                                                            | Connector ID                                         |
| --------------------------------------------------------------------- | ---------------------------------------------------- |
| Runs an npm or PyPI package                                           | the package, no version (`slack-mcp-server`)         |
| An app's API, through OpenConnector                                   | `@oomol-lab/open-connector/<app>`                    |
| A company's hosted server Dash lists, or one from the public MCP list | its host (`mcp.atlassian.com`)                       |
| Through the user's Claude account                                     | `claude/<connector>`                                 |
| Built into Dash                                                       | `@trops/dash-core/<name>`                            |
| An address or script the user entered                                 | `own`: no ID that means anything on another computer |

- **Shown as** Official, Community or Custom ("Your own" until John's "Yes, use Custom", 2026-12-28; the button to add one is **Add custom**). Official only when Dash's list says the company makes it, or it's that company's own listed address; a package's name proves nothing. An address the user filled in counts when it's on a domain only that company runs (Algolia's); it still matches as `own`. Settings › Connections shows the ID and the label on each card, and "Where it's from" (connector, maker, source) on its page.
- **Finding the official ones** (John, 2026-12-28): under **Add an app**, an app whose company makes one of its connections has the Official label after its name, and an **Official** switch beside MCP, API, Sign in and No key shows only those; on with API alone, the API itself must be the company's. In the connect window, an app with both ways says Official or Community on each. No label when Dash can't be sure. The label is worked out the same way before and after connecting (`src/utils/connectorIdentity.js`).
- **A new address signs in again** (2026-12-29): changing the Endpoint of a connection you sign in to drops its old sign-in, so its key never goes to another server and the next Connect opens the new sign-in page. Signing in to the new address before saving keeps that sign-in.
- **In every connection picker** what each one is shows under the name the user gave it (John, 2026-12-28): its ID, or for a custom one "Custom · " and what it runs (the package its script is in, else the script's folder and name). Only shown: it's never matched, recorded or published by that, and no other argument is shown.
- **A widget records its connector** in `package.json` (`dash.connectors`, by widget and service) when the Dash team installs one it built, or it is published: the connection it was built with, else the one connector whose connections have its tools. Several possible: left out. A registry install keeps what its publisher recorded. A user's own server is recorded as `own`, never by its address.
- **A connection fits a widget** when the service, the kind and (when recorded) the connector match and it has every tool the widget calls, by exact name. A tool that's there but turned off: the connection is offered, greyed, with the reason; picking it offers **Turn it on**, which allows the tool on the connection at once, for everything that uses it. Without the tool: not offered. A pick made earlier stays, marked as not working.
- **Not known stays allowed**: a widget with no recorded tools, or a connection whose tools Dash hasn't seen. Dash keeps the names each time a connection starts (`connection-tools.json`, names only), and forgets them when its key or settings change.
- **Publishing** a widget that only works with the user's own server warns first (publishing a whole dashboard says so on that widget's step). A widget that names no kind of connection is published without one (it was recorded as `mcp`).

### A Widget Names Its Connections (2026-12-26)

John's direction: a widget names the exact connection it was built with. "MCP" says only how Dash talks to a service, not what comes back, so one connection can't stand in for another.

```js
connections: [
  { id: "@cocal/google-calendar-mcp", required: true },
  { id: "slack-mcp-server", required: false },
  { id: "own/home-assistant", required: true },
];
```

```js
const calendar = useConnection("@cocal/google-calendar-mcp");
```

- **`id`** is the connector ID above. No `type`, `providerClass` or version. `own/<word>` is a server the user runs: the user says which of theirs it is.
- **Naming it is required** (John, 2026-12-26: Dash isn't launched, so no phase-in). A widget that calls a service's tools, or lists an `mcp` connection, without saying which connection is refused when it's installed, loaded, built or published, with what to add to its config (`electron/utils/connectionProblems.js`). A connection Dash recorded in `package.json` counts. API keys (`credential`) and live data (`websocket`) have no ID and aren't asked for one. One installed before keeps working on a connection it already has, and is marked as not passing its checks.
- **`providers`** is for API keys and live data. Dash turns `connections` into its `providers` form where a config is read (`src/utils/widgetConnections.js`): `type` is then the service, worked out from the ID, so picks, permissions and dashboard settings stay kept by service. Several of one service in a widget are each kept by ID and name instead.
- **The same connection more than once** (two Slack accounts): listed once for each, with a `name` (`{ id: "slack-mcp-server", name: "Work" }`), and read with `useConnection("slack-mcp-server", "Work")`. The user sets each one ("Slack · Work"); Dash never fills them in, or all would get the same account.
- **What decides a fit:** the ID when the widget names one, whatever kind it says. Else, when its code calls tools, a tool connection of the service, whatever kind its config says (an older widget said `credential` and called tools). Else the kind in its config.
- **Which one it uses:** the widget's own pick; the dashboard's; the default; the only one that fits. The last three only when they fit: a dashboard's or default connection that isn't the one named is passed over. The only one that fits is used by itself for tool connections alone (their permissions ask first); a raw key always needs a pick or a default.
- **Several connections in one widget:** each tool is credited to the connection it's called on. Where the code doesn't show which, no connection is ruled out by its tools.
- **The version** a connection reports is recorded when the widget is built or published (`dash.connectorVersions`). It never decides a fit. A failed call names both versions when they differ.
- **The same connection between redraws** (2026-12-29): `callTool` stays the same function while the widget is on the same connection and dashboard, so a widget that reads in an effect asks its service once. It always uses the tools allowed now. Before, each redraw handed it a new one, and a widget could send the same question hundreds of times until the service refused.
- **Publishing** warns when a named connection isn't one Dash can set up for others.

#### Setting up a widget's connections (2026-12-26, John approved the drawing)

A widget with a **required** connection that isn't set up or chosen shows Dash's setup in place of its own content. Its settings show the same list.

- **One connection:** "This widget uses Filesystem", the connector ID small beneath, and **Set up Filesystem**. When the user has several that fit: **Choose one**, a picker, instead of the button.
- **Several:** "This widget uses 4 connections", then a row for each with its name, its ID and its state: **Ready**, **Set up**, or **Choose one**. A connection listed twice is two rows ("Slack · Work", "Slack · Personal"). Optional ones say **Optional** and never hold the widget back.
- **In the widget's settings:** the same rows, each with the picker of what it uses, or **Set up**. No red box, and no Required, Override or Using default tags. A pick that can't work, or a tool that's turned off, is still explained under its row.
- **A widget that doesn't name its connection**, installed before that was required: "This widget can't be set up. It uses Notion but doesn't say which connection it was made for. Its author needs to update it.", with **Change with AI** (not on Dash's own widgets). Dash doesn't offer its connections for the service: they may not have the tools the widget calls. In its settings, that row says **Can't be set up**. One of the user's own connections that fits can still be chosen.
- **Set up** opens that connection's own connect window over where the user is, and the widget then uses the new connection. For one Dash can't list (the user's own server, a raw API key), it opens Settings › Connections.
- While the user's connections are still loading, and while editing the layout, the widget is drawn as usual.

#### Publishing a connection of your own (2026-12-26, John approved the drawings)

John's idea: on publish, the user's registry name goes on the connection too, and the widget's config is made to match.

- **On the user's own Dash** a connection only they have stays `own/<name>` in their widgets.
- **Publishing a widget that uses one** publishes that connection with it, as `@<username>/<name>`. In the published copy only, `own/<name>` becomes that ID in the config, the code and `dash.connectors`. The Publish window lists it: its ID, what it runs, what it asks people for, how many tools.
- **Sent:** the npm package or web address, the fields it asks for, its tool names. **Never sent:** any value the user filled in. A value written straight into the address or command stops the publish.
- **A connection nobody else can run** (a file on the user's computer, a `localhost` address) stops the publish or export, and the window says why. There is no **Publish anyway** (John, 2026-12-26: it shouldn't be published). A company's own server is fine: its web address is published with the connection, and **Private** keeps it to the people given access.
- It follows the widget's visibility. Publishing again reuses the same connection package, with a new version only when it changed.
- **Installing** shows the usual setup, then the usual connect window with who made it. One set up already is reused.
- **Exports too** (John, 2026-12-26: anything that goes out of Dash carries the user's registry name). Exporting a dashboard (ZIP) or a team (file) makes the same changes and carries the connection's recipe in the file, so nothing has to be published. It needs a free registry account: signed out, the usual sign-in window opens first. A dashboard's file names its widgets' packages, and each published package carries its own connection; its bots, and a team's, carry theirs in the file (`electron/registry/carriedConnections.js`). Published bots and teams do the same. Whose connection a file says it is can't be checked, so its connect window names nobody.
- **A profile file and a full backup** are the user's own copy: left as they are, with no sign-in (John, 2026-12-26).
- **Needs** a `connection` package type in dash-registry.

### McpTest Reference Widget

The `McpTest` widget (`src/Widgets/McpTest/`) serves as a **reference implementation** and debugging tool for MCP connectivity. It provides:

- Connection status with connect/disconnect controls
- Full tools list (click any tool to open the tester)
- Interactive tool tester with JSON args editor pre-populated from `inputSchema`
- Result/error display
- Quick Send shortcut for `slack_post_message`

This widget declares no `allowedTools`, giving it access to all tools on the server — intentional for testing purposes.

---

## Open Questions & Decisions

### Decisions Made

| Decision                                             | Rationale                                                                                                                                                                                   | Date       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Static catalog before registry discovery             | Better UX, curated credential schemas, works offline                                                                                                                                        | 2026-02-17 |
| Same `providers.json` for credential and MCP         | Backward compatible, unified storage, single encryption layer                                                                                                                               | 2026-02-17 |
| Least-privilege tool scoping via `allowedTools`      | Prevents widgets from accessing destructive MCP tools they don't need                                                                                                                       | 2026-02-17 |
| `providerClass` field with `"credential"` default    | Backward compatible with all existing providers                                                                                                                                             | 2026-02-17 |
| `envMapping` for credential-to-env-var mapping       | MCP servers expect auth as env vars; this bridges encrypted storage to env vars                                                                                                             | 2026-02-17 |
| MCP servers start on first use, not app launch       | Keeps startup fast, avoids spawning unused processes                                                                                                                                        | 2026-02-19 |
| Tool scoping enforced at both hook and main process  | Defense in depth — prevents bypass even if hook layer is circumvented                                                                                                                       | 2026-02-19 |
| Providers read from AppContext, not DashboardContext | DashboardContext.providers is structurally empty due to component tree ordering                                                                                                             | 2026-02-19 |
| 30-second timeout on tool calls                      | Prevents indefinite hangs from unresponsive APIs or missing scopes                                                                                                                          | 2026-02-19 |
| Two-level server dedup + reference counting          | Multiple widgets sharing an MCP server caused restart loops; dedup in main process (pendingStarts) and renderer (module-level Maps) with consumer refcounting to prevent premature shutdown | 2026-02-19 |

### Open Questions

| Question                                             | Impact                                             | Decision Needed By |
| ---------------------------------------------------- | -------------------------------------------------- | ------------------ |
| Should the catalog be updatable without app updates? | Low - could fetch catalog from remote periodically | Phase 4 planning   |

**Resolved:** _OAuth flow support for MCP servers_ — see Phase 6 below.
Resolved 2026-06-24: custom remote (streamable_http) servers now support
interactive OAuth 2.0 via the SDK's native `OAuthClientProvider`.

---

## Out of Scope

1. **MCP server development** -- This PRD covers consuming MCP servers, not creating new ones
2. **MCP prompts** -- The MCP protocol also supports `prompts/list` and `prompts/get`; this PRD focuses on tools and resources only
3. **MCP sampling** -- Server-initiated LLM sampling requests are not supported
4. **Custom transport development** -- Only stdio and HTTP transports are supported initially
5. **Multi-tenant MCP** -- Each MCP server instance serves one set of credentials; shared/multi-user MCP is out of scope

---

## Revision History

| Version | Date       | Author       | Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | ---------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0.0   | 2026-02-17 | Product Team | Initial PRD creation (Phases 1-5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 1.1.0   | 2026-02-19 | Product Team | Phase 1-3 complete; added Implementation Notes & Lessons Learned section; resolved open questions (server start strategy, tool scoping layers); corrected Slack package name; updated architecture diagram re: AppContext                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 1.2.0   | 2026-02-19 | Product Team | Added multi-widget server deduplication & reference counting (mcpController pendingStarts + useMcpProvider module-level state); fixes restart loop when multiple widgets share an MCP server                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 1.3.0   | 2026-06-24 | Product Team | Phase 6: interactive OAuth 2.0 for custom streamable_http MCP servers via the SDK-native OAuthClientProvider (browser + loopback + DCR + encrypted token storage + auto-refresh). Resolves the OAuth open question.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 1.4.0   | 2026-11-07 | Product Team | Phase 7: Claude connector providers — bots use the connectors in the user's own Claude account through their signed-in Claude Code CLI (subscription only; widgets in a later round).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 1.4.1   | 2026-11-09 | Product Team | Phase 7 AC10: the bot form's Providers list gets kind tags, search, an All / MCP / Claude connectors switch and Picked only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 1.4.2   | 2026-11-11 | Product Team | Phase 7 fix: a run with a Claude connector sends its task only once the connector has connected (`waitForConnectors`, up to 15 s). Claude Code loads the account's connectors about a second after it starts; a task sent sooner met a model with none of their tools ("I have no Gmail tool"), seen intermittently — often a bot's second run in a session.                                                                                                                                                                                                                                                                                                                                                                                            |
| 1.4.3   | 2026-11-13 | Product Team | Phase 7: a Claude connector Dash can't use says why (approved mockup "A connector Dash can't find says why"): the likely cause and its one fix (another connector's name → use it; still connecting → Reconnect and wait longer; another Claude Code → use that one, saved for every run; sign-in turned down → Reconnect on claude.ai), Reconnect (SDK reconnectMcpServer, a fresh check, 45 s), what Dash checked (Claude Code path + version, account + plan, others found, wait), every connector in the account, Copy details. A finished run whose call couldn't sign in records a sign-in Issue. Every fix tried and still failing: Dash stops trying for an hour (runs leave it out and say so), then reconnects once by itself — never a loop. |
| 1.4.4   | 2026-12-15 | Product Team | Phase 7 AC11: the API key dialog names the bots that use an LLM connector (DASH-343).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 1.4.5   | 2026-12-17 | Product Team | DASH-335: a dashboard's account per service (`serviceAccounts`) joins the lookup chain after the widget's own pick; bots pick LLM connectors (Phase 7's Claude connectors) per dashboard in Connections (app-navigation AC-C).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 1.5.0   | 2026-12-24 | Product Team | Connectors have IDs: shown in Settings › Connections, recorded in widgets, and matched, with the tools a widget calls, by every connection picker.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1.6.0   | 2026-12-26 | Product Team | A widget names its connections (`connections`, `useConnection`); what its code does decides the kind; the only connection that fits is used by itself.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 1.6.1   | 2026-12-26 | Product Team | Widgets and their settings show each connection with its state, and set up a missing one in place.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1.6.2   | 2026-12-26 | Product Team | Apps connected through OpenConnector are on for everyone. A profile brings one back as the same app, waiting for its key (its account and key never travel); typing the key connects it under the same name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 1.7.0   | 2026-12-26 | Product Team | A widget must name each connection it uses: checked on install, load, build and publish. One that doesn't can't be set up, instead of Dash guessing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 1.8.0   | 2026-12-26 | Product Team | A connection only the user has goes out with what uses it, under their registry name; one nobody else can run stops the publish or export. Exports need a sign-in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

---

**End of PRD**
