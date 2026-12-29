# PRD: Connector Gateway Spike (OpenConnector as a Dash provider kind)

**Status:** On for everyone (2026-12-26, John: "turn it on"). The helper is part of every Dash build and starts the first time a connection needs it; `DASH_EXPERIMENTAL_CONNECTORS` is gone. E1 and E2 done; E3 (sign-in through the browser, Google) not started. What follows is the spike as it was planned.
**Ticket:** DASH-351
**Plan:** [docs/spikes/connector-gateway/PLAN.md](../../spikes/connector-gateway/PLAN.md)
**Owner:** John
**Type:** Spike: working code behind a flag plus a written go / no-go. Nothing ships.
**Repos:** `dash-core` (runtime host, provider kind, tests), `dash-electron` (packaging, signing, e2e). `dash-registry` and `dash-react`: read only.
**Timebox:** about one week of agent work.

---

## How to run this spike (for Claude Code)

1. **Follow each repo's CLAUDE.md protocol as written:** sync, PRD gate, PLAN → IMPLEMENT → VALIDATE, cross-repo order. **Stop before RELEASE.** File a DASH Jira ticket for the spike first; branches are `feat/<TICKET>-connector-gateway-spike`, not a new naming scheme.
2. **PLAN first.** Write `docs/spikes/connector-gateway/PLAN.md` in dash-core: files touched, the measurements, and the thresholds for the kill criteria. Wait for John's OK.
3. **Behind a flag.** Use `DASH_EXPERIMENTAL_CONNECTORS=1`, or the repo's existing flag mechanism if one exists. With the flag off, Dash behaves exactly as it does today.
4. **No new screens.** Use the existing Providers screens and forms. Anything the spike can't show there is written down in FINDINGS, not built. New UI later needs an approved mockup (dash-ui-change skill).
5. **Reuse Dash's model.** A connected account is called a **connector** in FINDINGS and the UI (§9). In code it is a provider: named, stored in `providers.json`, encrypted with safeStorage. Don't add a parallel "connections" model or a `ConnectorService` beside `providerController` / `mcpController` unless the PLAN shows the existing ones can't host it.
6. **Check the source; trust it over this PRD.** Read the current `@oomol-lab/open-connector` package and docs before writing integration code, and record the version tested. Its docs clearly cover Docker and a standalone binary. The in-process embed API (`createConnectorRuntime()`) still has to be confirmed.
7. **Never commit secrets.** Test credentials go in a git-ignored `.env`. Use test accounts and test OAuth apps only, never John's personal Google account.
8. Record findings as you go in `docs/spikes/connector-gateway/FINDINGS.md`.

---

## 1. Problem

Dash's providers are set up by hand: 13 built-in catalog entries, MCP servers people find and install, and LLM connectors. That has three costs:

- **It doesn't scale.** John can't write and maintain a provider for every service users want.
- **It breaks quietly.** When a service changes its API, a hand-made provider and the widget inputs built on it don't find out. They just break.
- **Setup is work.** A user often needs a Google Cloud project, a personal access token or an MCP server command before a widget or bot can run. Dash should offer a **ready connection: one click, sign in, done.**

Composio solves this, but its runtime is closed, self-hosting is Enterprise-only, and it keeps every user's tokens in its cloud. **OpenConnector** (oomol-lab/open-connector) is open and embeddable, and claims a large catalog of providers and actions. This spike tests whether it can give Dash a big, maintained catalog with one-click sign-in **while credentials stay on the user's Mac.**

## 2. Goals

| #   | Goal                                                | How we'll know                                                                                                                                                                                                                                                     |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1  | **One-click ready connections** for common services | Add → Sign in → a working provider, with no developer console, project or token copy-paste for the priority providers (or a clear list of which still need one)                                                                                                    |
| G2  | **Many more services** that John doesn't maintain   | Catalog size and coverage of the services Dash users ask for; catalog updates arrive without a Dash release                                                                                                                                                        |
| G3  | **Know when a service changes**                     | Action input/output schemas come from the catalog, so a widget or bot sees the current shape, not a stale hand-written one                                                                                                                                         |
| G4  | **Keep LLM connectors, and let the user choose**    | A user on their own Claude (and later ChatGPT) subscription keeps using the connectors already in that account. For a service offered both ways (e.g. Slack), the user picks which one a bot uses. OpenConnector is an extra kind of provider, never a replacement |

