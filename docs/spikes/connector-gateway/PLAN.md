# PLAN: Connector Gateway Spike (DASH-351)

**PRD:** [docs/requirements/prd/connector-gateway-spike.md](../../requirements/prd/connector-gateway-spike.md) (approved 2026-12-20)
**Status:** Waiting for John's approval. No code until he says go.
**Branches:** `feat/DASH-351-connector-gateway-spike` in dash-core and dash-electron. Never merged without John's review; never released.

## Task in one sentence

Run OpenConnector as a bundled helper program (sidecar) inside Dash and let a bot and a widget use a connected account through Dash's existing provider and MCP path, behind a flag. Measure it and write a go / no-go.

## What I checked before planning (2026-12-20)

| Fact | Source | Effect on the plan |
|---|---|---|
| OpenConnector **1.12.1** is current. The embed API `createConnectorRuntime()` exists and is the package's main export (ESM only) | npm metadata, `docs/headless.md` | Embedding is real. Pin `1.12.1` exactly |
| It needs **Node 22.23.4+ / 24.22.1+** (a Brotli CVE fix), **v1.9.4 included** | `engines`, `headless.md` | Pinning v1.9.4 doesn't avoid the Node problem |
| Dash's Electron **39.8.9 ships Node 22.22.1**. The first Electron that meets the minimum is **43.8.4** | `ELECTRON_RUN_AS_NODE`, electron releases.json | **John chose a sidecar.** No Electron upgrade |
| npm package is **~148 MB** unpacked (all providers). Prebuilt single binaries are 150–175 MB (all providers + web console). A Bun build can include **only selected providers** (`getConnectorBuildOptions({ providers })`) | `headless.md`, `single-binary.md` | E1 measures both sizes; John sets the size limit afterwards |
| OpenConnector's **`/mcp` has 5 discovery tools** (`list_apps`, `list_connections`, `search_actions`, `get_action_guide`, `execute_action`), **not one tool per action** | `runtime-api.md` § MCP | Dash's per-tool allow-lists, the Read-only / Changes / Deletes labels and approval cards would only ever see `execute_action`. E2 must compare this with a per-action adapter (below) |
| Tokens can be scoped: `allowedActions`, `blockedActions`, `allowedConnections`. Calls pick an account with `connectionName` | `runtime-api.md` | A Dash provider can map to one named connection plus one scoped token |
| An OAuth app config takes `clientId` + `clientSecret` (+ optional `redirectUri`, custom schemes allowed). Whether a secret is *required* (PKCE, public client) is unclear | `credentials.md` | E3 must find out. It decides whether "Dash's own OAuth app" works without a server |
| `providerClass: "connector"` is **already used** in dash-core for LLM (Claude) connectors | `providerController.js` | The new kind must not use that value. Plan: `providerClass: "mcp"` + `mcpConfig.transport: "openconnector"`, so every downstream MCP path applies |
| Dash's MCP client already has `in_process` built-ins (`InMemoryTransport`), `streamable_http` with a custom `fetch`, and a loopback OAuth callback server (`electron/mcp/mcpOAuthProvider.js`) | dash-core code | Reuse. No new MCP client code |
| No feature-flag module exists. Behaviour switches are `DASH_*` env vars (`DASH_REGISTRY_URL`, `DASH_LOCAL_INSTALL_LAX`, …) | dash-core code | Flag = `DASH_EXPERIMENTAL_CONNECTORS=1`, read in one place |
| dash-electron packages with Electron Forge. It already unpacks native helper binaries from asar (esbuild), signs with `entitlements.plist` and notarizes via `scripts/notarize.sh` | `forge.config.js` | The sidecar follows the esbuild precedent |

## Shape

```
Dash main process (dash-core)
  connectors/openConnectorHost  ── spawns on first use ──►  open-connector sidecar (Bun binary in Dash.app/Contents/Resources)
     keys sealed by secretBox(safeStorage)                     127.0.0.1:<fixed port, fallback random>
     admin + runtime tokens passed via env, never argv         createConnectorRuntime({ dataDir: <userData>/connectors,
                                                                 encryptionKey, adminToken, runtimeToken, apiReference: off })
  mcpController.startServer
     mcpConfig.transport === "openconnector"
        ├─ option A: StreamableHTTPClientTransport → sidecar /mcp  (5 discovery tools)
        └─ option B: in-memory MCP server (builtinServers style): one MCP tool per allowed action,
                     built from the action schemas, calling the sidecar's /v1 actions API
```

