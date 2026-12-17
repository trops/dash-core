# PRD: App Navigation — Manage pages in the left nav

**Status:** Implemented (NAV-001–012, NAV-016–017; NAV-015 removed 2026-12-15, DASH-342). Open: NAV-008 AC4 / NAV-011 slice B (Add to dashboard), NAV-013, NAV-014. In progress: NAV-016 AC17 (DASH-333).
**Last Updated:** 2026-12-15
**Owner:** John
**Related PRDs:** [bot-teams.md](./bot-teams.md) (Bots view, TEAM-011), [command-palette-navigation.md](./command-palette-navigation.md), [widget-installation-model.md](./widget-installation-model.md), [scoped-widget-ids.md](./scoped-widget-ids.md)

**Design:** clickable mockup — https://claude.ai/artifact/AuwfuE2BWJcqzPBRBKQToF (approved 2026-10-03; Aurora look from dash-electron `docs/design/dark-shell.html`)

---

> **2026-12-08 — DASH-292 (Main mockup, epic DASH-286):** the left nav is now the mockup's: a plain list of every dashboard, grouped by folder, with what needs you on each (the lead's Inbox by dashboard), a search box (type to filter, Enter opens, ↓/↑ move, Esc clears; nothing matching → the ⌘K palette), **+ New dashboard** and **Settings** at the bottom. The **Manage** pages (Dashboards, Bots, Providers, Skills, Widgets, Jobs, Issues, Themes) open in the **Settings** window (a dash-react SettingsModal, "Manage" group above the "App" group), with their counts. The bottom **tab bar** and the open-tabs model are gone: one dashboard shows at a time; the session restores it. Folders stay as the nav's groups (managed in Settings › Dashboards); Recents is dropped — every dashboard is one click away. Where this PRD says pages open as tabs, DASH-292 wins.

> **2026-10-28 — new direction:** teams are talked to only through their lead, in a conversation workspace; the Dash team gets a Dash Lead; Create folds into it; the right-edge rail becomes one notifications panel; the Bots page becomes management only. See [lead-workspace.md](./lead-workspace.md). Where this PRD says otherwise, lead-workspace.md wins.

## Executive Summary

Dash's left sidebar lists only dashboards; every other first-class area — Bots, Providers, Widgets, Themes, and dashboard management — is hidden inside the Settings modal. This PRD adds a **Manage** group to the sidebar (Dashboards, Bots, Providers, Widgets, Themes). Each opens **full-screen in the main area as a tab** beside open dashboards, with a consistent **list + detail** layout, search and filters. Settings keeps only true settings.

---

## Context & Background

### Problem Statement

Bots, providers and widgets are now core workflows — bots use providers, run on schedules and events and wait for approvals; widgets are installed, updated and published — yet they live behind the user menu → Settings, in a modal. Users can't keep them open next to a dashboard, links from the Bots view ("Open Settings › Providers") open a modal on top of a full-screen view, and nothing in the sidebar shows that anything needs attention.

**Who experiences this problem?**

- Primary: people building and running dashboards with bots (need Bots, Providers often).
- Secondary: widget authors (install, update, publish packages).

**What happens if we don't solve it?** The big areas stay undiscoverable, modal-in-modal flows multiply as features grow, and attention states (a bot waiting for approval, a provider needing sign-in) are invisible until the user goes looking.

### Current State

_(The state before this PRD, kept as written.)_

- `Navigation/DashSidebar.js`: Search, "+ New Dashboard", Recents, dashboards by folder; Settings only via the user menu. Collapsed, only Search and New show.
- `Navigation/DashTabBar.js` + `Dashboard/DashboardStage.js`: tabs are always dashboards (`{ id: workspace.id, name, workspace }`); restore drops ids that aren't dashboards; much of the stage assumes a dashboard is selected; the tab bar only renders when one is.
- `Settings/AppSettingsModal.js`: 12 hard-coded sections. Most use `Settings/SectionLayout.js` (list + detail) and don't depend on the modal (no close callback), so they can render full-screen.
- ~10 callers use `openAppSettings(section, …)` (Bots view next steps, command palette, Bot Activity panel, `dash:open-settings-create-provider`).

**Limitations:** no non-dashboard full-screen view; the Settings modal is the only home for app areas; no attention indicators in the nav.

---

## Goals & Success Metrics

### Primary Goals

1. **Big areas are one click away** — Dashboards, Bots, Providers, Widgets, Themes are in the sidebar, expanded and collapsed.
2. **Work side by side** — pages open as tabs next to dashboards and survive restart.
3. **One consistent layout** — every Manage page is list + detail with search and filters that scale to many items.
4. **Settings is settings** — General, Account, Notifications, MCP Server, AI Assistant, Privacy & Security only.

### Success Metrics

| Metric                                                                           | Target                                 | How Measured                       |
| -------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------- |
| Clicks from a dashboard to Providers                                             | 1 (was 3: menu → Settings → Providers) | Manual walkthrough                 |
| "Open Settings › X" links that open a modal over a full-screen view              | 0                                      | Audit of `openAppSettings` callers |
| Manage pages using list + detail with full-height, independently scrolling panes | 5 / 5                                  | Screenshots                        |

### Non-Goals

- Redesigning the Settings modal itself (it keeps its current look; slimmer).
- Changing dashboard editing, the per-dashboard Bots view, or Dashboard Config.
- Publishing bots to the registry (naming only is prepared here; publish is its own PRD).

---

## User Stories

### Must-Have (P0)

**NAV-001: Manage group in the sidebar**
As a user, I want Dashboards, Bots, Providers, Widgets and Themes in the left nav so I can reach them in one click.

**Acceptance Criteria:**

