# @trops/dash-core

Core framework for [Dash](https://github.com/trops/dash-electron), a desktop app for dashboards of widgets and teams of AI bots. Provides the widget system, layout engine, connections, bots and their workflows, checks and jobs, the app's screens, and the Electron main process layer.

A **connection** in the app is a **provider** in this code; the two words mean the same thing.

## Installation

```bash
npm install @trops/dash-core
```

**Peer dependencies:** `@trops/dash-react`, React 18, Tailwind CSS 3, `react-router-dom` 6, `react-dnd` 16 and a few others. See `peerDependencies` in [package.json](package.json) for the exact versions.

## Export Paths

### Renderer (React)

UI framework — contexts, hooks, models, components, widget system. It has no Electron dependency of its own; the host app passes in the API. The main exports:

```javascript
import {
  ComponentManager,
  DashboardPublisher,
  ErrorBoundary,
  // Contexts
  AppContext,
  DashboardContext,
  ThemeWrapper,
  ProviderContext,
  // Hooks
  useDashboard,
  useMcpProvider,
  useWidgetProviders,
  useWidgetEvents,
  useScheduler,
  useNotifications,
  // Models
  DashboardModel,
  LayoutModel,
  ThemeModel,
  // Components
  DashboardStage,
  LayoutBuilder,
  DashSidebar,
  AppSettingsModal,
  LeadWorkspace,
  // Widget
  Widget,
  WidgetFactory,
  ExternalWidget,
} from "@trops/dash-core";
```

It also re-exports everything from `@trops/dash-react`.

### Electron (Main Process)

Controllers, IPC handlers, events, and widget pipeline for Electron apps.

```javascript
const {
  // Factory
  createMainApi,
  // Controllers
  providerController,
  mcpController,
  workspaceController,
  themeController,
  registryController,
  botController,
  mcpDashServerController,
  // Widget pipeline
  widgetRegistry,
  widgetCompiler,
  dynamicWidgetLoader,
  // Events
  events,
} = require("@trops/dash-core/electron");
```

### Scanner (Node)

`@trops/dash-core/scanner` finds the MCP tools a widget package uses, for its registry manifest. It's plain Node, with no Electron.

### Command line

| Command              | What it does                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| `dash-check`         | Runs a repo's checks (`.dash/checks`) the way Dash does. `npx -p @trops/dash-core dash-check --list` |
| `dash-scan-manifest` | Scans a widget package for the MCP permissions its manifest should declare                           |

## Architecture

```
@trops/dash-core
├── src/                    Renderer layer (ESM + CJS)
│   ├── Api/                IPC API clients
│   ├── Components/         The app's screens and parts
│   ├── Context/            React Context providers
│   ├── Models/             Data models (Dashboard, Layout, Theme, etc.)
│   ├── Widget/             Widget, WidgetFactory, ExternalWidget
│   ├── Widgets/Bots/       Built-in bot widgets
│   ├── hooks/              useDashboard, useMcpProvider, useWidgetProviders, etc.
│   └── utils/              Bundle loader, layout helpers, validation
│
├── electron/               Electron layer (CJS only)
│   ├── api/                Renderer-side bridge + createMainApi factory
│   ├── controller/         Business logic (providers, MCP, themes, bots, etc.)
│   ├── events/             Event channel names
│   ├── bots/               Bot runner, teams, permissions, budgets, AI engines
│   ├── jobs/               Job tracker, store and logs
│   ├── checks/             Check runner and check kinds
│   ├── skills/             Skill library and tools
│   ├── mcp/                Dash's MCP server tools + the MCP server catalog
│   ├── registry/           Registry packages
│   ├── security/           File, network and install gates
│   └── utils/              File, color, browser utilities
│
└── skills/                 Built-in bot skills (SKILL.md folders)
```

### Renderer Layer (`src/`)

| Module               | Key Files             | Purpose                                                                                                                                                         |
| -------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ComponentManager** | `ComponentManager.js` | Widget registration, config resolution                                                                                                                          |
| **Context**          | `Context/`            | AppContext, DashboardContext, ThemeWrapper, ProviderContext, WidgetContext, WorkspaceContext                                                                    |
| **Hooks**            | `hooks/`              | For widgets: useWidgetEvents, useMcpProvider, useWidgetProviders, useScheduler, useNotifications. `hooks/index.js` lists the public ones; the rest are internal |
| **Models**           | `Models/`             | DashboardModel, LayoutModel, ThemeModel, ComponentConfigModel, SettingsModel, etc.                                                                              |
| **Api**              | `Api/`                | DashboardApi, ElectronDashboardApi, WebDashboardApi, MockDashboardApi, WidgetApi, ThemeApi                                                                      |
| **Components**       | `Components/`         | Dashboard, Layout, Navigation, Settings, Create, Bots (with Workflow), LeadWorkspace, PlannerRail, Jobs, Checks, Theme, Provider, etc.                          |
| **Widget**           | `Widget/`             | Widget, WidgetFactory, ExternalWidget                                                                                                                           |
| **Utils**            | `utils/`              | widgetBundleLoader, layout, validation, mcpUtils, resolveIcon, themeGenerator, etc.                                                                             |

### Electron Layer (`electron/`)

| Module              | Key Files                                                          | Purpose                                                                                                                        |
| ------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **Controllers**     | `controller/`                                                      | One per area: providerController, mcpController, workspaceController, themeController, registryController, botController, etc. |
| **APIs**            | `api/`                                                             | The `mainApi` namespaces the renderer calls, combined by `mainApi.js` (createMainApi factory)                                  |
| **Events**          | `events/`                                                          | Event channel definitions for each module                                                                                      |
| **Widget Pipeline** | `widgetRegistry.js`, `widgetCompiler.js`, `dynamicWidgetLoader.js` | Install, compile (esbuild), and load external widgets                                                                          |
| **Bots and jobs**   | `bots/`, `jobs/`, `checks/`, `skills/`                             | Run bots, check their work, record it as jobs, load skills                                                                     |
| **MCP client**      | `controller/mcpController.js`, `mcp/mcpServerCatalog.json`         | Connects to MCP servers (local processes or streamable HTTP); the catalog defines the known ones                               |
| **MCP server**      | `controller/mcpDashServerController.js`, `mcp/*Tools.js`           | Dash's own MCP server, for AI clients outside Dash                                                                             |

### Build Output and Tooling

```
dash-core/
├── dist/                            # Build output — never edit manually
│   ├── index.js                     # Renderer CJS
│   ├── index.esm.js                 # Renderer ESM
│   ├── electron/index.js            # Electron CJS
│   ├── scanner/index.js             # Scanner CJS
│   ├── mcp/                         # MCP catalog and bundled servers
│   └── checks/                      # Sealed runner for script checks
├── docs/                            # Technical docs
│   └── requirements/prd/            # Product Requirements Documents
├── scripts/                         # CI, release and command-line scripts
├── .dash/checks/                    # This repo's own Dash checks
├── .github/workflows/
│   ├── pr-ci.yml                    # Validates every pull request
│   ├── release-package.yml          # Publishes to npm on push to master
│   └── update-open-prs.yml
├── rollup.config.renderer.mjs
└── rollup.config.electron.mjs       # Electron and scanner
```

## Key Patterns

### createMainApi Factory

The host app's preload script exposes the core APIs to the renderer. `defaultMainApi` has all of them; `createMainApi(extensions)` adds custom ones:

```javascript
const { contextBridge } = require("electron");
const { createMainApi } = require("@trops/dash-core/electron");

const api = createMainApi({
  myCustomApi: require("./myCustomApi"),
});
contextBridge.exposeInMainWorld("mainApi", api);
```

### Provider System

Providers are read from `AppContext.providers`, **not** `DashboardContext.providers`. This is due to component tree ordering — DashboardWrapper renders before providers are loaded. Credentials are encrypted on disk with Electron's `safeStorage`.

### ThemeContext Import Rule

Always import `ThemeContext` from `@trops/dash-react` to avoid dual context instances:

```javascript
// CORRECT
import { ThemeContext } from "@trops/dash-react";

// WRONG — a context of your own never sees the app's theme
const ThemeContext = createContext();
```

### MCP Provider Lifecycle

1. Widget mounts -> `useMcpProvider("slack")` hook runs
2. Hook reads provider from `AppContext.providers` (with `mcpConfig` and credentials)
3. Calls `dashApi.mcpStartServer()` -> IPC -> `mcpController` starts the server's process, or connects to it over streamable HTTP
4. Server returns available tools -> hook filters by `allowedTools` if specified
5. Widget calls `callTool("send_message", args)`. The call can wait for the user to allow it, so it times out only after 5.5 minutes
6. Widgets on one dashboard share a server. When the last one unmounts, the hook calls `mcpStopServer()`

### Bots, Checks and Jobs

- A **team** is a dashboard's bots, with one **lead** the user talks to. Its **Workflow** is the bots' steps in order, with checks and stops between them.
- `BotRunner` runs a bot on one of three engines (`electron/bots/engines/`): a tool loop over a model API, the Claude Agent SDK, or a program with no AI.
- **Checks** (`electron/checks/`) hold a bot's work until it passes. Many come from [@trops/dash-check](https://github.com/trops/dash-check); add new deterministic checks there.
- A **job** (`electron/jobs/`) records one chain of work: its steps, checks, tries and logs.
- **Skills** are `SKILL.md` folders a bot loads only when it needs them: the built-in ones in `skills/`, and the user's own.

Read the [user guide](docs/BOTS_AND_JOBS.md) and [developer guide](docs/BOTS_DEVELOPER.md) before changing any of these.

### Dash's MCP Server

`mcpDashServerController` serves Dash's tools over HTTPS on `127.0.0.1` (port 3141 by default), with a bearer token and a self-signed certificate. It's off until the user starts it. Tools are registered in `electron/mcp/*Tools.js`, and `toolSwitches.js` decides which are offered; the bot tools are off by default. The user can also let chosen computers on the home network ask team leads questions (Settings › MCP Server › Other computers, off by default): `networkListener.js` is a second server on this computer's private address, port 3143, with its own certificate, one key per computer (`allowedComputers.js`) and four fixed tools. See dash-electron's [MCP Dash Server](https://github.com/trops/dash-electron/blob/master/docs/MCP_DASH_SERVER.md) reference.

### ComponentManager

- `registerContainerTypes(LayoutContainer, LayoutGridContainer)` -- auto-called on import
- `registerWidget(config, name)` adds a widget under its scoped id (`scope.package.Component`); `config(name)` reads its config
- `_sourcePackage` is set on external widget configs by the host app (dash-electron's `src/Dash.js`)
- `loadWidgetComponents` (in `electron/widgetRegistry.js`) enriches registry entries with `.dash.js` metadata

### Widget Bundle Loading

- `widgetBundleLoader.js` evaluates CJS bundles with `new Function()` + require shim
- **Critical:** the host app must call `setHostModules({ "@trops/dash-core": dashCore })` at startup, so external widgets share its ComponentManager
- `extractWidgetConfigs` requires `typeof entry.component === "function"`

### Layout System

- **Grid path vs non-grid path**: Grid cells use `layout.find()` which returns raw items WITHOUT LayoutModel processing.
- **LayoutModel**: Refreshes `eventHandlers`/`events` from `ComponentManager.config()` -- critical for keeping config fields up-to-date in the edit modal.

## Key Files

| File                                        | Purpose                                                      |
| ------------------------------------------- | ------------------------------------------------------------ |
| `src/index.js`                              | Main renderer export + auto-registration                     |
| `electron/index.js`                         | Main electron export                                         |
| `electron/api/mainApi.js`                   | `createMainApi(extensions)` factory                          |
| `src/ComponentManager.js`                   | Widget registration system                                   |
| `src/Context/ThemeWrapper.js`               | Theme provider (imports ThemeContext from @trops/dash-react) |
| `src/Context/DashboardWrapper.js`           | Dashboard context + provider passing                         |
| `src/hooks/useMcpProvider.js`               | MCP server connection and tool calling                       |
| `src/hooks/useWidgetProviders.js`           | Widget provider resolution                                   |
| `src/hooks/useWidgetEvents.js`              | Publishing and listening for events between widgets          |
| `src/utils/widgetBundleLoader.js`           | CJS bundle evaluation in renderer                            |
| `src/Models/LayoutModel.js`                 | Layout processing, refreshes events from ComponentManager    |
| `src/Models/ComponentConfigModel.js`        | Normalizes widget config with defaults                       |
| `electron/controller/providerController.js` | Provider CRUD + encryption                                   |
| `electron/controller/mcpController.js`      | MCP server start/stop/call                                   |
| `electron/controller/botController.js`      | Runs bots, holds work for checks, owns the job tracker       |
| `electron/widgetRegistry.js`                | Widget install/uninstall persistence                         |
| `electron/widgetCompiler.js`                | esbuild compilation pipeline                                 |
| `electron/mcp/mcpServerCatalog.json`        | MCP server definitions                                       |

## Documentation

See [docs/INDEX.md](docs/INDEX.md) for the full documentation index:

- [Widget System](docs/WIDGET_SYSTEM.md) -- Architecture, auto-registration, hot reload
- [Widget API](docs/WIDGET_API.md) -- Management methods reference
- [Widget Development](docs/WIDGET_DEVELOPMENT.md) -- Create and test widgets
- [Widget Registry](docs/WIDGET_REGISTRY.md) -- Packaging and distribution
- [Provider Architecture](docs/PROVIDER_ARCHITECTURE.md) -- Three-tier storage model
- [Client Cache](docs/CLIENT_CACHE.md) -- SDK client caching
- [Widget Provider Configuration](docs/WIDGET_PROVIDER_CONFIGURATION.md) -- Configure providers in widgets
- [Bots, Checks and Jobs](docs/BOTS_AND_JOBS.md) -- User guide
- [Bots and Jobs: Developer Guide](docs/BOTS_DEVELOPER.md) -- Job tracker, check runner, adding a check
- [Testing](docs/TESTING.md) -- Provider and widget testing guides
- [Product Requirements](docs/requirements/README.md) -- PRDs and feature specs

## Related Packages

| Package             | Purpose                        | Location                                                |
| ------------------- | ------------------------------ | ------------------------------------------------------- |
| `@trops/dash-react` | UI component library           | [dash-react](https://github.com/trops/dash-react)       |
| `@trops/dash-check` | Check library for bots' work   | [dash-check](https://github.com/trops/dash-check)       |
| `dash-electron`     | The Dash app, and its template | [dash-electron](https://github.com/trops/dash-electron) |

## Development

```bash
# Install (CI validates on Node 20)
npm ci

# Build both layers
npm run build

# Build renderer only
npm run build:renderer

# Build electron only
npm run build:electron

# Jest tests (src/)
npm test

# Lint
npm run lint

# Format code
npm run prettify

# Everything CI runs: format, lint, build, all tests (needs nvm)
npm run ci
```

Changes go in through pull requests. A merge to `master` publishes to npm through GitHub Actions. [CLAUDE.md](CLAUDE.md) describes the full process.

### Build Output Verification

After any build, always verify the output files exist:

```bash
ls dist/index.js dist/index.esm.js dist/electron/index.js dist/scanner/index.js
```

A build that exits 0 but produces incomplete output is a silent failure.

### Rollup Configuration

**Renderer** (`rollup.config.renderer.mjs`):

- Input: `src/index.js`
- Output: CJS (`dist/index.js`) + ESM (`dist/index.esm.js`)
- Externals: every dependency and peer dependency, plus @babel/runtime

**Electron** (`rollup.config.electron.mjs`):

- Input: `electron/index.js`, and `electron/utils/scanWidgetPackagePermissions.js` for the scanner
- Output: CJS only (`dist/electron/index.js`, `dist/scanner/index.js`)
- Externals: electron, Node builtins and the runtime dependencies. **A new entry in `dependencies` that the Electron layer uses must be added to `EXTERNAL`**

## Troubleshooting

**Build exits 0 but dist files are missing:** Silent rollup failure -- check for unresolved imports or circular dependencies.

**`dist/electron/index.js` missing after build:** Electron rollup config may have failed silently. Run `npm run build:electron` alone to isolate.

**Consumer app breaks after a dash-core change:** Fix root cause in dash-core, don't modify dash-electron as workaround.

**ThemeContext not updating in consumer:** Verify ThemeContext is imported from `@trops/dash-react` everywhere.

**MCP tools not appearing in widget:** Check that `AppContext.providers` (not `DashboardContext.providers`) is the source.

## License

MIT