## Files

### dash-core (this repo)

| File | New / changed | What |
|---|---|---|
| `electron/connectors/flag.js` | new | `connectorsEnabled()` reads `DASH_EXPERIMENTAL_CONNECTORS`. The only place the flag is read |
| `electron/connectors/openConnectorKeys.js` (+ test) | new | Makes the encryption key, admin token and runtime token on first run. Stores them sealed with the existing `createSecretBox(safeStorage)` in `<userData>/connectors/keys.json` |
| `electron/connectors/openConnectorHost.js` (+ test) | new | Finds the sidecar binary (`process.resourcesPath`, or a dev path), picks the port, spawns it with tokens in env, waits for health, restarts on crash (capped), stops on app quit. Starts on first use, not at launch. Records timings for E1 |
| `electron/connectors/openConnectorClient.js` (+ test) | new | Admin/runtime HTTP calls: catalog search, create API-key connection, start OAuth (opens the system browser, as `mcpOAuthProvider` does), list connections, issue a scoped token per Dash provider, run an action |
| `electron/connectors/actionToolsServer.js` (+ test) | new | Option B: an in-memory MCP server that lists one tool per allowed action (name, description, input schema, read/write from `operationType`) and forwards calls |
| `electron/connectors/ipc.js` | new | Spike-only IPC (`connectors:search`, `connectors:connect`, `connectors:list`), registered only when the flag is on. Called from the Dash Test DevTools console or the demo script, **not from any screen** |
| `electron/controller/mcpController.js` | changed | One new branch in `startServer` for `transport: "openconnector"` (A or B). Flag off: the branch is unreachable |
| `electron/controller/providerController.js` | changed | Accept and save `mcpConfig.transport: "openconnector"` (service, connectionName, connectionId; **no secret** in `providers.json`). Flag off: refused as today |
| `electron/profile/*` | **no change** | Paper fit check only: confirm a saved profile lists the provider without keys and "Add keys for N providers" shows it |
| `docs/spikes/connector-gateway/FINDINGS.md` | new | Results, kept up to date as I go |
| `docs/spikes/connector-gateway/demo.md` | new | Commands John runs to repeat E1–E3 |
| `docs/requirements/prd/connector-gateway-spike.md` | added (copied in, updated) | The approved PRD |

### dash-electron

| File | New / changed | What |
|---|---|---|
| `sidecar/open-connector/server.mjs` | new | ~40 lines: `createConnectorRuntime` + `@hono/node-server` on 127.0.0.1, config from env, `apiReference` off, admin token always set |
| `scripts/build-open-connector.mjs` | new | Bun compile of the sidecar for darwin-arm64 (+ x64). `PROVIDERS=all` or a list; default list = github, slack, notion, jira/confluence, hackernews |
| `forge.config.js` | changed | Add the binary as an extra resource, keep it unpacked, sign it with the app's identity and a hardened runtime. Only when `DASH_EXPERIMENTAL_CONNECTORS=1` at build time, so a normal build is unchanged |
| `entitlements.plist` (or a separate `entitlements.sidecar.plist`) | maybe | Bun executables may need `allow-jit` / `allow-unsigned-executable-memory`. E1 finds out |
| `package.json` | changed | devDependencies: `@oomol-lab/open-connector@1.12.1` (exact), `@hono/node-server`, `bun` (build-time only). Script `build:open-connector` |

### dash-react, dash-registry

No changes. Catalog via registry is a paper design in FINDINGS.

## Dependencies added

- dash-electron (dev/build only): `@oomol-lab/open-connector@1.12.1`, `@hono/node-server`, `bun`.
- dash-core: none. It talks to the sidecar over HTTP with the MCP SDK it already has.
- License: Modified Apache 2.0. Embedding is allowed (PRD §8). Keep `NOTICE.md` attribution beside the binary.

## Experiments, in order, with stop points

### E1: Sidecar in a packaged, signed app. **Stop and report to John after this.**

