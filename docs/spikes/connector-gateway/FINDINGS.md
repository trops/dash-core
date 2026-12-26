# FINDINGS: Connector Gateway Spike (DASH-351)

**PRD:** [connector-gateway-spike.md](../../requirements/prd/connector-gateway-spike.md) · **Plan:** [PLAN.md](PLAN.md) · **Demo:** [demo.md](demo.md)
**Status:** E1 **passed** (in-app on John's Mac; signed, notarized and run in CI). **E1 on Electron 45's own Node (no Bun): passed** — outside the app, in a packaged app on John's Mac, and signed + notarized in CI (2026-12-21). **E2: the wiring works** against a stand-in GitHub (2026-12-21); a real GitHub key, a real AI bot run and one OAuth action are still to do. E3 waits for test OAuth apps.

## Versions tested

| Thing                                       | Version                                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenConnector (`@oomol-lab/open-connector`) | 1.12.1 (pinned exactly)                                                                                                                                   |
| Bun (compiles the sidecar)                  | 1.5.0 (has the Brotli CVE fix; OpenConnector needs ≥ 1.4.4)                                                                                               |
| Electron / its Node                         | 39.8.9 / 22.22.1, below OpenConnector's Node minimum of 22.23.4, so a **Bun sidecar**; then 45.8.2 / 24.24.0 (DASH-352), which runs it on Dash's own Node |
| esbuild (bundles it for Node)               | 0.25.12 (already in dash-electron)                                                                                                                        |
| dash-core / dash-electron                   | spike branches `feat/DASH-351-connector-gateway-spike` off master (2026-12-20)                                                                            |
| Mac                                         | Apple Silicon, macOS 26.3                                                                                                                                 |

## E1: Sidecar in the packaged app (**pass**)

### Numbers

| Measure                                                 | Selected providers¹ | All providers | Kill limit       |
| ------------------------------------------------------- | ------------------- | ------------- | ---------------- |
| Sidecar file                                            | **137 MB**          | 260 MB        | **John decides** |
| … zipped (what a download adds)                         | 66 MB               | 80 MB         |                  |
| Cold start, spawn → healthy (first run of a new binary) | 1.9 s               | 3.8 s         | 5 s              |
| Cold start, spawn → healthy (normal)                    | **0.08 s**          | 0.15 s        | 5 s              |
| Memory after first action                               | 59–60 MB            | 172 MB        | 300 MB           |
| Memory idle (60 s)                                      | **39–60 MB**        | 172 MB        | 300 MB           |
| First action (`hackernews.get_top_stories`, no sign-in) | 0.17–0.18 s         | 0.15 s        | —                |

¹ github, slack, notion, jira, confluence, hackernews. The packaged-app figures (first column) come from **inside "Dash Connector Spike.app"** on John's Mac. Started through `window.mainApi.connectors.start()` it took 80 ms to healthy, the first action took 173 ms, memory was 59 MB, and 39 MB after 60 s idle.

**Where the size comes from:** the Bun runtime alone is **~132 MB** (`node_modules/bun/bin/bun` is 139 MB). Provider code adds ~4 MB for six providers and ~125 MB for all. So the floor for any sidecar on Bun 1.5 is about 130 MB on disk. The Dash app is 1.1–1.2 GB today (app.asar 761 MB), so the selected build adds roughly **12%**.

### What was checked

- ✅ Started from the packaged app's `Contents/Resources/open-connector-sidecar`, **only on first use** (nothing at launch).
- ✅ Listens on **127.0.0.1 only** (`lsof`: `127.0.0.1:47153`).
- ✅ Keys file `<userData>/connectors/keys.json` is mode 600 and holds three `enc:v1:` values (sealed by the macOS keychain). No key or token is on disk in plain text.
- ✅ The status Dash returns to the renderer never contains a token (unit test plus live check).
- ✅ A bad action id (`../v1/health`) is refused before it reaches the sidecar.
- ✅ **Quitting Dash stops the sidecar** (the pipe closes; pid gone within 5 s).
- ✅ Flag off: no IPC registered (unit test), and a flag-off build bundles no sidecar (`forge.config.js` evaluated without the flag: no `extraResource`).
- ✅ dash-core `npm run ci` passed (all validation steps, dist outputs present).
- ✅ **Signed, notarized, and runs under the hardened runtime** ([run 50650106421](https://github.com/trops/dash-electron/actions/runs/50650106421), workflow `spike-connector-gateway.yml`, artifact only, no release):
  - App `codesign --verify --deep --strict` OK, `spctl` OK. The sidecar is signed with Dash's Developer ID, flags `library-validation,runtime`, and needs **only `allow-jit`** (Dash's existing entitlements; nothing new).
  - Apple notary service: **Accepted**, stapled. Gatekeeper accepts the notarized app from the DMG.
  - The signed sidecar run from the notarized DMG: healthy in 0.9 s (cold CI runner), Hacker News action OK, 58 MB.
  - Notarized arm64 DMG: 379 MB.
- ⏳ Force-kill of Dash (not a clean quit): not tested yet. Expected to behave the same, because the sidecar's stdin closes either way.

### Things found while building E1

1. **OpenConnector's own MCP endpoint has 5 general tools** (`search_actions`, `execute_action`, …), not one tool per action. Dash's per-tool allow-lists, Read-only / Changes labels and approval cards would only ever see `execute_action`. E2 compares this with a per-action adapter.
2. **`providerClass: "connector"` is already taken** in dash-core (LLM/Claude connectors). The new kind should be `providerClass: "mcp"` with `mcpConfig.transport: "openconnector"`.
3. **Packaging trap (fixed):** Electron Forge packed `build-sidecar/` into `app.asar` too, shipping the sidecar twice. Fixed with a `packagerConfig.ignore` for that folder.
4. **Identity trap (avoided):** a worktree build with the usual `.env` would share the real Dash's data folder. The spike app is built as "Dash Connector Spike" with `REACT_APP_IDENTIFIER=dash-connector-spike`. Any future test build needs the same care.
5. **Lockfile drift:** adding OpenConnector to dash-electron's devDependencies moved 10 top-level packages to newer minor versions (e.g. zod 4.3.6 → 4.6.7, @hono/node-server 1.19.9 → 2.1.13). Harmless on the spike branch, but **a production version should give the sidecar its own `package.json` / lockfile** (e.g. `sidecar/open-connector/package.json`) so the app's dependencies never move.
6. The renderer needed a small `mainApi.connectors` group (`electron/api/connectorsApi.js`) to reach the spike IPC. It wasn't in PLAN's file list; added and noted here.
7. dash-electron calls `dashCore.setupConnectorIpc?.()`, so a dash-electron build against a dash-core without the spike still starts.

## Production path: where the size goes (John asked, 2026-12-20)

The ~130 MB is the **Bun runtime**, needed only because Electron 39's Node (22.22.1) is older than OpenConnector's minimum. Production options:

1. **Upgrade Electron to 43.8.4+ (Node 24.22.1+; tracked in DASH-352) and run OpenConnector on Electron's own Node** (a `utilityProcess`, still isolated). No second runtime ships, so the cost is just OpenConnector's code: a few MB for a handful of providers, up to ~170 MB unpacked for all (to be measured). Electron 39 has had no release since May 2026 and is outside Electron's "latest three majors" support window (43–45 today; newest is 45.8.2, all on Node 24.24), so this upgrade is worth doing anyway.
2. **Download the helper on first use.** Dash.app stays the same size; the first time someone adds a Connector, Dash fetches the signed, notarized helper (~66 MB) and checks its signature. Good if the Electron upgrade has to wait.
3. **Bundled helper (what E1 tested):** works today, +137 MB on disk.

Recommendation: 1 for the real build, 2 as a fallback if the upgrade is delayed.

## E1 again: on Electron 45's own Node, no Bun (2026-12-21)

DASH-352 moved Dash to Electron 45.8.2 (Node 24.24.0, above OpenConnector's `^24.22.1`), so option 1 above was tried.

**How it runs:** `npm run build:open-connector-node` bundles `sidecar/open-connector/server.mjs` and only the chosen providers with esbuild (already in the app's dependencies), and copies just their catalog and the migrations beside it (`build-sidecar/open-connector-node/`). Dash starts it with **its own binary**: `spawn(process.execPath, [server.mjs], { env: { ELECTRON_RUN_AS_NODE: "1", … } })`, the same way Dash already runs `command: "node"` MCP servers. Everything else is unchanged: secrets only in the child's env, 127.0.0.1 only, start on first use, stop when Dash quits. OpenConnector ships compiled JavaScript and uses the built-in `node:sqlite`, so there is nothing native to rebuild.

| Measure                                     | Bun helper (selected) | **Electron's Node (selected)¹**   | Electron's Node (all providers)     |
| ------------------------------------------- | --------------------- | --------------------------------- | ----------------------------------- |
| Added to the app on disk                    | 137 MB                | **3.9 MB** (0.9 MB of it catalog) | 148 MB (119 MB catalog, 29 MB code) |
| Spawn → healthy                             | 0.08 s                | **0.12 s**                        | 0.21 s                              |
| First action (`hackernews.get_top_stories`) | 0.17 s                | **0.15–0.16 s**                   | 0.39 s                              |
| Memory after first action                   | 59–60 MB              | **91–92 MB**                      | 193 MB                              |
| Memory idle (60 s)                          | 39–60 MB              | **90 MB**                         | 147 MB                              |

¹ Same six providers as E1. Measured on John's Mac with Electron 45.8.2's binary as Node, three runs plus a run through dash-core's real `createOpenConnectorHost` (`scriptPath` mode): healthy in 117 ms, first action 149 ms (500 story ids), 91 MB, status never shows a token, process gone after Dash's stop.

**Memory:** Electron's binary running as plain Node uses **55 MB by itself**, so OpenConnector adds ~36 MB; the Bun helper had a smaller base. All within the 300 MB limit.

**Size:** the 137 MB Bun runtime is gone. Six providers add 3.9 MB to Dash. All providers' code is 29 MB; most of the rest is their catalog (119 MB), which the PRD already plans to deliver through dash-registry rather than ship.

**Found while doing it:**

1. OpenConnector's build helper (`getConnectorBuildOptions`) is written for Bun, but its provider plugin works with esbuild as-is. Only its end-of-build check reads Bun's `result.success`; the script checks the registry was replaced itself.
2. Bundled, the runtime looks for its catalog beside the bundle; the script points that at `./open-connector/`.
3. **All providers:** the SFTP provider pulls `ssh2`, which has two optional native add-ons loaded inside try/catch. They are left out (`.node` files external); ssh2 falls back to plain JavaScript. The six selected providers don't use them.
4. Run unbundled (straight from `node_modules`), it loads every provider: 227 MB. Bundling with only the chosen providers is what keeps it small.

**Code (spike branches, pushed 2026-12-21):** dash-core `openConnectorHost.js` takes `scriptPath` (+ `nodeBinary`, default `process.execPath`) besides `binaryPath`, with 3 new tests (15 pass). dash-electron `public/electron.js` uses the Node bundle when it's present and Electron's Node is ≥ 24.22, else the Bun helper; `forge.config.js` ships `open-connector-node/` in a flagged build (`DASH_CONNECTORS_RUNTIME=bun` ships the Bun helper instead).

### Packaged app and signed build (2026-12-21): **pass**

| Check                                                                                        | Result                                                                                                                                                          |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signed + notarized CI build (arm64, `spike-connector-gateway.yml`, run 50849675772)          | App signature OK, Gatekeeper OK, notarization **Accepted**; the bundle is 4.3 MB inside the app, sealed by the app's own signature (no separate helper to sign) |
| OpenConnector on the notarized app's own binary (`ELECTRON_RUN_AS_NODE`, hardened runtime)   | Node 24.24.0; healthy in 615 ms cold on the CI runner (OpenConnector ready in 225 ms); `hackernews.get_top_stories` OK; 97 MB                                   |
| Packaged "Dash Connector Spike" on John's Mac, Dash's real host through `mainApi.connectors` | `start()` 151 ms (spawn → ready 122 ms, → healthy 127 ms); first action 168 ms (status 200, story ids); 85 MB after start, 92 MB after the action; 0 restarts   |
| The process                                                                                  | The app's own binary as Node, listening on `127.0.0.1:47153` only                                                                                               |
| Keys                                                                                         | Its own keychain item ("Dash Connector Spike Safe Storage"), created with no prompt; status never shows a token                                                 |
| Quit                                                                                         | OpenConnector gone within 1 s of quitting the app                                                                                                               |

**Found:** Electron names the data folder and the safeStorage keychain item after package.json's `productName`, not the bundle name or `REACT_APP_PACKAGE_NAME`. The spike app was still "Dash" inside, so opened on a Mac with Dash it would have used the real Dash's `~/Library/Application Support/Dash` and "Dash Safe Storage" key. The local check set `productName` and its own `--user-data-dir`; the spike workflow now sets `productName` too. Worth remembering for any side-by-side build of Dash (Dash Test sets `--user-data-dir`).

**Not checked:** a long-running session (hours), sleep/wake, and a crash restart inside the packaged app; these belong with E2, where bots use it for real.

**Updated recommendation:** run OpenConnector on Electron's own Node. Ship a few providers' code in the app and fetch the catalog (and possibly provider code) through dash-registry.

## E2: Connected account as a Dash provider

**Built (spike branch, behind the flag):** connecting an account saves an ordinary Dash provider (`providerClass: "mcp"`, `mcpConfig.transport: "openconnector"`). It holds the service and the account's id, never a key. Settings › Connections is the screen (see Built since).

### Which wiring: one tool per action (B)

|                                                    | A: OpenConnector's `/mcp`                      | B: Dash's own adapter (`actionToolsServer.js`) |
| -------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| Tools Dash sees                                    | 5 general ones; `execute_action` runs anything | One per allowed action, e.g. `create_issue`    |
| Allow or refuse one action (provider, bot, widget) | No                                             | **Yes**, with today's grants                   |
| Reads / changes labels                             | No: `execute_action` counts as a change        | **Yes**, from OpenConnector's `operationType`  |
| Approval card                                      | "execute_action"                               | The action and what it will send               |

**Recommendation: B.** A can't keep Dash's per-tool permissions.

### What was checked

Dash's real provider, MCP, tool-selection and permission code, and the real OpenConnector bundle on Electron 45.8.2's binary. GitHub was a stand-in with two made-up accounts, and the "AI" was a direct call into the bot's permission gate.

| Check                                                | Result                                                                                 |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Two GitHub accounts as two providers                 | Each acts as its own account                                                           |
| A wrong key                                          | Refused by the service; nothing saved                                                  |
| Provider limit, narrowed by the bot's own picks      | The bot sees only those actions                                                        |
| Bot permission gate                                  | A read runs; `create_issue` asks first, showing its input                              |
| Widget (enforcement on)                              | Refused before a grant; reads the granted action; another action still refused         |
| Limit changed while running                          | Counts on the next call (a read may repeat an answer up to 5 s old: Dash's read cache) |
| Second lock: the provider's own token, used directly | Other account, other action and account management all refused                         |
| A start call carrying another account's config       | Ignored: the saved provider decides                                                    |
| Provider deleted                                     | Its key is deleted from OpenConnector too; a rename keeps it                           |
| Stop                                                 | Its token is revoked; tokens left by a crash are revoked on the next first use         |
| Keys and tokens                                      | None in the clear on disk, in logs or in answers                                       |

### Facts that shape the real build

1. **An empty list in an OpenConnector token means "everything".** `connectorTokenPolicy.js` refuses to make one.
2. **A token's lists hold 128 rules.** The full catalog has 1,788 providers and 23,306 actions; 19 providers have over 128 actions. Past 128 the token allows the service and blocks the rest; if neither fits, Dash refuses with a plain message.
3. **Action schemas:** every action has an input and an output schema, so widgets can get typed inputs (PRD G3).
4. **GitHub has 147 actions, 81 of them reads.** Choosing needs search and a sensible start. The spike starts read-only; that is a choice for the mockup.
5. **Catalog updates:** the catalog is files beside the bundle, read when OpenConnector starts, so new data needs a restart of the helper. New actions also need provider code, which is in the bundle.

### Gaps the real build must close

1. **One bot with two accounts of the same service.** Both accounts offer the same tool names. The Claude engine's tool bridge refuses duplicate names and Dash hides that error, so **the bot loses all its Dash tools** (checked 2026-12-21). A program bot's call goes to the last account instead, whichever one it named. **This is in Dash today** for any two MCP providers that share a tool name; connectors would make it common. **Closed 2026-12-22:** a bot can hold only one provider of each service (DASH-353), and connector tools carry their app's name (`create_task_todoist`), so tools of different apps no longer clash.
2. **Profiles.** Fixed 2026-12-26: a connection comes back as the same app, waiting for its key.

### Not done

- A real key for a paid service. Every one of the 38 services that take a key was tried with a made-up key; none accepts it.
- An OAuth action (needs a test OAuth app; moves to E3).

## Built since (2026-12-22)

- **Settings › Connections** replaces Providers & tools: what is connected, then every app, with a connect window for each.
- **39 services** in the bundle that can be connected (38 with a key, Hacker News with none). Jira is in the bundle but offers sign-in only, so it isn't shown.
- **Home-network addresses** are allowed (`network.allowPrivateNetwork`), because Home Assistant is nearly always on one. This Mac itself, link-local, metadata and IPv6 addresses stay blocked. The setting is for the whole helper, so any self-hosted service it supports can be reached on the home network, not only Home Assistant.
- **Home Assistant's key** is not checked by OpenConnector, so Dash tries it with one read (`get_config`) and drops the account if it is refused.

Checked in Dash Test through the screens, with real Claude runs: Hacker News (real service) and a stand-in Home Assistant connected; still there after a restart; one bot used both in one run; a wrong key refused; a change waited for approval and ran only after Allow once; a second account of the same app greyed out for that bot; delete.

## On for everyone (2026-12-26)

The flag is gone and every packaged app has the helper. Checked with the real helper, through Dash's own host and links, against Hacker News:

- **Killed five times in a row:** the next call started it again and answered in about 0.3 s, on the same connection. Before, three failures in a whole session turned it off until Dash restarted; now only three failed starts in a row do.
- **Killed in the middle of a call:** that one call fails with an error; the next works. Dash doesn't repeat it by itself, since a change (a new issue, a message) might already have gone through.
- **Frozen for 45 s and woken,** a stand-in for sleep: the next call works. A real night of sleep hasn't been tried.

## E3: One-click OAuth table

_Not started. Needs test OAuth apps registered by John (Slack, GitHub, Atlassian or Notion)._

## Fit checks (paper)

_After E2._

## Go / no-go

_After E2 and E3._ **E1 alone: go.** Startup, memory, signing and notarization are all well within limits. On Electron 45's own Node the size question is settled: six providers add 3.9 MB instead of 137 MB.