**Known limitation (accepted, John 2026-12-20):** Gmail and other Google services with restricted scopes are **not** a goal for OpenConnector. On Dash alone they need the user's own Google Cloud project, as they do today. The easy path for Google is the LLM connectors the user already has in their Claude (or other LLM) account. That's why G4 matters.

### Non-goals

- Shipping, or production hardening beyond what's needed to measure.
- Any server that holds users' tokens, or that runs connector actions for users (see §8, License).
- Replacing Dash's MCP client, MCP providers or LLM connectors.
- New UI (screens, catalog browser, reconnect list). The spike uses what exists.
- Composio Enterprise, Nango, and similar options (see v1's candidate table). **Activepieces pieces** remain the fallback only if E1 fails hard.

## 3. Who it's for

- **Registry downloader:** installs a dashboard or team knowing nothing about Dash. Setup should be "connect the accounts it needs", one click each.
- **Team owner:** builds bots and teams, and wants a bot's gap ("no tool for this") filled by a provider they can connect on the spot.
- **Maker-developer:** writes widgets and bots, and wants a stable tool shape and current schemas without bundling API clients.

## 4. What Dash already has (reuse, don't rebuild)

| Need                                         | Already in Dash                                                                                                                                                                                                       | Spike consequence                                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| A named connection that bots and widgets use | Providers are named, live in `providers.json`, and are encrypted with safeStorage (`providerController.js`)                                                                                                           | Each connected OpenConnector account is a provider, e.g. "GitHub (work)"                                                             |
| Same tool shape as MCP                       | MCP providers: stdio, `streamable_http` remote, and `in_process` built-ins (`electron/mcp/builtinServers`, used by Web Fetch). Per-provider `allowedTools` plus per-bot tool selections. Widgets use `useMcpProvider` | OpenConnector's own `/mcp` endpoint (or an in-process link) plugs in as a provider. Bots and widgets need no new plumbing            |
| OAuth sign-in                                | Interactive OAuth 2.0 for remote MCP servers (`mcpOAuthProvider.js`, MCP providers phase 6)                                                                                                                           | Compare with OpenConnector's own OAuth. Pick one owner of tokens, not two                                                            |
| LLM connectors                               | Claude connector providers for bots (MCP providers phase 7, labelled "LLM connector")                                                                                                                                 | Unchanged. OpenConnector sits beside them (G4)                                                                                       |
| Profiles across machines                     | `.dashprofile` v3: providers go by name with no keys, an "Add keys for N providers" list after load, optional phrase-locked keys (scrypt + AES-256-GCM, `profileKeys.js`), and OAuth sign-ins never travel            | v1's E5 is already built. Only check that OpenConnector providers join that list correctly                                           |
| Finding providers                            | `find_providers` searches installed, built-in, vetted and the public MCP Registry (`providerDiscovery.js`, `registrySearch.js`). CAP-007 (curated list from dash-registry) is backlog                                 | v1's E3 is mostly designed. Note how an "OpenConnector" tier would slot in; no registry work                                         |
| Registry backend                             | dash-registry runs on AWS Amplify (Cognito auth, storage, API routes)                                                                                                                                                 | Possible later home for a catalog feed or an OAuth exchange. Not in this spike                                                       |
| Electron / Node                              | Electron 39.8.9 ships **Node 22.22.1**. OpenConnector (every version, v1.9.4 included) needs Node 22.23.4+ / 24.22.1+ for a Brotli CVE fix; the first Electron that meets it is 43.8.4                                | **Decided (John, 2026-12-20): run OpenConnector as a bundled sidecar**, a signed helper program inside Dash.app. No Electron upgrade |

## 5. Shape under test

```
Dash (Electron)
  Renderer: existing Providers screens (unchanged)
      │ IPC (no tokens cross it)
  Main process (dash-core)
      ├─ providerController / mcpController   ← new kind for OpenConnector accounts (UI name: §9)
      └─ bots + widgets use it like any MCP provider (allowedTools, approvals, grants)
              │ in-process link, or 127.0.0.1 + per-install runtime token
  OpenConnector sidecar (helper program in Dash.app, own Bun runtime, 127.0.0.1 + token)
      ├─ SQLite under userData/connectors/, encryption key sealed with safeStorage
      └─ catalog + OAuth + action executors
```

Decisions to test, not assume:

- **Process (decided): a sidecar.** Electron's own Node is too old (see §4), so the runtime runs as a separate helper program bundled in Dash.app and started by Dash on first use. It still isolates crashes. In-process becomes possible only after an Electron upgrade to 43.8.4+, which is out of scope.
- **Who holds the token.** OpenConnector's own store (Dash only keeps the provider's name and a pointer), or Dash's `providers.json` passed in on each call. One owner only.
- **One provider per account, or one provider for the whole runtime.** Per account fits the profile, approval and bot-grant model better.