- [x] AC1: The sidebar shows a **Manage** group (Dashboards, Bots, Providers, Widgets, Themes) below the Dashboards group (New dashboard + Recents + folders, unchanged). _(It sits after Recents and before the folder groups, so it stays near the top.)_
- [x] AC2: Collapsed, every Manage item stays visible as an icon with its label as a tooltip.
- [x] AC3: Bots shows an amber dot + count when bots need approval; Providers when providers need setup or sign-in. _(Providers: needs setup; "sign in again" can't be known without connecting — see NAV-007.)_
- [x] AC4: The item for the active page tab is highlighted, like the active dashboard.
- [x] AC5: Built from dash-react `Sidebar` primitives and theme tokens (no bare colours).

**NAV-002: Pages open as tabs**
As a user, I want a Manage page to open as a tab beside my dashboards so I can switch between them.

**Acceptance Criteria:**

- [x] AC1: Tabs carry a kind: `{ kind: "dashboard" | "page", id, name, workspace? }`; page ids are `page:<key>` (`page:bots`, …).
- [x] AC2: One tab per page: clicking a Manage item opens its tab, or switches to it if open.
- [x] AC3: Page tabs close like dashboard tabs and are saved/restored with the session (unknown page keys are dropped).
- [x] AC4: The tab bar shows whenever any tab is open (not only when a dashboard is); page tabs show the page's icon.
- [x] AC5: Dashboard-only behaviour (header, page tabs, dashboard theme, Bots view mode, team lead, recents, missing-widget/config banners) runs only for dashboard tabs.
- [x] AC6: Switching tabs with unsaved dashboard edits asks first (closes today's gap where switching wasn't guarded).

**NAV-003: Full-screen page host**
As a user, I want Manage pages to use the whole main area in a consistent layout.

**Acceptance Criteria:**

- [x] AC1: A page host renders the page in the **app theme** (outside `DashboardThemeProvider`).
- [x] AC2: Page header: small "Manage" label, title, one-line description, and the page's primary action (New provider, New bot, Install widget, New theme, New dashboard / New folder). _Consolidation Phase 2a (2026-10-19): **New Dashboard**, **New Widget** and **New Bot** open Create on that type (dash-electron create-entry CRE-008); "Install widget" is now **New Widget**, and installing from the registry, a zip or a folder is one of Create's no-AI starts (it lands back on this page). New Provider, New Theme and New Folder still create in place._
- [x] AC3: List + detail pages: the filter bar stays fixed; the list and the detail panel fill the remaining height and scroll independently; the detail panel doesn't change size with its content.

**NAV-004: Settings keeps only settings; links follow the move**
**Acceptance Criteria:**

- [x] AC1: The Settings modal lists General, Account, Notifications, MCP Server, AI Assistant, Privacy & Security. _(The AI Assistant section is labelled **AI** in the list.)_
- [x] AC2: `openAppSettings("bots" | "providers" | "widgets" | "themes" | "dashboards" | "folders")` opens the matching page tab instead (provider deep links — name/type/class, create — still work).
- [x] AC3: The command palette gains "Go to Dashboards / Bots / Providers / Widgets / Themes".

**NAV-005: Dashboards page**
**Acceptance Criteria:**

- [x] AC1: List of dashboards grouped by folder (colour, page and widget counts, attention dot); search across dashboard and widget names; **Folder** filter (see NAV-010).
- [x] AC2: Detail: folder and theme, attention line, a layout preview of the first page, pages, widgets (with their package), bots (team, with status), providers used.
- [x] AC3: Actions: Open (as a tab), Bots view, Dashboard Config; page actions New dashboard, New folder; folder management (rename, delete, move) replaces Settings › Folders. _(Folders are the page's Dashboards / Folders switch. **New Dashboard** opens Create on Dashboard — consolidation Phase 2a.)_

**NAV-006: Bots page**
**Acceptance Criteria:**

- [x] AC1: List grouped by team (dashboard), each bot with an avatar (generic for now), name, trigger summary and status dot; search; **Team** filter (NAV-010); status chips (Needs approval, Running, Paused).
- [x] AC2: Detail: avatar, name, widget-style name (`local/<slug>` now; `@org/<slug>` once publishing exists), team, schedule/events, providers + tools, last run, pending approval inline.
- [x] AC3: Actions: Open in the team's Bots view, Run now (not for leads), Edit; New bot.

**NAV-007: Providers page**
**Acceptance Criteria:**

- [x] AC1: Today's Providers section full-screen (list + detail), with status (Connected / Needs a token / Sign in again). _(Needs setup / Connected / Starts when used / Saved; "Sign in again" deferred — not detectable without connecting.)_
- [x] AC2: Deep links from the Bots view and elsewhere open the provider selected (and the create flow when asked).

**NAV-008: Widgets page**
**Acceptance Criteria:**

- [x] AC1: The list mirrors the hierarchy **org → package → widgets**: org headings; package rows (widget count, version, Yours marker, amber dot for update available / unpublished changes) that expand to their widget rows.
- [x] AC2: Search matches package and widget names; **Org** filter (NAV-010); chips In use / Not used / Mine.
- [x] AC3: Package detail: full name, version and source, description, its widgets (each selectable), used on (dashboards, Open), needs providers, permissions; actions Update to vX (others' packages) and Uninstall.
- [ ] AC4: Widget detail: link back to its package, used on, needs providers, permissions; Add to dashboard. _(Done except Add to dashboard — still open, NAV-011 slice B. The back link is superseded by AC5's drill-in list (2026-10-22).)_
- [x] AC5 (consolidation Phase 4b, 2026-10-21): **The list drills in** (replaces AC1's expanding rows and AC4's back link). The list shows packages only (dash-react `ListRow`, badges in the title), grouped by org; before one is opened the detail is a summary (packages · widgets, in use, updates) — the first package no longer opens by itself. Opening a package turns the list into its widgets under a `PanelHeader` that is the package, with ← back to all packages; **About this package** (first row) shows the package page, a widget row its page. The package page no longer lists its widgets (the list does). The open package is looked up among all packages, so a filter never swaps it: In use / Not used filter its widgets, and with none left the list says "No widgets in <package> match <chip>." A search lists matches flat — **Packages** whose name matches, then **Widgets** wherever they live, each "in <package>"; opening one and clearing the search lands inside its package. **Uninstall on the widget page**: its ⋯ has **Uninstall <package>…**; the confirm (`uninstallCopy`) names the widgets that go with it and where each is used, says those cells will show "Widget Not Found" until reinstalled from the registry — or, for an AI-built or local package, that it can't be undone (it isn't in the registry). Built-ins have no Uninstall.

**NAV-009: Themes page**
**Acceptance Criteria:**

- [x] AC1: List with a colour strip per theme, mode, and App theme / used-by count; search; Dark / Light chips. _(Chips are In use / Not used; Dark / Light is the app-wide switch plus a preview toggle — every theme has both variants.)_
- [x] AC2: Detail: a dashboard preview drawn in the theme, the palette (roles + hex), used by (dashboards, Open).
- [x] AC3: Actions: Use as app theme (or "Active"), Edit theme (opens the theme editor), Duplicate; New theme.

### Should-Have (P1)

**NAV-010: Filter menu primitive (dash-react)** — open-ended filters (Org, Team, Folder) are one dropdown button with a searchable, multi-select menu with counts; the button reads "Org: @acme" / "Org: 3 selected" with a clear button. Small fixed sets stay as chips. Added to dash-react first, then used by dash-core.

**NAV-011: Live widget preview** _(slice A implemented 2026-10-04; Add to dashboard is slice B)_ — the widget detail renders the selected widget live in an isolated frame (the AI Widget Builder's `evaluateBundle` path with error isolation), using the user's providers; a widget whose provider isn't set up shows "Needs a <type> provider to show live data". _Consolidation Phase 4b (2026-10-21): the preview runs by itself when the page opens (and again after a provider is picked) — no Run preview click — unless it would start a server (an MCP provider): that one says "This preview starts your <type> server and calls the real service." and waits for **Start preview**. Stop stays stopped until Reload; a failed load has Try again; loading says "Starting preview…"._

**NAV-012: Authoring actions** _(implemented 2026-10-04 — see notes; no org membership: users publish only under their own username; **Edit in Widget Builder superseded 2026-10-20 by consolidation Phase 3**: **Change with AI** opens Create › Change <widget> through the Dash team, and **Edit the code yourself** opens the Widget Builder by hand — see dash-electron create-entry CRE-014)_ — for packages the user authored: AI-built drafts get **Publish…** and **Edit in Widget Builder**; published packages get **Publish vX.Y.Z** when changed since the last publish (else **Publish new version…**) and **Edit in Widget Builder**; the widget detail gets **Edit in Widget Builder**. _(The org-membership requirement was dropped: users publish only under their own username — see the NAV-012 notes.)_

**NAV-015: Choose where a provider is used** _(removed 2026-12-15, DASH-342 — John, 2026-12-11: "Yes, drop it". Dashboard settings' Providers page (Connections, DASH-335) picks each dashboard's account, and Settings › Providers & tools' Used by says where one is used (AC21). The story and AC1–AC9 are in Appendix: history; `ProviderUseDialog.js` and `providerUsePlan.js` were deleted with their tests.)_

**NAV-016: One bot page** _(implemented 2026-10-19 — slice 1 Manage › Bots; slice 2 the large modal from the Bots panel; slice 3 the dashboard Bots view)_

**User Story:** As a user, I want everything about a bot — its conversation, runs, log, spending and settings — in one place, the same wherever I open it, so half of it isn't in the main page and half in the side panel.

**Acceptance Criteria:**

- [x] AC1: `BotPage` (`Components/Bots/BotPage.js`) takes a bot id and shows a header (avatar, name, Lead badge, status · dashboard; **Open in <team>'s Bots view** for a team bot, **Stop** while running, **Run now** and **Turn on / Pause** — not for leads — with the Run now result from Phase 1d) and the tabs **Conversation** (default) · **Activity** (runs) · **Log** (this bot's audit log, no Bot filter) · **Spending** (monthly budget + cost of each recent run) · **Settings** (the bot form; Delete asks first).
- [x] AC2: Approvals waiting on the bot show above every tab except Conversation, which shows them inline.
- [x] AC3: Leaving Settings, or closing, with unsaved changes asks "Discard unsaved changes?".
- [x] AC4: Manage › Bots shows the selected bot's page on the right, replacing the summary card and its separate Edit mode. The page-level Spending and Log stay as the all-bots views. The Dash team keeps its own panel.
- [x] AC5: Clicking a bot in the Bots panel opens its page in a large modal; the panel is the list (status, approvals); "bot settings" links open the modal on Settings — replacing the dead cog (`openAppSettings("bots")` had no Settings section left). _Implemented: `BotPageModal`, opened by the `dash:open-bot` event `{ botId, tab }` that DashboardStage answers; a clicked notification and Needs you › Review open it too. Clicking outside doesn't close it while Settings has unsaved edits._
- [x] AC6: A dashboard's Bots view shows the same page for the selected bot beside its team diagram. _Implemented: `BotsView` renders `BotPage` for saved bots, with the team's ⋯ actions (Show on dashboard, Publish bot…, Remove from team, Delete; Turn off lead) through its `actions`/`below` slots. A new bot keeps the bot form. The bot page now says where an installed bot came from, and an error's "Open Settings › Providers" opens the app's settings everywhere (it had opened the bot's own Settings tab)._ (A lead's drafts: superseded by the lead's hand-off to the Dash team, 2026-10-22 — consolidation Phase 2c-2 removed drafts; see Appendix: history.)

- [x] AC7 (consolidation Phase 4a, 2026-10-21): **The Dash team's page.** The Bots panel's pinned **Dash team** row opens it in the same large modal (`BotPageModal` with `{ dashTeam: true, tab }`, from the `dash:open-dash-team` event; `Bots/DashTeamPage.js`). Header: the team, "Planner · Scout · Builder · Checker". **Conversation** (default): your questions, one thread each — the questions kept in Create's Recent (`questionThreads`), newest first, a lead's marked "asked <lead>" — and **New conversation**. A thread is AskStep: the Planner answers, follow-ups stay in the thread, and an answer that plans something has **Open as a plan** (closes the modal, opens Create on it). Plans and builds the team runs in Create aren't threads (a thread is a question, not the Planner's run history). A paused Planner shows "The Dash team is paused" with **Turn on** instead of the box. **Settings**: the four roles (Planner, Scout, Builder, Checker), each On / Paused with its job · model · when it last ran; one opens its DashTeamPanel (pause, model, last run) and **Edit** its form. Unsaved role edits are never dropped silently: another tab, back or close asks "Discard unsaved changes?", and the modal ignores outside clicks while there are some. Create's Recent keeps the newest 20 of each kind (plans, questions), so asking a lot never pushes plans out. The sidebar's Create panel no longer has an Ask box (create-entry CRE-007).

- [x] AC8 (DASH-287, 2026-12-07): **The bot page on the Bot settings mockup layout.** `BotPage` is now a dash-react `SettingsModal` surface (dash-react's `Screens/Bot settings`): the title bar has the bot, its status line (status · dashboard · how you talk to it · where it came from) and Run now / Stop / Pause as icon buttons; a menu with a search ("Find a setting, e.g. shell") in two groups so it never scrolls — **Watch** (read-only): Activity, Log, Spending, Used in; **The bot:** SOUL.md, Skills, Tools and permissions, Commands, Model, When it runs (team, schedule, events, results, where its work goes, and a lead's team tasks — all staged and saved by the footer), Setup and teardown, Its own settings — and **Delete bot…** at its foot; one page at a time, each with its heading and "What this is / When you'd change it"; a footer "N unsaved changes · Discard · Save". The bot form (`BotDetail` with `page`) stays mounted across pages, so edits wait for Save together; closing (✕, Escape, outside click) or another bot with unsaved changes asks "Discard unsaved changes?". **Used in** is new and read-only: its dashboard (Open), what it runs after, what else it triggers and where it sends its work, with a link to When it runs to change them. Every host opens the window: `BotPageModal` (`dash:open-bot`), Manage › Bots (a bot row opens it over its team's overview) and the Bots view (a bot opens it; the list shows the bot's summary beside it; the panel beside the diagram is a new bot's form). The old tab names still open the right page (`settings` → SOUL.md; a focus field → its page). Supersedes AC1's tabs, AC3's "leaving Settings" and AC4/AC6's inline page.
  - **DASH-338 (2026-12-15, screen map: Bot Window, Bot Used In, Bot Unsaved Change; marks 24, 25, W2):** the menu is the board's two groups — **Watch:** Activity, Spending, Used in, Log; **The bot:** SOUL.md, Skills, Tools and permissions, Commands, Model, Results it reports (John 2026-12-17), Setup and teardown, Its own settings — and Delete bot… at its foot. **When it runs leaves the window for a bot that's a step in a workflow:** its start is the Workflow's What starts a job and its result When it ends (approved removal, DASH-338). **C3, John 2026-12-17:** "those bots would trigger if they are part of a check, so the check would be the trigger for those bots - if they are not part of a check and not part of a workflow they cannot be triggered to run otherwise." So no bot window has When it runs: a bot runs as a workflow step, as a check's verdict, or when you or the lead ask (bot-teams TEAM-018 AC4, and its engine plan). An old Results / Team request opens Activity. The team's MCP task settings (Takes tasks via MCP, Ask for a passphrase first, Wait for approvals up to) moved to **Dashboard settings › Team** (John, 2026-12-17: "Team page"; AC18), and the lead's Activity **Change in Settings** opens Team. **Results it reports** is its own page under **The bot** in every bot's window but a Dash team role's (John, 2026-12-17: "Bot window, own section"): the lists it reports (`bot.publishes`, which Wiring and a widget's Shows read) and **Add a result** (a name and what it holds). So no bot, a lead included, has When it runs.
  - **Used in (24)** lists every team the bot is on, one row each: "<team> · <its place>" (step N of <workflow>, its lead, or not in the workflow), what that team adds under it ("Works in dash-core, dash-electron · ~/Code/dash" from the team's repo links and work folder; "Run by the lead · <folder>" off the workflow; "Talks to you for this team" for its lead) and **Open** (that team's workflow). A bot on a team is a member, never a copy. **W2:** two of its teams in one work folder show a warning under the list ("Code Factory and Probe both use ~/Code/dash. If both teams run a job at the same time, they can overwrite each other's changes."), never a block.
  - **25:** a bot on two or more teams says so in its title's status ("On 2 teams: Code Factory, Probe · you talk to it through each team's lead"), and with unsaved changes the footer's note reads "Saving changes Coder on 2 teams: Code Factory, Probe".
  - **The title's status and page heads** (board): "<its place> · <how you talk to it>" — "Step 5 of Fix DASH bugs · you talk to it through Code Factory lead", a lead's "Lead of <team>"; no "Idle" (a run state that needs a look — Running, Paused, Needs approval, Failed, Over budget — is kept first; the board draws an idle bot). Each page's head is its title and **What this is**, in the board's words; the **When you'd change it** box is gone (the board draws none). The SOUL.md page is Name, then SOUL.md, then the board's small **Built-in rules every bot follows** button (opens the rules in an outline card, "Kept up to date by Dash. You can't edit them."); the "Looks general…" note under SOUL.md and its repo / folder / ticket warning are removed (John, 2026-12-16). A step's place is its row number on the Workflow, checks and stops counted ("step 5 of Fix DASH bugs").
  - **The title bar** (board): ⧉ Duplicate then the ⋯ (dash-react ActionMenu, "More actions") at the right. The ⋯ holds the host's actions; on the Workflow screen, in the board's order: Move up, Remove step, Remove from team, Show on dashboard, Publish bot… (Move down, and a lead's Turn off lead, kept). Open conversation is kept before them. Run now / Stop / Pause are removed from the bot window's title (John, 2026-12-16): running and pausing are on the Workflow and the lead. **Open** is on every Used in row: the host's handler, else the app opens that dashboard's team (`dash:open-bots-view`); another team's row from the Workflow opens that team. A Dash team role's Used in is one row, "Dash team · <its role>" ("plans", "looks around"…), "Built into Dash", with Open greyed ("Part of Dash itself; it has no dashboard to open"). **What a team adds** also lists each shared value the bot reads ({name} in its instructions, folders, checks, steps, schedule and event prompts) as "<label>: <value>" ("Index: products-prod", a tracker as "Jira project: DASH"). A bot in no workflow reads "Run by the lead" (John 2026-12-17: no "Runs on its own…"). The Tools page's connector tag reads "· LLM connector" (DASH-342's name).
  - Acceptance: [x] the menu and When it runs as above; [x] Used in rows, adds and Open; [x] W2 and 25's words, driven by the bot's teams (`UsedInPage.js` `botTeamIds`). [ ] 25 and W2 are seen only once a bot can be on several teams (DASH-347): today a bot is on one team (`bot.workspaceId`), so the title, footer note and warning never show yet.
- [x] AC9 (DASH-289, 2026-12-07): **Dashboard settings on the mockup layout; Listeners by event.** `DashboardConfigModal` (the old "Dashboard Config", now "<dashboard> settings") is a dash-react `SettingsModal` like Bot settings: a menu with a search ("Find a setting, e.g. events") — Providers, Listeners, Notifications, Widgets, Permissions, Bots, Dependencies, with a dot on a page that needs a look (a missing provider, stale wiring, an unknown package) — one page at a time with its heading and "What this is / When you'd change it", and a footer "N unsaved changes · Discard · Save" (Save applies and closes, as before; "Skip for now" shows while a required provider is missing). Provider, listener and widget-setting changes stay staged across pages; closing with some (✕, Escape) asks "Discard unsaved changes?". **Listeners is event-centric** (dash-react `Screens/Dashboard settings › Listeners`): every event a widget or this dashboard's bots send, with its sender (wired first, then declared, then each widget's own read/render events, the first ten then "Show N more" and a search); the picked event's listeners (every other widget × handler) ticked when wired, staging the same `{ adds, removes }`. One Save sends every staged kind at once (`onSaveAll`); the host applies provider choices, listener changes and widget settings to one workspace in turn (`utils/applyDashboardSettings.js`), reconciles once, then stages (editing) or saves once — calling the three per-kind handlers in a row used to keep only the last. "Every widget" counts and saves only rows it really changes. A wired event whose sender was removed (or no longer sends it) says so in a quiet banner with "Unwire all"; a removed event lists only what's wired to it (no new listeners); a listener whose widget dropped the handler stays listed with a dot, and its event row gets a dot too. Acting on an event pins it; the picked event, search and "Show more" survive page switches. Permissions is one outline list (`WidgetGrantRow variant="page"`: 14px, a "No manifest" outline badge; Settings › Privacy keeps the default look). Bots and workflows as listeners ("trigger" rows in the story) are a planned follow-up. While the dashboard is edited, Listeners is the same editor (the read-only ListenersMap is gone) and Save joins the dashboard's unsaved edits; Notifications and Widgets still hand one widget to the edit panel. The other pages keep their behaviour on the page pattern (outline boxes, no scroll inside the page). The Dashboards page action and the edit panel button read "Dashboard settings". Pure parts: `Dashboard/SettingsPages/pages.js`, `eventWiring.js`. _(2026-12-15, DASH-333: the menu is AC17's; Providers reads **Connections** and Listeners **Wiring**, and Wiring's two columns are two outline cards, "When this happens" and "Tell these".)_
- [x] AC10 (DASH-290, 2026-12-07): **The dashboard on the Main mockup layout: header, team strip, widget frames.** Viewing a dashboard, its header (`DashboardHeader`) is the title, a settings cog (Dashboard settings, AC9) and **Edit layout** (today's edit mode; + Row / + Column / Cancel / Save unchanged), with Pop out beside it. The Dashboard / Bots / Jobs switch is gone: a dashboard with a team has the **team strip** under the header (`Bots/TeamStrip.js`, dash-react `Screens/Main`): its bots' faces (`ChatAvatar` in each bot's colour, four then "+N"; a face opens that bot's settings window), "<dashboard> team · N bots", the next run from its schedule, a badge for jobs running / paused, what needs you and the team's attention badge (each opens what it's about), then **Run now** (the chain's first bot in work order, `useBotRun`), Pause / Resume (every bot of the team), **Stop** (asks, then stops its running jobs and bots), **Test** (the team's self-test, `bots.testTeam`, opening its job; "Open setup ›" when it can't start), **Setup** (the team's setup status, same as its badge; opens the team's setup) and **+ Add bot** (the Add bot window joined to this team). Its ⋯ opens the team diagram (the old Bots view) and its Jobs view; while one shows, the header is a breadcrumb ("← Code Factory › Team") whose name goes back. A dashboard with no team has no strip; its jobs, if any, show as a badge by the title. Every grid cell's widget sits in one WidgetChrome-style card in both modes (`GridCellFrame`: `dr-card`, 12px corners, no line under the title; viewing, the widget's name and a ⋯ with Pop out; the problems chip beside it; selected / related / problem as a 2px edge) — the element tree is still the same in both modes, so widgets stay mounted, and drag, column/row sizing, select-to-edit, popout and Retry are unchanged. The widget guard's Paused / Stopped views drop their own title and border inside the frame (`widgetFrameContext`). The team lead's panel (DASH-291) and the app nav (DASH-292) are separate. Review (2026-12-07): viewing, the widget frame is **bare** (John's call: no card, padding or title from the frame — widgets bring their own Panel, and the dashboard may become one continuous space); the ⋯ (Pop out) is an overlay at the cell's top right on hover or keyboard focus, with the problems chip and the problem edge; editing keeps the card. The guard's Paused / Stopped views keep their own title and border when viewed bare. The strip reads paused / running from the stage's `useTeamBots` (the main process now broadcasts a bot list change on pause / resume, so a pause made anywhere shows); a team that is only its lead gets a small strip (its face, attention, + Add bot, ⋯); a dashboard with no bots gets quiet **Team** and **Jobs** actions in the header; Jobs is always offered. Every bot is counted, the lead included, as the Bots view counts. Setup, "Finish setup ›" and "Open setup ›" open the setup checklist in a window over the dashboard (`TeamSetupModal`). A bot running outside a job opens the Team view from the running badge. Escape on the Team / Jobs view goes back to the dashboard. A per-widget "Show title" option is not built. _(2026-12-14, DASH-329: the strip's run controls (Run now, Pause / Resume, Stop, Test), Setup, + Add bot and ⋯, the clickable faces, name and badges, and the header's quiet Team / Jobs actions moved to Appendix: history; the team bar and the dashboard's actions are AC16. The widget-frame parts stay.)_
- [x] AC11 (DASH-297, epic DASH-296, 2026-12-08): **Settings › Bots on the list + flat detail layout** (mockup "Settings › Bots"). The Manage band (eyebrow, title, description, New Bot) is gone for Bots: the page's list column (`ManageLayout layout="columns"`, 320px) starts with "Bots" and **+ New bot** on one row, then the search and All / Needs you / Running / Paused. Every team shows its bots: a team row has a square outlined people icon (`TeamIcon`), its name in bold, its summary, a needs-you count, its setup badge and a gear; its bots are indented under it with their `ChatAvatar` initials, the lead first with a Lead tag, each with a status dot. **Spending**, **Activity log** and **Team leads** (the "Create team leads automatically" switch) are links at the list's foot and show beside the list (they replace the Bots / Spending / Log switch). A team row shows its **Team settings** on the right as flat sections separated by thin lines (`DetailSection`), never a box in a box: the header (the team icon, "Team settings", its name and setup badge, Open conversation, Open dashboard), Needs you ("Nothing waiting on you." when empty), Set up this team (`TeamSetupChecklist flat`, only while a step is left; all done, "Check setup and self-test" under How jobs run shows it, "Hide steps" hides it), **Work** (the team's shared settings, `TeamSettingsPanel flat`, out of the checklist), How jobs run, Team skills, then the bots' table (how each runs, status, this month; a row opens the bot), and one Save / Discard bar at the foot for the whole page (the checklist's bot cards and Work; leaving with unsaved changes asks first). **Every bot opens its settings window** (`BotPageModal`), the Dash team's roles and the Dash Lead included: `BotPage` reads a role from `listDashTeam` (it isn't in `list()`); for a role it says "Dash team", has no Delete bot…, Run now or Used in, and only the Dash Lead has Open conversation (`role:dashlead`). The Dash team's own settings (DashTeamPage's Settings tab) are its Team settings (`DashTeamSettings`): Needs you, Roles (a row opens the role's window; its arrow shows `DashTeamPanel` in place: pause, the model it runs on, its last run; Edit opens the window on its settings) and Routed via MCP. `DashTeamPage` stays for the `{ dashTeam: true }` window opened from elsewhere.
- [x] AC12 (DASH-298, epic DASH-296, 2026-12-08): **Settings › Providers on the list + flat detail layout** (mockup "Settings › Providers"). The list column (272px for every `columns` page) has "Providers" and **+ New provider**, search, and All / Needs setup / Connected (`SegmentedControl size="compact"`); providers sit under small uppercase kind labels with a count (Tools (MCP), Claude connectors, API keys, Live data; not clickable), each row its initials, name and a short status ("Needs key" in the warning colour). The detail (`ProviderDetail`) is a header (icon, kind, name, status badge, Test connection, ··· with Rename…, Edit connection… and Delete; one item becomes an icon button) over flat sections: **Finish setting it up** (only while something's missing or it couldn't start: what waits on it, the missing fields with Connect, Allow, Sign in / Reconnect, help), **Sign-in** (credentials edited in place, secrets masked with Show / Hide; Authorize), **Tools it may use** (summary, Change… picks them), **Used by** (rows with Open, Choose where to use…, default for its type) and **How it connects** (read-only). One Save / Discard (`SettingsSaveBar`) saves name, type, credentials and the tool limit; leaving unsaved edits asks first, closing Settings too. A new API key is the same layout in a "new" state (`NewApiKeyProvider`). In Settings, a page's Save / Discard and note go in the window's one footer beside Done (`SettingsFooterSlot`); elsewhere the bar is its own footer. Settings › Bots' status filter is compact and Work's Repos rows are plain rows with thin lines. _(2026-12-15, DASH-342: the header's Edit connection… and Used by's Choose where to use… moved to Appendix: history; Used by, the default for its type and How it connects are AC21.)_
- [x] AC13 (DASH-299, epic DASH-296, 2026-12-08): **Settings › Skills on the list + flat detail layout** (mockup "Settings › Skills"). The list column has "Skills" and **+ New skill ▾** (Write one, Make with AI, From a bot…, Import folder…, Find shared text), search, a one-line banner when bots keep needing the same fix (or skills made for one can be checked) with **Review** (the suggestions), then **Yours** and **Built-in**, each row a book icon (`SkillIcon`), the name in monospace and how many bots use it, or **Fix** in the warning colour when it has problems. The detail (`SkillDetail`) is a header (book icon, "Your skill" / "Built-in skill", the name; a trash icon button to delete yours) over flat sections edited in place: **Bots can't use it yet** (only with problems), **When to use it**, **Instructions** (with the ignored note), **Used by** (teams and own bots with Remove, team bots with Open, Give to a team…). Built-in skills are plain read-only text ("Built-in: read only", no Save / Discard); Copy to edit isn't built (Dash can't copy a skill yet). One Save / Discard in the Settings footer; switching skills or flows, and closing Settings, ask first; a search keeps the edited skill shown. The Try it panel, the separate Edit mode and the All / Built-in / Yours filter are gone.
- [ ] AC14 (DASH-345, epic DASH-327, 2026-12-12; replaces DASH-300's AC14 and covers today's Library board, DASH-317, which had no AC): **Settings › Widgets is one app-wide list of every widget** (screen map story "Settings Widgets", John's decisions 44–51). The header has **Install** (a worded menu: From a .zip file…, From a folder…), **Build a widget** (Make with AI, Build it by hand) and **Browse registry**; there is no ⋯. The list is every widget in Dash once, A–Z, each row with its package id as the subtitle ("@dash/bots" for Dash's own, none for a draft), its providers, where it's used, and one Fix / Update / Draft tag. It filters with the dashboard Add panel's filters (search, Show, Packages, Providers, Events, Handlers, "N of M widgets", Clear), from one shared filter function. A row's name opens **that widget** (Widget · from <package>); the widget's header links to its package. The page is app-wide: no Add to <dashboard>, no Just built banner, no Built into Dash cards. **Installs end in their window**, the same way an update does: the progress window lists what was installed, and Done closes it onto the Widgets list, refreshed. There is no result page and no Install another, and the five-way chooser (`InstallWidgetPicker`) is gone. Cancelling the file or folder picker leaves the user where they were. **The registry has one back at a time**, named for where it goes (← Widgets on its list, ← Browse registry on a package). A registry install also ends in its window: Done closes it and the user stays on that package, now tagged **Installed** with its button reading Installed (disabled); the registry list marks it with a green Installed label, at full strength, not faded (John, 2026-12-13). **Nothing appears or vanishes with data:** Update all and Clean up drafts always show, disabled with nothing to do; a registry package always has Update ("Up to date", disabled); an installed package always has Checks.
  - [ ] AC-W1 The registry shows one back control at a time, labelled with where it goes.
  - [ ] AC-W2 The Widgets header has Install, Build a widget and Browse registry, and no ⋯.
  - [ ] AC-W3 After an install, Done closes the install window and shows the Widgets list with the new widgets in it; there is no result page. Cancelling the picker shows the screen the user was on; no chooser screen exists.
  - [ ] AC-W4 Clicking a widget's row opens that widget; its header's package link opens the package.
  - [ ] AC-W5 With no updates and no drafts, Update all and Clean up drafts are on screen and disabled; a registry package with no update shows Up to date, disabled; every installed package shows Checks.
  - [ ] AC-W6 Settings › Widgets lists every widget in Dash once, sorted by name, each with its package id under its name; the same six filters as the Add panel narrow it, with "N of M widgets" and Clear.
  - [ ] AC-W8 After a registry install, Done closes the window on that package, which shows Installed; on the registry list its row shows Installed and is not faded.
  - [ ] AC-W7 Settings › Widgets has no control that acts on one dashboard (no Add to <dashboard>, no Just built banner).
- [x] AC15 (DASH-302, epic DASH-296, 2026-12-08): **Settings › Jobs on the list + flat detail layout** (mockup "Settings › Jobs"). The Manage band is gone for Jobs: the list column has "Jobs" (no add button), search ("Search jobs"; it also finds a dashboard's jobs by its name) and All / This dashboard / Needs you (`SegmentedControl size="xs"`; This dashboard is the dashboard in front, and shows only when there is one). The old status filter and Dashboard menu are gone: jobs sit under small uppercase labels with a count — Needs you, Running, Queued, Done, Failed (stopped jobs with Failed) — each row a status dot, its number and title, and "<dashboard> · <bot>". The detail (`JobPageDetail`) is a header (a job icon, "Job · <dashboard> · <bot>", the title, a status badge, then only what the state allows: **Run again** for done or failed — a failed job runs again in the same job when it can, else its lead is asked again as a new job; a red **Stop job** icon while it runs or needs you; **Take out of the queue** when queued; a red **Delete job** icon, confirmed, once finished), a few muted lines (where it's at, who started it, its try, its workspace), then flat sections: **Needs you** (the step's cards from `NeedsYouCards` drawn flat, with Go to it; a job stopped at a bot, such as over budget, shows that failure and its fix here instead), **Why it failed** (failed jobs only: `FailureHeader flat`, with its fix, Run again with a note, Start over and Go to the step), **Steps** (one line per step: the bot, what it did, its state; then the bots still to come), **Result** (its PR, else its work item, when there's a link) and **Log** (`JobBuildLog flat`: each step's activity, checks and handoff, and the ledger; **Copy log** copies the whole job's). The Settings footer is the page's note and Done. The planner rail's job sheet and Goals keep the old `JobDetail`.
- [x] AC16 (screen map, 2026-12-11; DASH-329, 2026-12-14): **A dashboard has four actions: Edit layout, Workflow, Jobs and ⚙ Dashboard settings.** _(Pop out stays beside Edit layout, John's C1.)_ **Jobs** opens this dashboard's Jobs screen in place of the dashboard (**← <dashboard>** back, **Workflow** beside it). It lists Needs you, Running, Done and Failed (Show), as Settings › Jobs does (AC15). A job opens its job view beside the list: its steps (each opens to its bot's log: told, activity, checks, handoff, files), Approve plan / Send back…, Stop job and Run again from here (call 2 A; DASH-339, 2026-12-15; step logs John 2026-12-16).
  - **Workflow** opens this dashboard's Workflow (bot-teams TEAM-018).
  - **Jobs** shows how many of its jobs are running and need you, and opens its jobs (call 2: today's per-dashboard Jobs view, "← <dashboard> › Jobs"). _(John, 2026-12-14: two badges, "N running" and "N need you", as the story draws, not one count.)_
  - **⚙** opens Dashboard settings (AC17). **Edit layout** opens the layout editor (layout-builder-hybrid US-011).
  - The **team bar** shows on every dashboard, including one whose team is only its lead: the bots' faces, "<dashboard> team · N bots" (the lead counted), the next run, and On / Paused. The team's name, faces and badges are labels, not buttons (C2). _(A lead-only team says "<dashboard> team · just its lead", "No workflow yet" and Off, as the New Dashboard story draws; a dashboard with no lead (auto-leads off) says "0 bots" until DASH-341.)_
  - Not on the dashboard: Run now, Pause, Stop, Test, Setup, + Add bot, the team ⋯. _(They're on the Workflow's header, `Workflow/useTeamRunControls.js`; the command bar's "Run/Test the <team> team" run there when the Workflow is on screen, else on their own.)_
  - _(2026-12-15, screen map marks 57–62, 81, DASH-337; the owner's call, 2026-12-15:)_ the Workflow's header has no **Setup N/5** (the Team setup sheet is gone, call 5 A) and no **Test**: someone who downloads a workflow has none of its publisher's test data, so the Workflow has no test item and no test job. Its header's **Setup** is always there and says how the setup stands, **Setup · Ready** or **Setup · N to fix**; it (and the command bar's "Test the <team> team" while the Workflow shows) opens the **Setup panel**: each step's bot, in workflow order, with each thing it needs ✓ or ✗, checked on its own when the Workflow opens and whenever the team, its bots or their connections change, each fix opening the app's own place to create or edit it. A paused team's **Resume** replaces Go live, disabled with "Fix setup first" while the setup fails; and the Workflow shows "This team can't take work yet", naming the first problem, with **Setup** while it does (bot-teams TEAM-018 AC11–AC13). A guided dry run is separate (DASH-349).
  - The app nav's **Settings** always shows its gear, open or collapsed (`DashSidebar`).
  - **Settings** (a modal) has "Settings" and a close **X** at the top right (Search moved to the top of the menu, DASH-343: AC20); the X, Escape or a click outside closes it (through the unsaved-changes ask). _(John, 2026-12-15: DASH-317's "← Back to <dashboard>" named a dashboard Settings wasn't opened from.)_
  - The app nav's footer (John, 2026-12-14, screen map, DASH-327): **Settings**, then under it the **account menu** (the account's avatar and name) and **Collapse sidebar** at the right. DASH-308 had put the account menu and the collapse button at the top beside "Dash"; they're back at the bottom. Collapsed, the footer shows the Settings gear and the expand button.

- [ ] AC17 (screen map, 2026-12-11; DASH-333, marks 13–16, 2026-12-15): **Dashboard settings is one window for everything about this dashboard and its team.** Its pages, in order: **General**, **Widgets**, **Connections** (was Providers), **Wiring** (was Listeners), **Notifications**, **Permissions**, **Dependencies**, **Team** (was Bots, AC18). Search, page dots and the footer "N unsaved changes · Discard · Save" stay.
  - **General** (13, `Dashboard/SettingsPages/GeneralPage.js`): **Name**, **Folder** ("Not in a folder", then the folders A–Z), **Theme** (the app's themes), then a **Layout** card with **Scrollable** and **Pinned sidebar** switches. They wait for the window's Save with the other pages' changes (one `onSaveAll`, its `general` part, applied by `utils/applyDashboardSettings.js`); Discard puts them back; an emptied name isn't a change. Scrollable is the shown page's (the page in front; a multi-page dashboard keeps it in the page-tab row too, G2). Viewing, Save writes the dashboard at once and a new name or folder shows in the nav; editing, it joins the dashboard's unsaved edits.
  - The window opens on **General** from the ⚙, the Dashboards page and the edit panel; the "N widgets need a provider" banner's **Configure** opens **Connections**, and the command bar's "Dashboard settings › Wiring" opens **Wiring**. The page keys stay `providers` and `listeners` (old links and test ids keep working); `connections` and `wiring` open them too.
  - **Connections** and **Wiring** are renames (14, 15); Connections' own page is its ticket. **Wiring** is today's Listeners page in the screen map's look: two outline cards side by side, **When this happens** (each event "from <sender>", the picked one tinted, a wired count and a warning dot when it needs a look; search and Show N more as before) and **Tell these** (the picked event's listeners with their ticks and handler names; the workflow as "<workflow> (starts a job)"; "Unwire all" in its banner), the second pinned while the page scrolls.
  - _(Until the layout editor's ticket (US-011, mark 22) moves them, the editor's Dashboard and Theme tabs keep their name, folder, theme and switches too (G1: both homes for now).)_
- [ ] AC18 (DASH-334, screen map marks 16, 52–56, 2026-12-15): **Dashboard settings › Team** replaces the Bots page (`Dashboard/SettingsPages/TeamPage.js`; the menu's last page, as the Dashboard settings story draws it; an old link to `bots` opens Team). Everything the Bots page had is here: each bot opens its bot window, Open workflow, Export team, Publish team… and the team budget. Top to bottom, each a card:
  - **Team tasks (John, 2026-12-17, DASH-338):** under Budget and Export team / Publish team…, a **Team tasks** section: **Takes tasks via MCP**, then (while on) **Ask for a passphrase first** and **Wait for approvals up to** (1 / 4 / 12 / 24 h). Staged with the page's other changes: the window's Save sets them (`bots.setTakesMcpTasks`, `setAsksTaskPassphrase`, `setApprovalWaitHours`), Discard puts them back. They left the lead's When it runs.
  - **Bots** (55, 56): **Open workflow** in the card's header. The team's bots as profile tiles, the lead first: initials, name, and where it works ("Lead", "Step N" in the workflow, or "Not in the workflow"), then its status when it isn't idle ("Step 3 · Running", as the Bots page showed it). A tile opens that bot's window over Dashboard settings. Each tile has a **setup dot** on its avatar: green "Has what it needs", amber when it needs something, with the reason on hover ("Needs something: “Work folder”") and "· Needs something" under its name. The reason comes from the team's setup status (`utils/teamSetupStatus.js`): a required setting left empty, or what the last Check setup found (`bots.checkSetup`, run when the page opens if this window hasn't checked yet). No bots: "No bots on this dashboard yet".
    - _(John, 2026-12-16, DASH-337 D8c: "Team page, lead's tile".)_ The lead's tile has **Turn off lead** under it (`SettingsPages/TeamBotsCard.js`, `bots.setLeadEnabled(id, false)`): the lead isn't a workflow step, so the Workflow's bot window no longer reaches it.
  - **Shared values** (52): the team's declared settings, the values every bot on it shares (`bots.getTeamValues` / `setTeamValues`): Work folder (with Choose…), Repos, **Base branch**, **Tracker** (`TrackerSetting.js`) and any other it declares, in one field style, then **Show how bots use it**. "Stop and ask me before" (Starting the work, Merging) isn't here: it's on the Workflow's How it runs (TEAM-018). A team that declares none says "This team has no shared values."
  - **Shared values the user defines** (77–79, 2026-12-15): **+ Add a shared value** in the card's header opens a form in the card (`SettingsPages/SharedValueForm.js`): Name, Kind (Text, Folder, Web address, Number, On / off, List, Ticket tracker = the engine's text, folder, url, number, boolean, table, tracker), What it's for (its description, shown to whoever installs the team), Required (ticked for a new one), and "Bots use it as {name}" (camelCase from the name; a name the engine can't take, or one the team has, says why and can't be added). Add declares it at once (`bots.setTeamValues(ws, { declare })`); a List has no columns (`columns: []`, which the engine takes for a table since DASH-334): each item is just its text (any one line up to 120 characters, like support@acme.com or Billing team; a package's tables keep their key rule), a chip that opens nothing; Add gives a box for the new item, and one left empty isn't kept. A package's tables (Repos) still open their columns. Each value shows its kind, **Edit** (the same form in place; it keeps its {name} so bots that use it keep working; a new kind starts empty) and **Remove** (`remove`), which asks first when bots use it ("<bots> use it as {name}…"). Unsaved value edits stay when a value is added, edited or removed. With none: "No shared values yet. Add one for anything every bot on this team needs, like an email account or a folder. Bots use it by name, and when you publish the team, whoever installs it fills these in." No fixed fields are added; a package's declared ones show with the same tools. **Show how bots use it** is always there, off with none. Export and Publish carry the fields, never the values, and the install review asks for them (DASH-57).
  - **Team skills** (80, 2026-12-15, replaces 53's + Add a skill menu and remove buttons): the bot window's Skills list (`TeamSkillsCard`, reusing `SettingsPages/SkillsPage.js`' `skillRows` and `SkillDetails`): "N of M on this team · Every bot on <team> gets the skills ticked here. Always load puts a skill in every run's prompt.", Find a skill, one list (On <team> with Clear all, then Your library; skills with problems left out), 6 then Show N more. A tick puts the skill on the team, untick takes it off (`skills.setTeamSkills`); a row opens to show the skill; **Always load** on a skill the team has puts it in every run's prompt for every bot on the team but its lead (`teams[ws].skillsAlways`; bot-skills). **+ New skill** opens Create on Making a skill with its ways (`openCreate({ making: { kind: "skill" } })`); the bot window's own + New skill opens the same screen. A change applies right away.
  - **Budget** (54): the team's limit (an amount, empty for no limit) and **Day / Week / Month**, then a collapsible **Each bot this period**: each bot of the team and what it spent in the picked period (`bots.spendingForPeriod`, TEAM-008 AC5).
  - **Export team** and **Publish team…** under the cards.
  - Shared values and the budget wait for the window's **Save** with the other pages' changes (counted in "N unsaved changes"; Discard puts them back); a save that fails keeps the window open on Team with the error. Every card shows in every state; an empty one says so.
  - **+ Add to team** (mark 30, beside Open workflow) opens the **Add bots window** (`SettingsPages/AddBotsWindow.js`): fixed at its top Your bots / Registry, **+ Make a new bot**, a search and the Providers / Skills filters; the list in the middle is the only thing that scrolls, 20 at a time (Show 20 more), each bot with what it does, its skills and tools, and where it is now ("On Probe: adding it moves it here", as a bot is on one team) or, from the registry, its package and View in registry; fixed at its foot "N ticked · Cancel · Add N to team". Add moves the ticked bots onto this team (`bots.save({ id, workspaceId })`) and closes, showing them on the team. A registry bot is installed through its review in Create for this dashboard (`openCreate({ registryRef })`), one at a time. **+ Make a new bot** opens Create on Making a bot for this dashboard (from "team"); the bot made there joins the team and Create shows its made screen.
  - **W1:** under Work folder, when another dashboard's team has the same folder: "<team> also works in <folder>. If both teams run a job at the same time, they can overwrite each other's changes." A warning, never a block.
  - Shared values as the board draws them: a table setting (Repos) is chips, each with a remove, then Add; a chip opens its row's fields (its key and columns), so the saved rows are the same as before. Choose… is a Button2. The Tracker stays the tracker picker (`TrackerSetting.js`: source, provider, project, status, assignee, label, query and a preview), which one text field can't hold.
  - Day, Week and Month spending comes from `bots-spending-for-period`, registered by dash-core itself (`botSkillMethods.setupSkillIpc`), so the host app needs no change.

- [ ] AC20 (screen map, 2026-12-11; DASH-343 builds its labels, 2026-12-15): **App Settings holds only what isn't about one dashboard:** Providers & tools, AI models, Skills, Bots & teams, Widgets, Themes, Permissions & approvals, Notifications, and Account & app (with MCP). Nothing here changes one dashboard or its team: a row about one opens that dashboard's own place. The menu's groups (`Settings/settingsMenu.js`, labels as on the Library board, DASH-317): **Capabilities** (Providers & tools, AI models, Skills; was "What bots can use": widgets use providers too, just not LLM connectors — screen map mark 43), **What you build** (Bots & teams, then **Spending** and **Activity log** indented under it, then Widgets, Themes), **How Dash behaves**, **More**. More keeps Dashboards, Jobs, Issues and Profiles (Conflict C6, open with John).
  - [x] AC-A2 (DASH-343): Settings' first menu group reads Capabilities.
  - [x] (DASH-343) **Search settings** sits at the top of the menu (`Sidebar.Header`, the menu `w-60`), as the board draws it; it narrows the menu by name and words and Enter opens the first match, as before. The title bar is "Settings" and the X.
  - [x] (DASH-343) **Spending** and **Activity log** open Bots & teams on that view (the page's own views, unchanged; `viewLink` { view, nonce } through `renderPage` → `AppPage` → `BotsPage`). When the page moves to a view itself (its foot links, ← Bots & teams) the menu marks that item. The page's foot links (Spending, Activity log, Team leads) stay.
- [ ] AC21 (DASH-342, epic DASH-327, screen map marks 38–41, 2026-12-15): **Settings › Providers & tools** stays the Library board's page (DASH-317) and AC12's detail, with these changes (stories _Settings Providers_, _Settings Provider Github_, _Settings Provider Needs Setup_, _Settings Provider Llm Connector_, _Settings New Provider_):
  - **38 LLM connector** (was Claude connector): New provider's fourth kind ("LLM connector — Gmail, Calendar, Drive, Slack… from your main LLM's account (Claude today), through its subscription. No setup in Dash. Bots only."), the kind label in a provider's header, its list row and its status, the **LLM connectors** list it's added from, and the Through row ("Claude's connectors (the main LLM)"). Each is named for its LLM: a new one is saved as "Gmail (Claude)" (then "Gmail (Claude) 2"), and one added before shows as its connector plus "(Claude)" (`connectorLabel`). Every list row says its service beside its status ("GitHub", "LLM connector").
  - **39 Used by** follows Connections (`providerUsedByRows`): a dashboard it's the account of — every widget of its service there uses it — reads "Its <service> account · N widgets, N bots" and counts that dashboard's bots that use it; a dashboard where only some widgets picked it reads "N widgets picked it"; any other bot has its own row, "Picked on <dashboard>" or "Not on a dashboard". A dashboard's **Open** opens its Dashboard settings on Providers at this service (`onOpenDashboardConfig(ws, { tab: "providers", providerType })`; Providers becomes Connections in DASH-335); a bot's **Open** opens its bot window (`dash:open-bot`), on a dashboard or not. Unsaved edits ask first.
  - **40 The default account:** under Used by, **Use for every dashboard that hasn't picked a <service> account** (not for an LLM connector) — AC12's "default for its type", which DASH-298's detail had lost. It's part of the draft and saved by Save (`isDefaultForType`); turning it on turns it off on the service's other accounts (providerController, one default per type). A widget's own pick, then the dashboard's, come first.
  - **41 Edit… on How it connects** turns its rows into fields in place (**Done** to finish); the page's Save applies them, Discard drops them. Fields: an MCP server's Transport ("stdio" or "Streamable HTTP"; switching it shows the other kind's rows, keeping their saved values), what a stdio server runs (split into command and arguments; quotes group words) and its env var names, a hosted server's or a socket's address and header names, a socket's subprotocols. A name kept keeps what it maps to; a new one maps to its own name (`{{name}}` for a header). A hosted server's "Runs: Remote hosted server" (a description, nothing stored), a socket's Transport (always WebSocket: a socket can't become another kind) and a server built into Dash aren't fields; an API key and an LLM connector have no Edit…. Only rows that changed are written. It replaces the header's plug icon (Edit connection), removed with John's approval (2026-12-16, after the board drew Edit…'s full fields): Edit… reaches every field the old form had — each env var with the sign-in field it takes (a picker), + Add env var; header value templates ("Bearer {{apiKey}}"), + Add header, for remote servers and sockets; a remote server's Sign-in (None / API key (headers) / OAuth 2.0 with Scopes, Client ID and Client secret). It saves what that form saved (both go through `utils/buildMcpConfig.js`; a socket as WebSocketProviderForm builds { url, headers, subprotocols }).
  - **Default account in Used by (2026-12-16, DASH-342 board):** for its service's default account, a dashboard whose bots use it (no widget row) is a dashboard row, "Its GitHub account · 1 bot", and a bot on no dashboard reads "Not on a dashboard · uses the default". Rows are dash-react ListRows; the page title is a SubHeading; each section's title is SubHeading3; a secret's Show / Hide is a worded button beside its field.
  - **NAV-015 removed:** Choose where to use… and its dialog are gone (above).
  - **New provider, as the board draws it:** "Add a new provider", then a large list row per kind (Credential, MCP, WebSocket, LLM connector) with its icon, what it is and a chevron (`NewProviderPicker`). MCP opens **Add MCP server**: ‹ Back, a search ("Search servers"), a row per catalog server (its icon, name, what it does, a chevron) and last **Your own server** ("A command on this Mac, or a hosted server's address."; the custom server form). **LLM connector** opens **LLM connectors**: ‹ Back, "From Claude, your main LLM in Settings › AI models. Signed in to Claude Code.", a row per connector in the account ("Connected · 9 tools") with **Add**, **Added · Open** once it's a provider, or **Open claude.ai** for one to sign in to there (opens claude.ai › Settings › Connectors and says to sign in there, then come back); under them, how to add one on claude.ai and **Check again**. Add opens its step (`ConnectorAddStep`): ‹ Back, "New · LLM connector", its name ("Gmail (Claude)"), "Which of its tools bots may use. Read-only ones start on.", its tools grouped Read-only / Changes things / Deletes with Read-only only and Select all, then **Add provider** and **Cancel**.
  - **The MCP server setup's words, as the board's:** Configure's name field has no help line and suggests the server's name; Authorize says "Dash opens <server>'s own sign-in page in your browser. Sign in there, then come back.", its button reads Authorized once done and the result "Signed in to <server>."; Fetch Tools reports "Connected. It has N tools."; the tool step is "Allowed tools" with Select all / Deselect all, "Widgets and bots can use only the tools ticked here.", the tools as checkboxes two to a row and "N of M tools selected" (`ToolSelector`, everywhere it's used); Cancel and Back are quiet buttons.
  - **Confirms, in the board's words:** Delete / Remove from Dash name what uses it as Used by does ("Slack is used by Code Factory and Probe. Once it's deleted, they need another provider picked before they work again. This can't be undone."; an LLM connector's ends "It stays in your Claude account."); Rename: "<name> is used by <names>. They find providers by name, so after the rename to <new> they won't work until you pick <new> for them." (not shown as a danger).
  - **Initials** as the board draws them: its words' first letters, two at most, without "(Claude)" ("T", "TR", "G").
  - **MCP server setup** (New provider › MCP, and a saved provider's Change…): the tool step says "Widgets and bots can use only the tools ticked here." (was "Choose which tools this provider can expose to widgets").
  - Kept, though the board doesn't draw them: a WebSocket with no address still has **Add its address…** in Finish setting it up, opening the WebSocket form; the connectors list's Claude Code not installed / not signed in / couldn't read states with **Check again**; the MCP setup's header back arrow, its server connection box, its field group label and Authorize's troubleshooting list. The full MCP edit form (`CustomMcpServerForm` in edit mode: transport, OAuth, env targets, header values, paste config) stays in the code but nothing opens it for a saved MCP provider: John's call.
  - Acceptance:
    - [ ] AC-P1 Providers & tools lists every account with its status. One that needs setup says so with Finish setup, and the menu shows how many.
    - [ ] AC-P2 A provider's Used by lists each dashboard it's the account of and each bot that picked it. Open on a dashboard opens its Dashboard settings at that service; on a bot, its window.
    - [ ] AC-P3 Turning on "Use for every dashboard…" and saving makes it its service's default and turns it off on the service's other accounts.
    - [ ] AC-P4 New provider › MCP: Fetch Tools lists the server's tools, and the provider saves only the ticked ones. (+ Connect on a dashboard's Connections opening the same setup is DASH-335.)
    - [ ] AC-P5 Edit… on How it connects edits its rows in place; Save applies them and Discard drops them.
  - _Not done here:_ Connections (DASH-335) — the dashboard-level account a "Its <service> account" row and a bot's "uses the default" assume; today a bot names its providers itself, so a bot on no dashboard reads "Not on a dashboard". The bot form's "All · MCP · Claude connectors" switch (mcp-providers Phase 7 AC10) is the bot window's screen.

**NAV-017: Dashboards and folders in one place** _(implemented 2026-11-14 — mockup "Dashboards and folders (proposed)", option 3 + left nav, frames 3·1–3·6, approved 2026-11-14)_

**User Story:** As a user, I want clicking Dashboards to show my dashboards, and my folders right beside them, so I can find a dashboard and organize them without a separate Folders view.

**Acceptance Criteria:**

- [x] AC1: Clicking Dashboards always shows the dashboards. The Dashboards / Folders switch is gone (it remembered the last view, so the page could open on an empty Folders view), and the app no longer jumps to Folders at startup when there are none. Settings › Folders and the command palette's New folder land on the Dashboards page.
- [x] AC2: A folder column beside the list: **All dashboards**, **Not in a folder**, each folder A–Z with its icon and count, **New folder**. Picking one lists only its dashboards, newest first; under All dashboards each row says its folder.
- [x] AC3: A folder's ⋯ (in the list's header) has **Edit folder** and **Delete folder**. Deleting asks first and keeps its dashboards — they move to Not in a folder. An empty folder says how to fill it.
- [x] AC4: Moving a dashboard: drag it onto a folder (or onto Not in a folder), or use the **Folder** field in its details.
- [x] AC5: **New folder / Edit folder** in the detail: a name, the app's icon picker (suggested folder icons; the whole Font Awesome set when you search), and the dashboards in it as checkboxes with Select all and Find — many moved in one save. A folder that doesn't save says so and moves nothing; dashboards that don't move are counted.
- [x] AC6: Left nav, expanded: under Manage, **Folders** — each folder one folded line with its icon and count (empty ones too), then Not in a folder. The arrow opens a folder in place (its dashboards, newest first); which are open is remembered on this computer. The name opens the Dashboards page on that folder.
- [x] AC7: Left nav, collapsed: the Dashboards icon opens a menu beside the bar — **Find a dashboard…**, every dashboard by folder (what needs you on each; Enter opens the first match), and **All dashboards** (Settings › Dashboards). Escape or a click outside closes it. _(John, 2026-12-15: DASH-292 had replaced this with one dot per dashboard, which can't be read; the menu is back. Recents are no longer tracked, so it has no Recents group.)_
- [x] AC8: Folder ids saved as text ("1777165825716") match folders saved as numbers, everywhere (the page, the nav, the Folder field) — three of the user's dashboards had shown as unfiled. Nothing on disk is rewritten.

**Implementation notes (NAV-017, 2026-11-14):**

- `utils/dashboardFolders.js` (pure, tested): `sameId` (ids as text), `folderOf`, `dashboardsIn(key)` for `all` / `none` / a folder id, `newestFirst`, `withFolder` (keeps the folder's own id).
- `ManageLayout` takes an `aside` (the folder column, `w-56`). `DashboardsPage` owns saving (`saveFolder`, `saveDashboard` as promises) and the drag (`application/x-dash-dashboard`); `FolderPanel` is New / Edit folder; `IconPicker` gained `allWhenSearching` and `gridClassName`.
- `AppPage` lost the switch and `FoldersSection` (the file stays). `DashboardStage` passes `folderLink { folder, newFolder, nonce }` from the nav, Settings › Folders and the command palette.
- `DashSidebar`: `NavFolder` (dash-react `ButtonIcon3` arrow + `Sidebar.Item`), open folders in `localStorage` (`dash.nav.openFolders`), `DashboardsMenu` (portal beside the collapsed bar, the account menu's dropdown colours).

### Nice-to-Have (P2)

**NAV-013: Collapsible org sections** on Widgets when the list is long.
**NAV-014: Bot avatars** chosen by the user (image or icon + colour) instead of the generic one.

---

## Design Considerations

### UI/UX Requirements

- Matches the approved mockup and the Bots view: theme tokens via `useConfigTokens`-style hooks, dash-react `SectionLabel`, `Button`/`Button3`, hairline cards; respect the Tailwind safelist (no opacity modifiers or arbitrary values).
- Pages render in the app theme; dashboards keep their own theme.

### Architecture Requirements

- Tab model generalised in `DashboardStage` (kind + id); a `pages` registry (key, label, icon, component, primary action, attention source) so the sidebar, tab bar, palette and `openAppSettings` share one list.
- Pages reuse the existing Settings section components first (slice 1), then get the list + detail redesign per page.

### Dependencies

- dash-react: `Sidebar` primitives (exist); new filter menu (NAV-010).
- ~~`deriveWidgetOwnership` org-membership fix (NAV-012).~~ Dropped — there is no org membership (NAV-012 notes).

---

## Open Questions & Decisions

### Open Questions

1. Does "Use as app theme" replace the current theme picker in the user menu's Light/Dark toggle, or sit alongside it?
2. Bot avatar storage (NAV-014): on the bot definition, or derived?

### Decisions Made

- Pages open as tabs (one per page), not as a separate view mode. (2026-10-03)
- All five Manage pages use list + detail (Bots: list only, no card view). (2026-10-03)
- Open-ended filters are a searchable multi-select dropdown; fixed small sets are chips. (2026-10-03)
- Widgets list shows org → package → widgets; packages are the publish/install unit, widgets the placeable unit. (2026-10-03)
- Dashboards and Folders leave Settings for the Dashboards page. (2026-10-03)
- NAV-015 starts from the provider the user _wants_ ("Choose where to use…"), not from the broken one ("Replace with…" read as copying settings). Unticking removes the provider with no prompt and shows the fallback default inline; bots are included in their own group. (2026-10-08)

---

## Out of Scope

- Publishing bots to the registry; a Home page; restyling the Settings modal.

---

## Implementation Phases

### Phase 1 (slice 1): Navigation + page tabs

NAV-001, NAV-002, NAV-003, NAV-004 (AC1–AC2), with Bots / Providers / Widgets / Themes rendering today's Settings sections full-screen; Dashboards page shows today's Dashboards + Folders sections until slice 2.

**Implementation notes (slice 1, 2026-10-03):**

- `Navigation/appPages.js` is the one list of Manage pages (key, label, icon, description, which Settings sections moved there); `Navigation/tabModel.js` has the pure open / close / restore helpers.
- Page tabs live in `openTabs` beside dashboards as `{ id: "page:<key>", kind: "page", pageKey, name }` with **no `workspace`**, so `workspaceSelected` is null while a page is active and everything dashboard-only (header, page tabs, dashboard theme, Bots view, team lead, banners, widget sidebar) switches off without per-site checks. Name-based closes (`dash:close-dashboard`) only match dashboard tabs; workspace reloads match tabs by numeric id, which page ids never hit.
- `AppPages/AppPage.js` hosts a page outside `DashboardThemeProvider` (app theme): Manage label, title, description, primary action (New Bot / Provider / Widget / Theme / Dashboard / Folder), then the existing Settings section full-height. Dashboards has a Dashboards / Folders switch until slice 2.
- `DashSidebar` gets the **Manage** group after Recents (before folder groups, so it stays near the top). The attention dot sits on the icon so it shows collapsed; the count shows as the badge when expanded. Bots' count comes from `Bots/usePendingApprovalCount` (re-reads `listApprovals` on approval / run / bot-list / stream-end events). Providers' dot needs a provider-status source — deferred to the Providers redesign.
- `DashTabBar` renders whenever any tab is open (moved out of the dashboard branch); page tabs show their icon.
- Session save keeps page ids; restore uses `restoreTabs` (drops missing dashboards and unknown pages). Fixed a pre-existing bug found in the live check: the save effect ran on first render with no tabs and overwrote the saved session before restore read it (restore waits for dashboards to load), so tabs never came back after a restart. Saving now waits until restore has run (`sessionReady`).
- `openAppSettings` sends `dashboards` / `folders` / `providers` / `bots` / `widgets` / `themes` to the page tab (provider name / create / type / class ride along as a `providerLink` with a nonce that remounts ProvidersSection). The `dash:open-settings-create-provider` listener calls it through a ref so it sees the current tab and unsaved-edit state.
- `AppSettingsModal` now lists General, Account, Notifications, MCP Server, AI Assistant, Privacy & Security; the props only the moved sections used were removed.
- Unsaved-edit guard: switching tabs and opening a page now ask first when a dashboard has unsaved layout edits (`switch-tab` / `open-page` pending kinds), after the existing bot-edit guard.

### Phase 2 (slice 2): Dashboards page

NAV-005, NAV-004 AC3 (palette). NAV-010 (`FilterMenu`) moved up into this slice — dash-react first.

**Implementation notes (slice 2, 2026-10-03):**

- **dash-react `FilterMenu`** (NAV-010): searchable multi-select for open-ended lists — button reads "Folder" / "Folder: Work" / "Folder: 3 selected" with a clear button; the menu has its own search, a checkbox per option with its count, "No match", closes on Escape or a click outside; theme tokens + `dr-filter-menu` hooks. Falls back cleanly when the ThemeContext default (`currentTheme: null`) is used.
- `AppPages/DashboardsPage.js` replaces `DashboardsSection` on the Dashboards page: filter bar (search across dashboard **and widget** names, Folder `FilterMenu`, Grouped / A-Z; its Browse marketplace button was later removed) fixed above a full-height list (grouped by folder; theme colour dots, "N pages · M widgets", amber dot when a required provider is unresolved or a team bot is waiting for approval) and detail (name + "folder · theme", attention line, layout preview per page with page chips, widgets with packages, team bots with status dots + LEAD, providers used + unresolved note, Folder / Theme selects, registry badge + rating). Actions: Open, Bots view, Dashboard Config, and ⋯ → Rename / Duplicate / Export ZIP / Publish / Delete (confirmed). New Dashboard opens Create on Dashboard (consolidation Phase 2a, 2026-10-19 — the chooser, the Wizard and the page's own marketplace view are gone; the registry is one of Create's no-AI starts).
- `AppPages/dashboardSummary.js` (pure): pages + grid per page, widgets (name + `@scope/package`), providers used, unresolved required providers — same derivations as Dashboard Config. `AppPages/useApprovalsByDashboard.js` counts waiting approvals per dashboard (re-reads on approval / run / bot-list events).
- Stage: `handleOpenDashboardBotsView` sets the dashboard's stage mode to Bots and opens its tab; `handleOpenDashboardConfig` opens the tab, then (once it's showing) enters edit mode the usual way (snapshot, so Cancel works) and opens Config.
- Command palette: a **Go to** group (Dashboards, Bots, Providers, Widgets, Themes) opens the page tab.
- `DashboardsSection` / `DashboardDetail` are no longer used by any page; kept for now, to be removed in a cleanup.

### Phase 3 (slices 3–5): Page redesigns

NAV-010 (dash-react first), then NAV-006, NAV-008, NAV-009 in the list + detail design; NAV-007 restyle.

**Implementation notes (slice 3a — Bots, 2026-10-03):**

- `AppPages/BotsPage.js` replaces `BotsSection` on the Bots page. Filter bar: search (name, `local/<slug>` handle, trigger summary), **Team** `FilterMenu` with counts (Unassigned included), status chips All / Needs approval / Running / Paused, and the "Create team leads automatically" switch (moved from the list header). List grouped by team, Unassigned last; each row has a generic robot avatar on a stable per-bot colour, name, LEAD label, trigger summary and status dot.
- Detail (view mode): big avatar, name, handle, status; **Open in <team>'s Bots view** (not for Unassigned), **Run now** (not for leads), **Edit**; waiting approvals inline with **Allow / Deny** (`bots.approve(id, { allow })`); Team, Runs (trigger summary), Providers + chosen tools ("Team tools only" for leads, "All tools" when none were picked), Last run (status, time and the answer or error as plain text, from `getRuns(id, 1)`).
- **Edit / New Bot** show the existing `BotDetail` editor in the detail panel (edit adds **Back to details**, since BotDetail only shows Cancel when creating); delete is confirmed. (The old section passed no `isOpen` to `ConfirmationModal`; the page does.)
- `AppPages/useAllBots.js` loads every bot with running / pause / approvals and each bot's last run from one `listRecentRuns(50)` call (`lastRunsByBot`), live on run / approval / stream-end / bot-list events. `AppPages/botSummary.js` (pure): `botHandle`, `avatarColor`, `lastRunsByBot`, `botProviders`, `approvalText`.
- Stage: `handleOpenBotInBotsView(ws, botId)` focuses the bot (`focusBot`, which also sets the stage mode to Bots) and opens the team's tab.
- `BotsSection` is no longer used by any page; kept for the cleanup with `DashboardsSection`.

**Implementation notes (slice 3b — Widgets, 2026-10-03):**

- `AppPages/WidgetsPage.js` replaces `WidgetsSection` on the Widgets page. Filter bar: search (package id / name, widget names, descriptions), **Org** `FilterMenu` with package counts, chips All / In use / Not used / Mine, then "N updates · Update all" (existing `UpdateAllWidgetsModal` + preflight consent + sign-in gate), "Checking for updates…" and "Clean up N drafts" (confirmed).
- List: org headings (registry scopes A-Z, then **AI-built** for `@ai-built` packages and drafts, **Local** for unscoped packages, **Built-in** last); package rows (box icon, name without scope — drafts as "<widget> (draft)", "N widgets · vX", amber dot when an update is available) expand to their widgets when selected; a search that matches widgets shows just those under the package.
- Package detail: name, full id, source (Installed / AI-built / Draft / Built-in) + version, description, its widgets (each selectable, with how many dashboards use it), Used on (Open), Needs providers, Permissions ("Manage permissions" opens Settings › Privacy & Security). Actions: Update to vX (sign-in gate first), Resume (drafts), Publish… (installed packages), Open in Finder, Uninstall / Delete (confirmed, naming the dashboards that use it). Built-ins get no actions.
- Widget detail: "← <package>" back, icon, name + component id, description, Used on, Needs providers with required tools. **Add to dashboard is deferred** (no flow yet for placing a widget outside edit mode) — with the live preview (NAV-011).
- `AppPages/widgetSummary.js` (pure): `widgetOrgs` builds org → package → widgets with version, source, update, providers, usage; `filterOrgs` applies search / org / chip. Usage counts every page of a dashboard (`findWidgetUsage` only read `ws.layout`, so multi-page dashboards were missed). "Mine" is AI-built packages and drafts until widget ownership recognises the user's orgs (NAV-012).
- `AppPages/useWidgetInstall.js`: the ZIP / folder install flow and progress-modal state, moved from `WidgetsSection`. The New Widget install picker: superseded by Create (2026-10-22) — **New Widget** opens Create › Widget; Create's no-AI starts (registry, zip, folder) send an install request that this page runs. See Appendix: history.
- Stage passes `onOpenPrivacySettings` → `openAppSettings("privacy-security")`.
- `WidgetsSection` is no longer used by any page; kept for the cleanup.

**Implementation notes (slice 3c — Themes, 2026-10-03):**

- `AppPages/ThemesPage.js` replaces `ThemesSection` on the Themes page. Filter bar: search, chips All / In use / Not used (in use = the app theme or used by a dashboard), the app-wide Light / Dark switch (moved from the old list header), Browse marketplace (existing `DiscoverThemesDetail`). List: the app theme first (✓), then A-Z; colour dots, name, "App theme" / "Used by N dashboards" / "Not in use".
- Detail: name + dots, "Current app theme" / usage; **Preview** — `AppPages/ThemePreview.js`, a mock dashboard (header, sidebar, three cards, button, tag) painted inline from the variant's `cssValue` (ThemeModel resolves real hex for every theme, so non-active themes preview correctly), with a Dark / Light toggle that doesn't change the app; **Palette** (ThemeDetail's `ColorSwatchGrid`, now exported) for the previewed variant; **Used by** with Open. Actions: Use as app theme, Edit theme, Duplicate (`rawThemes[key]` → `theme-<time>`, "<name> (Copy)", registry metadata dropped, then selected), Publish… (not for registry themes), Delete (confirmed, naming the dashboards that use it; hidden for the app theme). New Theme opens the creation wizard (`ThemeManagerModal startInCreate`).
- **Edit theme now opens the editor on the selected theme** (it always opened the app theme): `ThemeManagerModal` takes `initialThemeKey` (`Theme/editorThemeKey.js` picks it, else the app theme, else the first); the stage keeps `themeEditorKey` and `handleOpenThemeManager(themeKey)` sets it.
- `AppPages/themeSummary.js` (pure): `themeRows`, `filterThemes`, `duplicateTheme`, `paint`.
- `ThemesSection` is no longer used by any page; kept for the cleanup.

**Cleanup (2026-10-04):** removed the Settings components the Manage pages replaced — `DashboardsSection`, `DashboardDetail`, `BotsSection` (+ test), `WidgetsSection`, `InstalledWidgetDetail`, `ThemesSection`, `ThemeDetail` (its swatch grid moved to `Theme/ColorSwatchGrid.js`). None were exported from the package. The Providers search-styling test now compares against `NotificationsSection`; comments that named the removed files point at the pages.

**Implementation notes (Providers — NAV-007, 2026-10-04):**

- Restyled in place (`ProvidersSection` / `ProviderDetail`); the create / edit flows (class chooser, MCP catalog, custom MCP form, WebSocket form, credential form) are unchanged. The header's and deep links' create routing moved into one `startCreate(class, type)`.
- Filter bar: search, class chips All / Credentials / MCP / WebSocket, a "Needs setup only" checkbox, and "N providers need setup". List grouped by class (MCP servers, API credentials, WebSocket), A-Z; each row has the class icon, type, "used by N" and a status dot; the first provider is selected by default.
- Status (`AppPages/providerSummary.js`, pure): **Needs setup** — a credential the MCP server config uses (env mapping / `{{placeholder}}`) or the catalog marks required is empty; a credentials provider with nothing saved; a WebSocket provider without a URL. Otherwise MCP is **Connected** (server running) or **Starts when used**; credentials **Saved**; WebSocket **Ready**. "Sign in again" (expired OAuth) is deferred — it can't be known without connecting; Test Connection still reports it.
- Detail (view mode): name, "type · class", status with "Missing: …"; actions in the header (Authorize, Test Connection, Update Allowed Tools, Edit, Delete — same handlers); the default-for-type toggle; **Used by** — dashboards whose widgets resolve to it (`getAllProviderBindings`, with widget counts, Open) and bots granted it (Open in Bots view; leads excluded); server configuration and tools with theme tokens and `SectionLabel`s.
- `AppPages/useProviderStatus.js`: running MCP servers (`mcpGetServerStatus`, again on window focus; state only updates when it changes), bots (`bots.list` + `onListChanged`), status and usage; `useMcpCatalog`; `useProvidersNeedingSetup` for the left nav.
- **Left nav:** Providers shows an amber dot / count when any provider needs setup (`pageAttention.providers`).
- **Fix:** `ProvidersSection` ignored `initialProviderName` / `initialCreateRequested` since slice 1, so "Open Settings › Providers" landed with nothing selected and create links didn't start the flow. Both are now applied once on mount (waiting for providers to load).
- **Fix:** the MCP catalog's pre-select (`initialSelectedId`, used by "add a <type> provider" links incl. the Widget Builder) set the server without opening its configuration, so links landed on the full grid; it now runs the same `handleSelectServer` as clicking the card.
- **Fix:** the command palette's provider results had no select handler (`onOpenProviderDetail` was passed but unused); choosing one now opens it on the Providers page.

**Implementation notes (live widget preview — NAV-011 slice A, 2026-10-04):**

- The Widgets page widget detail has a **Preview** section. Running on click: superseded by NAV-011's Phase 4b note (2026-10-21) — it runs by itself, except a preview that would start an MCP server waits for **Start preview**. See Appendix: history.
- It renders inside the host's sandbox: dash-core can't import dash-electron's iframe (`PreviewIframe`, the Widget Builder's), so `utils/widgetPreviewRenderer.js` is a slot the host fills at startup (`setWidgetPreviewRenderer`, like `setHostModules`). Without one the detail says live preview isn't available.
- `AppPages/WidgetPreview.js`: loads the package bundle (`mainApi.widgets.readBundle`), mounts the widget by its last name segment, passes `userConfig` defaults as props. **Providers:** a picker per provider type the widget needs, pre-selecting the user's default for that type (`resolveProviderName`, the rule dashboards use) or the only provider of that type; with several and no default the user picks before Run (preview only — nothing app-wide changes; changing it stops a running preview). Only those types are declared to the sandbox. A required type with no provider at all → "Needs a <type> provider to show live data." + **Set up** (provider create flow). Load failures and errors from the widget show in the panel. (Default-only, as first planned, would have blocked every MCP widget here: dashboards bind providers per widget, so no MCP provider was a type default.)
- Built-in widgets don't get a live preview (they have no bundle, and rendering them in the host tree would bypass the sandbox).

**Implementation notes (authoring actions — NAV-012, 2026-10-04):**

- Ownership follows the registry: every user publishes only under their own registered username as the scope (the publish endpoint rejects any other scope), so "theirs" = `@<username>/*` plus their local `@ai-built` packages and drafts (which publish under their username). There is **no org membership** to model — the earlier "org-membership" idea is dropped. The rule (`deriveWidgetScope` / `deriveWidgetOwnership`, with its security tests) moved from dash-electron into `utils/widgetOwnership.js`; the Widget Builder uses the same one.
- `AppPages/useRegistryIdentity.js`: the signed-in username (`registryAuth.getProfile`) and published versions (`registryAuth.getPackages`), re-read on window focus and after the publish modal closes. Signed out → only local AI-built packages are the user's.
- Widgets page: the "Mine" chip = the user's packages. Their packages get **Publish…** (or **Publish new version…** when already on the registry), **Edit in Widget Builder** (opens the builder in edit mode via `dash:edit-widget-with-ai` with `widgetId: "<package>/<component>"` — the builder's own convention for a package without a dashboard instance — so the owner gets **Update Original** / **Remix as New**; no grid cell, so installing swaps / places nothing. On the package's first widget; each widget detail has it too), and a line "Published vX · installed vY" / "Not published yet" / "Sign in to the registry to publish.". Drafts can now be published. Others' packages no longer offer Publish… (it would have republished a copy under the user's scope).
- **Phase 3 (2026-10-20):** "Edit in Widget Builder" is now two buttons. **Change with AI** sends the same `dash:edit-widget-with-ai` event, which dash-core's DashboardStage turns into Create › Change <widget> (the Scout reads it, the Planner plans the change, the Builder writes a draft, the Checker checks it, the user previews it with its code, then it's installed — in place for the owner, else as a new widget). It shows on the package (yours) and on any installed widget's detail — someone else's widget is saved as a new one. **Edit the code yourself** (`dash:edit-widget-code`, yours only) opens the Widget Builder by hand. The main process re-checks ownership at install (`electron/bots/editTarget.js`, the same rule as `widgetOwnership.js`).
- "Publish vX.Y.Z when changed since the last publish" isn't shown: nothing records whether local files changed after a publish; the modal handles the version bump.

### Phase 4: Previews and authoring

NAV-011 slice A and NAV-012 shipped (2026-10-04; ownership needed no org fix). Open: NAV-011 slice B (Add to dashboard), NAV-013, NAV-014.

### Phase 5: Choose where a provider is used (NAV-015) — removed

Removed by DASH-342 (2026-12-15); its plan and notes are in Appendix: history.

---

## Testing Requirements

- **Unit:** tab model helpers (open/switch/close/restore with page tabs); pages registry; `openAppSettings` routing; filter menu.
- **Render:** stage with only a page tab open (no dashboard); sidebar expanded/collapsed with attention dots; Settings modal sections.
- **Static pins:** dashboard-only effects gated on dashboard tabs; theme tokens / safelist in new UI.
- **Live (linked):** open each page, switch to a dashboard and back, close, restart restore; Bots view "Open Settings › Providers" lands on the Providers page; screenshots per page, expanded and collapsed sidebar.

---

## Revision History

| Version | Date       | Author | Changes                                                    |
| ------- | ---------- | ------ | ---------------------------------------------------------- |
| 1.0     | 2026-10-03 | John   | Initial PRD from the approved navigation mockup            |
| 1.1     | 2026-10-03 | John   | Slice 1 implemented (Manage nav, page tabs)                |
| 1.2     | 2026-10-03 | John   | Slice 2: Dashboards page, FilterMenu, Go to                |
| 1.3     | 2026-10-03 | John   | Slice 3a: Bots page (list + detail)                        |
| 1.4     | 2026-10-03 | John   | Slice 3b: Widgets page (org → package → widget)            |
| 1.5     | 2026-10-03 | John   | Slice 3c: Themes page (list + preview)                     |
| 1.6     | 2026-10-04 | John   | Cleanup: removed the replaced Settings sections            |
| 1.7     | 2026-10-04 | John   | Providers restyle, status, Used by, nav dot                |
| 1.8     | 2026-10-04 | John   | Live widget preview (NAV-011 slice A)                      |
| 1.9     | 2026-10-04 | John   | Authoring actions for the user's own widgets               |
| 1.10    | 2026-10-08 | John   | NAV-015: choose where a provider is used                   |
| 1.11    | 2026-10-19 | John   | NAV-016: one bot page (slice 1, Manage › Bots)             |
| 1.12    | 2026-10-19 | John   | NAV-016 slice 2: the bot page modal (AC5)                  |
| 1.13    | 2026-10-19 | John   | NAV-016 slice 3: the Bots view's bot page (AC6)            |
| 1.14    | 2026-10-20 | John   | NAV-012: Change with AI / Edit the code yourself (Phase 3) |
| 1.15    | 2026-10-21 | John   | NAV-016 AC7: the Dash team's page (Phase 4a)               |
| 1.16    | 2026-10-21 | John   | NAV-008 AC5 drill-in list, NAV-011 runs by itself (4b)     |
| 1.17    | 2026-10-22 | John   | Phase 5 reconciliation: status, NAV-001–005 ticked, Create |
| 1.18    | 2026-11-14 | John   | NAV-017: dashboards and folders in one place, nav folders  |
| 1.19    | 2026-12-07 | John   | NAV-016 AC8: the bot page on the Bot settings layout (287) |
| 1.20    | 2026-12-12 | John   | AC14: Settings › Widgets one app-wide list (DASH-345)      |
| 1.21    | 2026-12-14 | John   | AC16: four actions, the team bar (DASH-329)                |
| 1.22    | 2026-12-15 | John   | AC18: Dashboard settings › Team (DASH-334)                 |
| 1.23    | 2026-12-15 | John   | AC17: General, Connections and Wiring (DASH-333)           |
| 1.24    | 2026-12-16 | John   | AC20: App Settings' groups; Capabilities (DASH-343)        |
| 1.25    | 2026-12-15 | John   | AC16: Test panel, Resume, banner (DASH-337, marks 57–62)   |
| 1.26    | 2026-12-16 | John   | AC16: Setup · Ready / N to fix; no test job (DASH-337)     |
| 1.27    | 2026-12-16 | John   | AC18: Turn off lead on the lead's tile (DASH-337 D8c)      |
| 1.28    | 2026-12-16 | John   | AC21: Providers & tools 38–41; NAV-015 removed (DASH-342)  |
| 1.29    | 2026-12-17 | John   | AC8: bot window without When it runs; Used in (DASH-338)   |
| 1.30    | 2026-12-17 | John   | AC18: Team tasks on Dashboard settings › Team (DASH-338)   |
| 1.31    | 2026-12-17 | John   | AC8: Results it reports, its own page; no When it runs     |

---

## Appendix: history

- **AC10, the team strip's controls (DASH-290, 2026-12-07), moved by DASH-329 (2026-12-14):** a face opened that bot's settings window; the team's name opened the team view; a badge for jobs running opened Jobs (or the team for a bot running outside a job); the attention badge opened what it was about; then **Run now** (the chain's first bot in work order, `useBotRun`), Pause / Resume (every bot of the team), **Stop** (asks, then stops its running jobs and bots), **Test** (the team's self-test, `bots.testTeam`, opening its job; "Open setup ›" when it can't start), **Setup** (the team's setup status; opens the team's setup) and **+ Add bot** (the Add bot window joined to this team). A team that was only its lead got a small strip (its face, attention, + Add bot, ⋯); a dashboard with no bots got quiet **Team** and **Jobs** actions in the header. Run now, Pause / Resume, Stop, Test and Setup are now on the Workflow's header (TEAM-018 AC2).

- **AC14, DASH-300 (2026-12-08), replaced by DASH-345 (2026-12-12):** **Settings › Widgets on the list + flat detail layout** (mockup "Settings › Widgets"). The Manage band is gone for Widgets: the list column has "Widgets" and **+ Add widget ▾** (Browse the registry, Make with AI, Build it by hand, Install from a file, Install from a folder), search ("Search widgets and packages"; a scope such as "@trops" finds its packages, so there's no Org filter) and All / In use / Updates / Mine (compact). Packages are group rows (an outlined box, the full id in monospace, version and widget count, an **Update** or warning **Fix** tag) with their widgets indented under them (a small icon, "On N" / "Not used"); the drill-in list and its ← back are gone. The first package shows until one is picked. Update all and Clean up drafts sit under the list when there are any. The **package detail** (`WidgetDetails.js`) is a header ("Package · version · source", the name; one main button only when there's something to do: Update to vX, Resume, Publish… / Publish new version…; the rest — View code, Open in Finder, any second to-do, Uninstall package… / Delete package… in red — in ··· when three or more, icon buttons with tooltips otherwise) over flat sections: Didn't pass its checks (only when failed: why, and **Fix with AI**, the Change with AI conversation with the problems as its error), About (description, who built the code, publish status), Widgets in it (where each is used, Open), Needs providers (each type's status from the app's providers, Open on Settings › Providers, or Set up) and Permissions (a summary and "Manage in Privacy & Security"). The **widget detail** is "Widget · from <package>", its name, and **Change with AI** / **Edit the code yourself** as icon buttons, then Preview (`WidgetPreview`), Used on (Open) and Settings it takes. Nothing is edited in place, so the Settings footer is the page's note and Done. "Add to a dashboard" isn't built: there's no flow from Settings to place a widget yet.

Text replaced by later work, kept as it was written.

- **AC12, the header's Edit connection… and Used by's Choose where to use… (DASH-298, 2026-12-08), removed by DASH-342 (2026-12-15):** the header had "Edit connection… (the MCP / WebSocket form, for what it runs or reaches)" as an icon button (the plug); Used by had "rows with Open, Choose where to use…, default for its type". The default came back in AC21 (40); Edit… on How it connects replaced the plug (41).
- **NAV-015, Choose where a provider is used (2026-10-08), removed by DASH-342 (2026-12-15):**

  **NAV-015: Choose where a provider is used** _(implemented 2026-10-08 — see Phase 5 notes)_

  **User Story:** As a user with several providers of the same type (e.g. a broken "Slack" and a working "Slack Dash Comms"), I want to open the provider I want to use and tick every widget and bot that should use it, so I can switch many dashboards at once without editing each one.

  **Why here:** the Providers page already knows everything that uses a provider (`providerUsage`), and starting from the provider you _want_ makes the action unambiguous — nothing is copied between providers, you only choose where this one is used. It covers repairs (a broken provider), rollouts (a new provider to existing dashboards) and splits (some widgets on one, some on another).

  **Acceptance Criteria:**
  - [x] AC1: The provider detail's **Used by** section has **Choose where to use…**, which opens a dialog titled "Use <provider> for…".
  - [x] AC2: The dialog lists every place that can take a provider of this **type**: widgets grouped by dashboard (every page and the sidebar layout), then a **Bots** group (non-lead bots). Items using this provider start ticked.
  - [x] AC3: Each row shows what it uses now — "now: <provider>", with a "needs setup" warning when that provider needs setup (same status as the Providers list), or "now: default — <name>" / "now: default — none set" when nothing is chosen.
  - [x] AC4: Unticking a row removes this provider from it, with no further prompt. The row then reads "→ uses default: <name>", or "→ uses default: none set" when there's no default for the type, so a widget left without a provider is visible before saving. Choosing a _different_ provider happens on that provider's screen or in Dashboard Config.
  - [x] AC5: Shortcuts: tick all on a dashboard (its group header), and **Select all needing setup** (every row whose current provider needs setup).
  - [x] AC6: **Save — N changes** applies only the rows that changed:
    - **Widgets:** per dashboard, through `applyBulkProviderBindings` (both binding layers — widget-level `selectedProviders` and `workspace.selectedProviders` — so a stale value can't shadow the choice). Ticked → this provider; unticked → binding cleared (falls back to the default).
    - **Bots:** ticked → added to the bot's `mcpServers`; unticked → removed. The bot's tool selections for this provider (`allowedTools`) are kept on removal, so re-ticking restores them.
    - Each changed dashboard and bot is saved once.
  - [x] AC7: After saving, a summary: "Slack Dash Comms is now used by 11 widgets on 4 dashboards and 1 bot; removed from 2 widgets." If a dashboard or bot fails to save, it's named and the others are kept; nothing is half-written within one dashboard.
  - [x] AC8: Used by, the status dot and the "N providers need setup" count refresh after saving.
  - [x] AC9: Credential and WebSocket providers work the same way for widgets; the Bots group appears only for MCP providers (bots use MCP providers only — see the parked credential/websocket idea).

  **Out of scope for NAV-015:** copying settings between providers; deleting the old provider from the dialog (use Delete on its own detail); changing a type's default (stays the "Use as default for <type> widgets" checkbox).

  **Its Phase 5 plan and notes:**

  ### Phase 5: Choose where a provider is used (NAV-015)
  - **Plan (pure, tested):** `planProviderUse({ provider, workspaces, bots, picks })` → per-dashboard binding changes (for `applyBulkProviderBindings`) and per-bot `mcpServers` changes, from the rows' before/after ticks. Rows come from the same bindings the Used by section reads (`getAllProviderBindings`), filtered by provider type.
  - **Dialog:** `AppPages/ProviderUseDialog.js` — dash-react `Modal`, grouped checkbox list, "now:" / "→ uses default:" lines, the two shortcuts, Save — N changes.
  - **Save:** each changed dashboard through the existing workspace save path, each changed bot through the bot update path; per-item results feed the summary (AC7).
  - **Tests first:** plan (tick / untick / unchanged rows, page + sidebar layouts, both binding layers, bots keep `allowedTools`, only type-matching widgets); dialog render (start ticks, default line on untick, shortcuts, change count); save partial failure.
  - **Live:** in the dev app, move the user's Slack widgets from "Slack" to "Slack Dash Comms" and confirm they render; screenshots light and dark.

  **Implementation notes (NAV-015, 2026-10-08):**
  - `AppPages/providerUsePlan.js`: `providerUseModel` (rows: widgets of the provider's type per dashboard via `getAllProviderBindings`, "now" = explicit binding (layer 1 or 2) / type default / none, needs-setup from the page's `statusOf`; a widget using this provider only as the type default is **locked** — unticking would change nothing), `planProviderUse` (only changed rows; bots as `{ botId, add }`), `applyProviderUse` (`applyBulkProviderBindings` + `reconcileWorkspaceAfterLayoutChange` + `saveWorkspace` per dashboard; `mainApi.bots.save` per bot with only `mcpServers` changed; failures collected per item).
  - `AppPages/ProviderUseDialog.js`: dash-react `Modal` / `Checkbox` / `Button3`; the rows are worked out when the dialog opens. "Select all needing setup" also ticks widgets with no provider at all.
  - `ProvidersSection` opens it from **Choose where to use…** (ProviderDetail, next to Used by) and calls `onReloadWorkspaces` after saving — `loadWorkspaces` also refreshes open dashboard tabs, so an open dashboard can't later save its old binding back.
  - Bots: ticking adds this provider; it doesn't remove another provider of the same type the bot already has (shown as "also uses: …") — that's done from the other provider's dialog.
  - Verified live: 27 widgets on 11 dashboards moved from the broken "Slack" to "Slack Dash Comms" in one save; the old provider's Used by went to none; a moved widget connected (14 tools).

- **NAV-016 AC6, a lead's drafts (2026-10-19):** "…through its `actions`/`below` slots and a lead's drafts through `chatProps`. A lead's draft or a new bot keeps the bot form." Drafts were removed in consolidation Phase 2c-2; a lead now hands work to the Dash team.
- **Slice 3b, the New Widget install picker (2026-10-03):** "New Widget shows the existing install picker (Widget Builder, Discover, ZIP, folder) in the detail panel, then the result."
- **NAV-011 slice A, preview on click (2026-10-04):** "(and each widget row in the package detail a **Preview** button that opens it). It runs **on click** (Run preview → Reload / Stop): a live preview starts MCP servers and calls real APIs, like placing the widget on a dashboard."