1. Build the sidecar twice: **all providers** and **selected providers**.
2. Unpackaged first (`npm run link-core` + Dash Test), then a packaged, signed build (`npm run package` with the flag). **Notarization:** John runs `npm run apple-notarize` (it uses his Apple credentials; I don't enter them).
3. Measure each build:

| Measure | How | Kill if |
|---|---|---|
| Cold start (spawn → health OK) | timer in `openConnectorHost` | > 5 s |
| Idle memory of the sidecar | `ps -o rss` after 60 s idle | > 300 MB |
| Added `.app` size | `du -sh` packaged app, flag on vs off | **John decides from the numbers** |
| First action (`hackernews` top stories, no auth) | timer | reported only |
| Signs and launches with hardened runtime; Gatekeeper OK | `codesign --verify --deep --strict`, `spctl -a -vv` | fails for reasons we can't fix |

**Pass:** the packaged, signed build starts the sidecar on first use, health passes, and the no-auth action runs. **Then stop**, post the numbers to John, and get his size limit and go-ahead for E2.

### E2: A connected account as a Dash provider

1. Create a GitHub connection with a test PAT (`connectors:connect`), giving a Dash provider "GitHub (spike)" with `transport: "openconnector"`.
2. **Option A:** sidecar `/mcp` with a token scoped to that one connection.
3. **Option B:** `actionToolsServer` exposing only the allowed actions as their own tools.
4. For both, in Dash Test: grant the provider to a test bot, ask it to read the test account's profile and list one repo's issues. Point a test widget (`useMcpProvider`) at one action.
5. Check: no token in the renderer, `providers.json`, job logs or run history (grep for the PAT and the runtime token); the approval card shows what will be sent; Read-only / Changes labels in the bot's tool list (B should have them, A can't).
6. Fit checks (paper): profile save shows the provider without keys and load lists it under "Add keys"; how a `find_providers` "Connector" tier would rank; whether action schemas give widgets current input shapes (PRD G3).

**Pass:** PRD E2 criteria, plus a written A-vs-B recommendation. Expected: B, because it keeps Dash's per-tool permissions and approval cards.

### E3: One-click OAuth table (Slack, GitHub, Atlassian or Notion)

**Needs John first:** register a **test OAuth app** for each provider under test accounts (I don't create accounts) and put the client IDs (and secrets, if required) in a git-ignored `.env`.

For each provider, record:
- whether OpenConnector accepts a config **without `clientSecret`** (PKCE / public client);
- the redirect rule (exact port, any loopback port, HTTPS only, custom scheme `dash://`). This decides fixed port vs random;
- refresh-token rotation;
- result: **one-click local**, **needs exchange endpoint**, **needs user's own app** or **blocked**.

Slack only: how "Slack (Connector)" and "Slack (Claude)" read side by side in the bot form (PRD G4). Written, not built.

## Testing

- Unit tests for every new dash-core module, with fakes for the sidecar and safeStorage (as `secretBox.test.js` does). `npm run ci` must pass.
- No new e2e flows: the spike adds no screens. Manual runs happen in **Dash Test only**. Never John's real Dash (port 3141), never the `mcp__dash` tools. Windows stay in the background (no focus stealing). At most 2 heavy jobs at once; stop servers when done.
- Flag-off check: with the flag unset, `npm run ci` in both repos is green and a packaged build has no sidecar in it.

## Risks and open points

1. **Signing a Bun binary** with hardened runtime may need JIT entitlements; if notarization rejects it, that's a likely kill.
2. **Size:** an all-providers build will likely add ~150 MB; selected providers should be much smaller, but the Bun runtime alone is tens of MB.
3. **OAuth without a secret** may not be supported by OpenConnector's config. Then "Dash's own app" for some providers needs the stateless exchange endpoint, or the user's own app (the fallback John already chose).
4. **Fixed callback port** may clash with something else on the Mac. Fall back to random for providers that allow any loopback port.
5. **Option A loses Dash's per-tool permissions.** That's why B exists.
6. **Two stores:** OpenConnector keeps tokens in its encrypted SQLite. `providers.json` keeps only names and ids. Disconnecting a provider must delete the OpenConnector connection too (checked in E2).
7. **Downstream effects:** dash-electron yes (packaging, flagged). dash-react none. A normal (flag-off) release is unaffected, but nothing from this branch is released anyway.

## Not in this spike

New screens, the Providers → Connectors rename, the registry catalog feed, a Dash account sync, ChatGPT connectors, an Electron upgrade, Google OAuth.