## 6. Experiments

### E1: Run it inside the packaged app (go / no-go gate)

- Start the runtime headless, with no Docker and no separate install, from a **packaged, signed and notarized** macOS build.
- Check native dependencies (SQLite bindings), asar unpacking and code signing.
- **Pass:** a packaged build starts the runtime, the health check passes, and a no-auth action (e.g. Hacker News top stories) runs from the main process.
- **Measure:** cold start, idle memory, added `.app` size, time to the first action, and whether it starts on first use (as MCP servers do) or at launch.
- **If it fails hard,** stop. Write up whether Activepieces pieces are a viable fallback.

### E2: A connected account as a Dash provider

- Add one provider kind behind the flag. Connecting creates a named provider.
- Bots use it through the existing grant and approval path; widgets through `useMcpProvider`. Tool scoping goes through `allowedTools`, plus OpenConnector's own allow/block policy if useful.
- Compare two wirings and recommend one: (a) OpenConnector's `/mcp` endpoint as a remote MCP provider with a scoped token, (b) an in-process or IPC link in the style of the `in_process` built-ins.
- **Pass:** a bot discovers and calls one API-key action (GitHub with a PAT) and one OAuth action on a named provider. A widget reads one action's result. No token is visible to the bot, the renderer or the logs. The profile save/load list shows the provider as needing a key or sign-in on another Mac.
- **Also record:** whether actions carry input/output schemas Dash can use for widget inputs (G3), and how a catalog update reaches an installed Dash.

### E3: One-click sign-in for John's priority providers

Providers: **Slack, GitHub, and Atlassian (Jira) or Notion.** Google is left out on purpose: Gmail on Dash alone is a known limitation, and Google users go through LLM connectors (see §2). If time allows, note only whether Google Calendar (not a restricted scope) could be one-click, and record it in the table.

For each, record:

- whether loopback redirect + PKCE works **without a client secret** in the app;
- **whose OAuth app it is:** Dash's own (Dash registers it), OOMOL's, or the user's own;
- whether a client secret or server-side code exchange is needed;
- whether refresh tokens rotate;
- for Slack: how the OpenConnector provider and the Slack LLM connector sit side by side, and whether the bot form makes the choice clear (G4). Write this down; don't build UI.

**Pass:** a table in FINDINGS rates each provider **one-click local**, **needs exchange endpoint**, **needs user's own app**, or **blocked**, with evidence.

### Fit checks (paper only, in FINDINGS)

- **Profiles:** how an OpenConnector provider saves and loads (name and kind, no keys) and appears in "Add keys for N providers". Note: OAuth never travels, as today.
- **find_providers:** how an "OpenConnector" tier would rank against installed, built-in, vetted and community.
- **Registry catalog:** what a dash-registry catalog feed would hold (metadata only) and how it relates to CAP-007 and the MCP Registry `server.json` format.

## 7. Security requirements

1. The runtime is never reachable from outside the Mac: in-process, or `127.0.0.1` with a per-install token. The admin console is off.
2. Its store is always encrypted, with the key sealed by safeStorage.
3. The renderer never receives tokens, API keys or the runtime token.
4. Logs, job logs and run history redact secret inputs.
5. No server holds users' tokens. A future OAuth code-exchange endpoint, if E3 needs one, is stateless and is a separate decision for John.
6. Bot approvals work as for any provider: every write or delete action goes through the bot's approval policy, and approval cards show what will be sent.

## 8. License (what it means for Dash)

OpenConnector uses **Apache 2.0 with one extra condition** (from its `LICENSE.txt`):

- **Allowed:** commercial use and **embedding it in your own product, where users connect their own accounts as part of using that product.** That's Dash: its value is dashboards and bots, and connectors are one ingredient.
- **Not allowed without a paid licence from OOMOL:** offering OpenConnector to others **as a hosted service whose main value is connectors**, e.g. a connector gateway or an API where third parties connect accounts and run actions. For Dash that rules out a dash-registry or AWS service that runs connector actions for users. v1 already excluded that.
- **They can change it later.** OOMOL may make the terms stricter or looser for future versions. A version you already use keeps its terms, so a stricter change would only bite when Dash upgrades.
- **v1.9.4 and earlier** stay plain Apache 2.0 forever.

**Recommendation:** test the **latest** version, because Dash's use is the allowed kind and newer versions are likelier to have the embed API. Note in FINDINGS whether v1.9.4 would also work, as an escape hatch if the terms tighten. Two things to flag for John rather than decide: redistributing their catalog metadata on the dash-registry website (attribution / NOTICE file), and provider trademarks (logos and names). Not legal advice: if Dash is ever sold commercially, have someone qualified read it.

## 9. Decisions (John, 2026-12-20)

1. **Naming: "Connector".** Across the industry, _providers_ has come to mean LLM/model providers, and _connectors_ means MCP servers and other connections to services. Dash's "providers" today are what everyone else calls connectors, so this spike and its FINDINGS use **connector** for a connected account.
   - **Follow-up, not part of this spike:** an app-wide rename. Settings › Providers becomes **Connectors**, and "providers" is kept for LLMs (in step with the AI Providers plan in `multi-llm-providers`). That's a UI change across many screens, so it needs its own ticket and approved mockups. Code names (`providerController`, `providers.json`) can stay as they are.
   - **Still open:** once Connectors is the umbrella, what to call the OpenConnector kind beside "MCP server", "API key" and "LLM connector" (e.g. "One-click app"). This is decided with the rename mockups, not in the spike.
2. **OAuth apps: Dash's own, the user's own as fallback.** Dash registers its own OAuth app for a provider when sign-in works without a client secret held on a server. Otherwise the user enters their own app. E3 records which case each provider falls into. Google is settled: LLM connectors, or the user's own project.
3. **ChatGPT connectors: later, separate work.** The spike only keeps the rule that the user chooses between an LLM connector and an OpenConnector connector, so ChatGPT fits in later.
4. **Catalog updates come through dash-registry.** The registry serves a signed copy of the OpenConnector catalog (the same idea as CAP-007), so John controls what users see. A bundled copy is used offline or when the signature doesn't check out. Dash never pulls the catalog straight from OOMOL. For the spike this stays a paper design (fit check); E2 records how an updated catalog would reach the runtime.

## 10. Risks

- **Embedding fails, or costs too much** (memory, size, signing): this is E1's job.
- **Google:** accepted limitation, not a risk to the spike. Gmail on Dash alone needs the user's own Google project; the one-click route is an LLM connector.
- **Two token stores** (Dash's and OpenConnector's) could confuse profiles and approvals if both own tokens.
- **Catalog quality:** a large catalog of shallow or untested actions is worse than 13 good providers. Sample-test the actions for the priority providers.
- **Dependency risk:** a young project from one vendor with a changeable license. The mitigation is v1.9.4 plus the Activepieces fallback.

## 11. Kill criteria

Stop early and write up if:

- it can't run in a packaged, signed app without Docker or a separate install;
- it exceeds the thresholds agreed in the PLAN (starting point: > 300 MB idle memory, > 5 s cold start, added app size decided by John from E1's numbers: all providers vs. selected providers);
- most priority providers need server-side token custody to work at all.

## 11a. Connections screen (John, 2026-12-21: "add connectors and let's test")

This replaces "No new screens" above. **As a** Dash user, **I want** to connect an app by picking it and pasting its key, **so that** my bots can work in it.

- [x] Settings › Connections shows what is connected, then every app, with search and categories.
- [x] An app opens its connect window: only the fields that app needs, or none.
- [x] A key the app refuses isn't saved, and the window says so in plain words.
- [x] After connecting, the user picks which bots get it. A bot that already has that app can't be picked (DASH-353).
- [x] A bot asks before it changes anything in a connected app.
- [x] Deleting a connection deletes its key.
- [x] MCP server, API key, Live data and Your Claude account can still be added from the same page.
- [x] With the flag off there are no apps; the page lists connections and those four.
- [ ] A profile loaded on another Mac brings a connected app back as the right kind (FINDINGS, gap 2).
- [ ] One-click sign-in (E3).

## 11b. Find any connection (John, 2026-12-22; mockup approved the same day)

**As a** Dash user, **I want** to search for any app, click it and sign in in my browser, **so that** I never have to know what an MCP server is or where to find a key.

- [x] Dash's list of known MCP servers (`mcpServerCatalog.json`) grows to the popular ones. Each entry holds only connection details: its URL or command, and the fields to fill in. OpenConnector's API apps are in the same list (John, 2026-12-22): an app shows once and says "MCP", "API" or "MCP or API". The 40 built in now ship with Dash.
- [x] An app that has both opens on the choice, with MCP picked; a connection shows which one it uses.
- [x] One search box finds that list and the public MCP Registry. An app shows once, with its easiest way to connect: browser sign-in, then a key.
- [x] An app's window asks only for the fields its entry lists (a key, a URL, a folder), or nothing.
- [x] "Add your own" opens the existing custom MCP server form directly, with everything it has today: stdio (command, arguments, environment variables), HTTP (URL, headers, OAuth), JSON, test and tool selection. It is also offered when a search finds nothing. The separate "Add MCP server" list goes: its servers are on the Connections page.
- [x] Each app says how it connects before it is clicked: "Sign in", "Needs a key", "Your URL and key", "Connection string", "On your Mac" or "No key".
- [x] "Sign in" opens the browser: straight from the list when an app has one way in, or from the window when it has two. Dash registers itself with the service; no key or client id is asked for. The window says it is waiting, can open the page again, and can be cancelled.
- [x] Results from the public MCP Registry are listed apart, under "Made by other people", each with its maker's name.
- [x] A server that runs on the user's Mac says so and names its maker before it is added. A folder it needs is picked, not typed.
- [x] MCP server, API key, Live data and Your Claude account can still be added by hand from the same page.
- [x] Everything else in §11a stays: a refused key isn't saved, bots are picked after connecting, a bot asks before it changes anything, deleting removes the key or sign-in.
- [x] A warning about a server made by someone else links to its GitHub page or website, so the user can look before connecting (John, 2026-12-22).
- [x] A team lead can be given a connection and use it: reading without asking, changing only after asking.
- [x] Tool lists run A to Z, down each column, so tools of a kind sit together (John, 2026-12-22).
- [x] Each app is in the list once. Where a company has its own sign-in server (Notion, Linear, Stripe, Cloudflare, Sentry, Atlassian, Supabase, Neon, Tavily, Exa), it takes the place of the older program Dash listed; Web Fetch takes the place of Fetch. Connections made with the older ones keep working. Public servers Dash already lists aren't shown again (John, 2026-12-22).
- [x] Atlassian connects to its newer server, `https://mcp.atlassian.com/v2/mcp` (2026-12-29): the first one stops on 2027-03-01, and only the newer one can move a Jira ticket by the name of its column. A connection made before keeps its address.
- [x] The list runs A to Z. MCP, API, Sign in and No key are switches that narrow it; more than one can be on (John, 2026-12-22).
- [x] A bot's Tools and permissions lists the same apps, and Connect opens the same window; the bot then has that app ticked, to save (John, 2026-12-22). They show with nothing connected yet too.
- [x] Used by counts team leads. The default switch says what it does: "Make this your default <app> connection" (John, 2026-12-22).

## 12. Deliverables

1. Flagged code on the spike branch in dash-core and dash-electron. Never merged without John's review; never released.
2. `docs/spikes/connector-gateway/PLAN.md` (approved) and `FINDINGS.md`, containing: versions tested, E1 measurements, the E2 wiring recommendation, the E3 OAuth table, the fit-check notes, and a **go / no-go** with what a production version would need (including the UI work that would then need mockups).
3. A short demo script John can run for E1–E3.

## Revision history

| Date       | Change                                                                                                                                                                                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (earlier)  | v1 draft, from another chat                                                                                                                                                                                                                                                                                     |
| 2026-12-20 | v2: cut to three experiments plus paper fit checks; reuse providers, profiles and find_providers; no new UI; added goals G1–G4 from John (one-click, more services, schema changes, keep LLM connectors); license explained from the actual LICENSE.txt; added OAuth-app ownership and Google verification risk |
| 2026-12-20 | Google/Gmail on Dash alone is an accepted limitation (John); Google users go through LLM connectors; G4 now includes the user choosing between an LLM connector and an OpenConnector provider; Google dropped from E3                                                                                           |
| 2026-12-20 | §9 open questions answered: "Connector" as the term (app-wide Providers → Connectors rename is a separate follow-up with mockups); Dash's OAuth apps with the user's own as fallback; ChatGPT connectors later; catalog via signed dash-registry copy                                                           |
| 2026-12-20 | Ticket DASH-351. E1 route: bundled sidecar (Electron 39's Node 22.22.1 is below OpenConnector's minimum). Size limit set after E1 measures all vs. selected providers                                                                                                                                           |
| 2026-12-22 | §11a: Settings › Connections, built at John's request; 39 services; tool names carry their app                                                                                                                                                                                                                  |
| 2026-12-22 | §11b: any app, from Dash's list or the public MCP Registry, with browser sign-in; team leads use connections; tool lists A to Z; one list, each app once, also in a bot's tools                                                                                                                                 |
