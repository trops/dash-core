# PRD: Lead Workspace — Talk to Each Team Through Its Lead

**Status:** In Progress (release 7: the team lead's panel, DASH-291; 7b: the lead in the right sidebar, 2026-12-11; 8: the Create window, 2026-12-15, screen map marks 64–76)
**Last Updated:** 2026-12-15
**Owner:** John Giatropoulos
**Location:** dash-core (framework feature; dash-electron hosts the notifications panel and picks up each release)
**Approved mockup:** https://claude.ai/artifact/LQogUdGVwvhr1w435jXkrS (page "CURRENT — Lead workspace", frames 1–37; release 6c frames 38–43; theme round frames 44–47; theme change round frames 48–52b; page "Make a bot or dashboard in Create", frames 1–18; page "Which model ran it", frames 1–4)
**Related PRDs:** [bot-teams.md](./bot-teams.md) (teams, leads), [app-navigation.md](./app-navigation.md) (Bots page, bot page), [bot-factory.md](./bot-factory.md) (bots, approvals)

---

## Executive Summary

A user talks to a **team of bots through its lead**, in one place: a large conversation workspace laid out like Claude Cowork — the lead switcher and that lead's conversations on the left, the conversation in the middle, and on the right **Outputs** (the plan, a built dashboard, a bot's results) and **Team in this conversation** (each bot's live line and its output). The Dash team gets its own **Dash Lead**; each dashboard keeps its lead. A bot on no dashboard is talked to directly. **Create** becomes a new conversation with the Dash Lead, its plan checklist moving into the right column. The right-edge robot rail becomes **one panel for every bot notification and approval**, and the **Bots page** becomes management only, organised by team.

## Problem Statement

After a week of iterating, talking to bots was still confusing (QA 2026-10-28):

- Clicking a Dash team role didn't open its conversation; a "To:" picker changed instead.
- Bots on a dashboard could each be chatted with, so a dashboard added one more conversation per bot, and the roles of the Dash team (Planner, Scout, Builder, Checker) had to be learned to use it.
- A plan jumped the user from the chat into a separate Create window.
- Approvals, plans and results were spread across the Bots panel, Create, the Bots page and each bot's page.

## Decisions (with the user, 2026-10-28)

1. A bot on a dashboard is talked to **only through that dashboard's team lead** — the liaison. _(2026-12-19, DASH-341: a bot on no dashboard has no conversation until it's added to a team; "chatted with directly" is gone.)_
2. The Dash team gets a **Dash Lead**; the Planner is a member, not the lead.
3. A lead is mostly a router, so it runs on a **fast model** by default (changeable per lead); the bots doing the work keep their own.
4. A conversation **always stays with the lead it was started with**. Asked to make something, a dashboard lead brings in the Dash team as a sub-agent group in the right column and relays the plan; the user approves to the same lead.
5. The workspace is a large modal (× to close, no back button). The **lead switcher** is at the top of the left column; switching swaps the whole workspace. Recents are per lead.
6. Approving is a **reply choice** under the lead's question ("Yes, build it" / "Change something"), never a button inside a card.
7. The right column shows each bot's **live line** (spinner + latest step) and its **outputs** you can open (Scout findings, Plan, Build log, Checker report; for custom bots: answer, results, actions taken, links, files, widget updates). It is **resizable** (drag the edge; Expand on an opened output).
8. Every "needs you" item **names the bot asking** ("Planner · Dash team").
9. The **notifications panel** (right-edge robot, on every screen): Needs you from every dashboard (tagged), quick answers inline (Allow/Deny/Reconnect/Retry), plans and questions open the right conversation, Activity (This dashboard / All), **Open conversation with** this dashboard's lead; it opens by itself when something new needs you. No lead button beside Edit.
10. The **Bots page** is management only, teams first: collapsed team rows with badges, Needs you on top, dashboards with no bots folded into one row; only leads and lone bots have Open conversation.
11. The dashboard's own Bots view **diagram stays** (for wiring); its chat tabs go, and the lead opens the workspace.

## User Stories (by release)

### Release 1 — leads can ask their bots (no new screens)

**LW-001: A dashboard lead asks one of its bots to run.**

- AC1: `team_ask_bot { bot, request }` runs a bot on the lead's own team with the request and returns its answer, fenced as untrusted data.
- AC2: Another dashboard's bot isn't found; a paused or busy bot isn't run, and the lead is told to say so.
- AC3: The bot runs as usual — its own tools, approvals, pause and budget — and its run records `via: lead:<leadId>` and keeps its own chat session (job slot).
- AC4: Counted with the lead's hand-offs per run; a run still going after 3 minutes (usually waiting on an approval) is reported as pending and finishes on its own.
- AC5: Lead instructions say to use it, pass the full request, and name which bot an answer came from; generated instructions upgrade, edited ones stay.

- AC6 (safety): a bot run this way always asks before anything that changes things (approvalPolicy "ask" for that run; tools the user chose to always allow stay allowed) — the request came through the lead, whose words team data can steer.
- AC7: a lead whose own run came from outside Dash (an MCP client, via "mcp") can't run its bots.
- AC8: stopping the lead stops the bots it is waiting on.

**LW-002: The Dash Lead.**

- AC1: A new Dash team role `dashlead` ("Dash Lead"), fast tier, no engine built-ins, never a dashboard lead (`role !== "lead"`).
- AC2: Tools: `ask_role` (planner, scout, builder, checker), `list_dashboards`, `list_providers`, `bot_results`, `bot_runs`. The Planner keeps `ask_role` (scout, builder, checker) until release 3 moves planning into the workspace.
- AC3: Hand-offs from the Dash Lead are answer-only, like the Planner's (no build or place tools).
- AC4: Until the workspace ships, the Dash Lead is reachable in the Dash team conversation's "To:" picker, and sends people to Create to build a plan.

### Release 2 — the workspace

Frames 1, 9–11, 16–19, 32, 34, 37. Conversation storage per lead (messages, hand-off steps, outputs); the switcher; Team in this conversation with live lines; outputs (answer, results, actions, links); Stop; approvals in the chat; resizable right column. Opened from the Bots page (leads, lone bots).

### Release 3 — making things in the workspace (Create folds in)

Frames 1–8, 13, 18, 30, 31, 33. Plan as an output; "Before it builds" with who-asks; build progress; live widget preview; before/after for changes; Try again / Leave it off / Reconnect; dashboard leads bring in the Dash team; Create opens a new Dash Lead conversation. Today's Create pieces are re-hosted, not rewritten.

### Release 4 — the notifications panel

Frames 22, 27–29.

### Release 5 — the Bots page, teams first

Frames 14, 15, 23–26.

- **Teams first:** the Dash team, each dashboard's team (its lead, then its bots), "Dashboards with no bots" folded into one group, and "On no dashboard" (also leads whose dashboard is gone). Teams start closed; the picked team and any that needs you start open. Team rows show "N bots · Lead" and "N need(s) you" / "N running".
- **Needs you on top** of the tree: what each bot wants and its team; a click opens that bot inside its team.
- **Search** ("Search bots and teams…") and **status** (All / Needs you / Running / Paused) open only the teams that match; the Team filter is gone.
- **A team** shows its overview: Open conversation (its lead), Open dashboard, what needs you ("Answer in the conversation ›"), and Bots on this team (How it runs, Status, This month). The Dash team's adds Dash team settings. "Dashboards with no bots" lists those dashboards.
- **A bot** is management only: Activity, Log, Spending, Settings. Leads and bots on no dashboard keep Open conversation; a team member says "You talk to this team through X". A Dash team role shows its Activity and the team's Settings.
- **Each run links to the conversation it came from:** a lead-asked run records `conversationId` (the asking conversation, via `askLead` → the lead's run entry → `team_ask_bot`), and Activity's Open conversation opens that exact one; older runs open the lead's conversations.
- **Fixed on the way:** `team_ask_bot` read the lead's run entry object as its `via`, so a lead asked from outside Dash (MCP) could still run its bots; now `leadRunInfo` reads `via`.

### Release 6 — finishing

Smaller windows (35–36), light theme, carrying existing Dash team questions into Dash Lead conversations, removing old chat entry points. Split in three (approved 2026-10-29):

- **6a — smaller windows and light theme.** Below 1100px wide (`NARROW_AT`) the left column folds to "☰ <lead>" (a drawer over the conversation that closes when a conversation or lead is picked), and Outputs becomes an "Outputs N" button that slides over the conversation, with a dot when something needs you (a waiting approval for this conversation's bots, a provider the build waits for, or a preview to look at). Its × closes the outputs; the window's × moves to the header. No resize handle or Expand while folded. Growing the window brings the columns back. The drawers open under the header (☰ and Outputs stay in reach and say they're open), take focus and give it back; clicking beside one or Escape closes it — Escape never closes the window then. While one is open the window's × waits. `WorkspaceSide` reports `{ count, needsYou }` (`onSummary`).
- **6b — one way to talk.** A bot's page has no Conversation tab anywhere (Manage › Bots, the bot page from a notification, a dashboard's Bots view): Activity first; a lead has Open conversation (a bot on no dashboard has none since DASH-341), a team member says it's talked to through its lead; an old "conversation" request opens Activity. The Dash team page has no chat: its Activity and Settings, and Open conversation opens the Dash Lead (`openDashTeam()` too); its modal opens on Settings. The Dash Lead's Recents include questions once asked of a Dash team role (`role:planner`, …), so nothing asked before is lost — follow-ups go to the Dash Lead (a host's recipient wins over the saved one on reopen), and earlier answers keep who gave them (`by`, else the saved recipient). Any `role:*` conversation request opens as the Dash Lead's. In a dashboard's Bots view only the lead has "Ask the lead" (its conversation); members' "Conversation" actions are gone, and the view opens bots on Activity. A member on a dashboard with no lead says how to give it one. Moved to 6c: the dock's Create panel, which the Create window still folds plans into. `BotContacts` (the old dock list) is no longer mounted anywhere; its removal is left for a cleanup.
- **6c — the last Create doors** (frames 38–42, approved 2026-10-29; New Theme, frame 43, is left for a later round). Four PRs:
  - **6c-1 — New buttons and registry dashboards (frames 41, 42).** New Widget, New Bot and New Dashboard on their pages, and the Widgets page's "Describe it to the Dash team", open a new Dash Lead conversation that says what's made ("Making: a widget — from the Widgets page"), with that kind's greeting and starters and no Start from (New Dashboard has it since 6c-4) (`dash:open-workspace` `making: { kind, from }`, `workspaceStart.makingStart`). The first question tells the Dash Lead what's being made (AskStep `prepareFirst`); the chat shows it as typed. New conversation starts an ordinary one. Start from › A dashboard from the registry lists the registry's public dashboards on the right (`RegistryOutput`: who publishes it, its widgets and bots, what it needs; Use this). Picking one reads its package and opens it as a plan in a new conversation, as Open as a plan does (`registrySeed`, through Create's `starterToPlan`): "Read Home", then the lead asks whether to set it up. Nothing is installed until Yes, build it. The registry out of reach, or a package that can't be read, says so.
  - **6c-2 — an empty cell (frames 38, 39).**
    - **The door:** an empty cell's Build with AI, on the grid and in the Edit panel, opens a conversation with that dashboard's lead, or with the Dash Lead when it has none (`dash:open-workspace` `cell: { workspaceId, gridItemId, cellNumber, pageId, scope, span }`, no key; LeadWorkspace finds the lead once the leads are in).
    - **The conversation:** "For: Kitchen Sink — the empty cell in row 2, column 1" (with its size when it spans), "What should go in this cell?", the lead's greeting and starters (`cellStart`).
      - Its `about` is saved with the conversation, cell included. The note tells the lead to plan exactly one widget for that cell and to tell the Planner so.
      - A reopened conversation is still about its cell.
    - **The plan** is for that dashboard and cell (`planForCell`):
      - The card reads "Plan · 1 added, in the cell you picked" and the choice is **Yes, add it**.
      - The opened plan reads "Only the cell you picked changes", then Now and After on that grid and page, with only that cell filled.
      - Its rows: "Weather — in the empty cell, row 2", then "Everything else — unchanged".
    - **The build** is the cell build (`buildKind` "cell", `{ cell: true }`; the plan goes without `dashboard` and `cell`, `cellBuildPlan`):
      - It installs or builds, checks, and shows the preview in the conversation ("…before it goes in the cell you picked").
      - Once it's done, the editor puts it in the cell as an unsaved change (`dash:place-widget-in-cell`, as Create did). It isn't blocked by the dashboard's unsaved edits.
      - It's put in once it's done as the chat says it: finished, with anything failed left off, or waiting only for a provider.
      - Only an empty cell is ever filled (`cellPlacement.cellProblem`), so trying again never replaces a widget.
      - The editor says whether it went in through LayoutBuilder's new `onPlaced`: `true`, or why not — "preview" (not being edited), "gone", "taken", "unknown-widget" or "failed". No answer within 8 seconds counts as "no-answer" (the dashboard, or its page, isn't open).
      - The lead says "Weather is in the cell you picked. Save Kitchen Sink to keep it." and offers **Put it in again**, for edits that were cancelled. Otherwise it says why, and offers **Put it in the cell** where it can still go in.
      - A finished build that is reopened isn't put in again by itself; it offers Put it in the cell.
    - **A plan that doesn't fit one cell** (more widgets, a bot, a theme): the card says "Plan · doesn't fit one cell" and the opened plan lists each piece. It's checked as the cell build will check it (`validatePlan` with `cell`), so instead of Yes, add it there's **Ask the Planner to fix it**.
    - **Not done:** with no lead, the dashboard's name comes from the saved dashboard, which loads after the window opens. A question sent in that moment saves "Your dashboard" in its "For:" line.
  - **6c-3 — Change with AI (frame 40).**
    - **The doors:** every Change with AI door (the widget's ⋮ menu, the Edit panel and Ask AI, the error box, the Widgets page) opens a conversation about that widget instead of Create › Change. One event (`dash:edit-widget-with-ai`) sends `dash:open-workspace`'s `widget`. A widget on a dashboard is talked over with that dashboard's lead, or the Dash Lead when it has none. From the Widgets page, it's the Dash Lead.
    - **Which widget it is** is worked out as Create › Change did (`useWidgetTarget`): its component and package, its name, and the dashboards it's on.
      - The change goes in place ("update") when it's the user's own widget, from a package that can change in place. Otherwise it's saved as a new widget ("new").
      - A widget that isn't installed any more says so.
    - **The conversation:** "Changing: Weather — on Kitchen Sink", "What should change in Weather?", and the lead's greeting, which says where the change goes. From the error box, its one starter is "Fix the error so it works again".
      - The note tells the lead to read the widget, and to plan only that widget. On a dashboard, a change to only its settings is one piece with source **"settings"** and the settings that change. Otherwise the piece is source "update" (in place) or "new" (taking that copy's place).
      - What it's about is saved with the conversation (`about.widget`), with its settings now and their names.
    - **The plan** says which widget (`planForWidget` → `widgetChange`):
      - The card reads "Weather — changes", "Plan · 2 settings change" or "Plan · a change to what it does", and the button is **Yes, change it**.
      - The opened plan lists each setting as "Units — f → c" (a setting), then "Place and size — unchanged". A code change instead lists "What it does — the Builder changes it", then in place (where it's used) or a new widget (taking this copy's place).
      - A plan that's more than that widget says so, and is checked as its build will be, so instead of Yes there's **Ask the Planner to fix it**.
    - **A settings change** (new in this release; `teamPlan` source "settings", context `settings`; `planBuild` `opts.settings`, one "settings" step; `botController._planSetWidgetSettings`):
      - It sets only the settings the widget has on that item of its dashboard, as saved (`setWidgetPrefs`), and saves it. Nothing is built and no AI runs.
      - Unsaved edits on that dashboard come first.
      - The lead says "Weather's settings are changed on Kitchen Sink: Units and Forecast. Only this copy changed."
    - **A change to what it does** is Create's edit build (`opts.edit`): the Builder, the Checker, and the preview in the conversation ("…before Weather changes everywhere it's used" or "…before it's saved as a new widget").
      - Once it's done here: in place, `dash:widget-changed` and `dash:widgets-updated` ("Weather is updated — everywhere it's used shows the change").
      - A new widget made from one on a dashboard goes into that one's place through the editor (`dash:swap-widget-in-cell` with `onPlaced`, now answered by LayoutBuilder; only while editing). The lead says "Weather Hourly is in Weather's place on Kitchen Sink. Save Kitchen Sink to keep it." Otherwise it says why, and offers **Put it in its place**.
      - From the Widgets page, a new widget goes in your widgets.
    - **Review fixes:**
      - A settings change writes one copy only: that page's item (and the top-level mirror when it's the page shown), or the pinned sidebar's (`placeWidget.setItemPrefs`). It also matches a dashboard saved with the bare component name.
      - Only settings the widget has, with plain values (text up to 2,000 characters, a number, on/off), are set. Nothing is set when its settings can't be read. The plan flags a setting it doesn't have.
      - A settings change from the Widgets page doesn't fit, and asks the Planner to fix it.
      - A setting that looks like a key, token or password keeps its value out of the note and the saved conversation.
      - A choice setting shows its label.
      - When a change can go either way, the plan has a Switch, "Change Weather everywhere it's used". Off, it's saved as a new widget.
      - Signed out, with a widget the user may have published: "Sign in to change it in place", then the widget is worked out again.
      - **Edit the code yourself** (the Widget Builder by hand) is on the start of the conversation.
      - A widget with no settings isn't promised a settings change.
    - **Not done:** Create's code diff of the change (the preview runs it), and the Scout's "what it does now" card (the lead reads the widget).
  - **6c-4 — the Create window and the dock's Create panel removed.**
    - **Gone:** `CreateModal` and the screens only it used (plan, build, Scout, Change, Auto type, plan menu, starter cards, unfinished plans, plan sketch and preview, the bot form helpers, team context). Also gone: `CreateDockPanel` and its exports (`CreateDockPanel`, `openCreate`, `foldCreate`), and DashboardStage's `dash:open-create` listener and handlers.
    - **Kept and moved:** the Build log's Remove summary and Try the bots (`LeadWorkspace/BuildParts.js`), the unsaved-edits check (`LeadWorkspace/dirtyDashboard.js`), and `withoutPlan` (`askThread`). `themeFromPrompt` is kept for the theme round.
    - **The Create window's no-AI starts:** a blank dashboard and a dashboard file are on the conversation's Start from ("A blank dashboard", "A dashboard file"), and New Dashboard shows Start from too. DashboardStage's `handleStartWithoutAi` does them. Registry dashboards were already there (6c-1). Widget installs, the Widget Builder by hand, and themes are on the Widgets and Themes pages.
    - **A lead's hand-off from before release 3c** ("Plan this with the Dash team", `planWithDashTeam`): it opens a new Dash Lead conversation with the request, and the lead's note, in its reply box (`dash:open-workspace` `draft`). A bot is what's being made. The Widget Builder's "Ask the Dash team" does the same (dash-electron).
    - **Review fixes:**
      - The hand-off says which dashboard it's for.
      - The Planner points a new theme at Themes › New Theme; the text before is in its history.
      - User-facing text no longer names Create.
      - The Build-log parts are tested.
      - The no-AI starts nothing sends any more are gone (`handleStartWithoutAi` keeps blank and file; `createRouting` keeps `draftAge`).
      - New Dashboard's Start from leaves out Edit a widget.
    - **Unfinished Create plans (follow-up, 2026-10-30):**
      - The Dash Lead's Recents list the plans started in the Create window and never finished, tagged "From Create" with what became of them: a draft, or a build that stopped, was interrupted, had problems, or waits for a connection or a look. Built and removed ones are done (`isUnfinishedCreatePlan`, `questionThreads` `fromCreate`).
      - Opening one carries it on as a Dash Lead conversation (`saveCreateRecent` `carryFrom` → `CreateRecent.carryOver`): what was said, the plan on the right, and its build with its own choices (Try again, Leave it off, Carry on building). The build record moves to the new conversation, and the old entry goes once that's saved. Not while it's still building.
      - **Review fixes:**
        - The carry is one write (`carryOver`), and the plan's memory (what the team noted) moves with it.
        - One closed before it was planned carries what was asked, and offers to plan it.
        - A failed carry says why, even with another conversation open.
        - A second click doesn't carry it twice.
        - The carried plan keeps its date, so it isn't news in the notifications panel.
        - **A build nothing runs any more** (saved before a restart, or carried from Create): `getPlanBuild` says `restored`, and where its own controls can't run — Try again, Looks good, a provider connected — the chat offers **Carry on building**. This also fixes it for workspace builds after a restart.
    - **Not carried over:** theme from a description (made by the Dash team since the theme round, below), the starters gallery (the registry list covers it), and the bot form for a bot on no dashboard (a dashboard's Bots view › Add bot has it).

### Theme round — themes made through the Dash team (approved 2026-10-30, frames 44–47)

Decided with the user: a new theme is a plan, like everything else the Dash team makes — not a one-shot. Changing a theme the user has is left for later. The theme editor stays for small changes by hand.

- **The Themes page's New Theme** keeps its five ways (Marketplace, Presets, Colors, Random, Website) and gets a first card, **Describe it**, which closes the window and opens a Dash Lead conversation "Making: a theme — from the Themes page" with its own greeting and starters (frame 44). A theme can also be asked for in any Dash Lead conversation, or of a dashboard's lead for that dashboard.
- **The plan** (frame 45): the Planner plans a theme piece `{"kind": "theme", "source": "new", "name", "colors": {primary, secondary, tertiary, neutral}}` (#rrggbb each, a name the user doesn't have). On the right: its colors and how it looks, dark and light — the same theme Dash's generator will save. Card "Autumn — theme · Plan · 1 new theme"; **Yes, make it**. Nothing is saved before.
- **On a dashboard you have** (frame 46): a dashboard's lead brings in the Dash team for a new theme too. The plan makes the theme and applies it — one yes; the theme it had stays in the user's themes.
- **Made** (frame 47): "Autumn is in your themes", with **Open in the theme editor** for small changes by hand.
- **Acceptance criteria:**
  - [x] A theme-only plan has one build step and no dashboard; a dashboard plan makes the theme, then applies the one it made by its id.
  - [x] A plan's new theme with bad colors, or a name the user already has, is refused with what's wrong.
  - [x] The saved theme appears on the Themes page without a restart.
  - [x] Open in the theme editor opens the saved theme there.

### Theme change round — changing a theme you have (approved 2026-10-30, frames 48–52b)

Decided with the user: **your own theme** changes in place and can be published — an update keeps it public or private as it is, and one never published lets you choose. **A theme downloaded from the registry is never changed** (you aren't its owner): the change is saved as a remix that credits its author, like other remixes, and can be published only when the author allows remixes.

- **Doors:** the Themes page's **Change with AI** on a theme opens a Dash Lead conversation "Changing: Dusk — your theme" (or "— a theme by @alexr"); any Dash Lead conversation; a dashboard's lead, for the theme that dashboard has.
- **The plan** (frames 49–50): Now / After in dark and light; each color "Primary — slate blue → rust" or "· unchanged"; where it's used; "Your changes from the theme editor stay". A downloaded theme: "Dusk is by @alexr — your change is saved as a remix that credits them", Yes, make the remix. The remix goes on every dashboard that used the original, in its place (the app's theme is the user's to switch — the reply says so); Remove puts the original back there.
- **Built** (frames 51–52b): "Dusk is changed — the app and 2 dashboards show it", and when it's published, that the registry has the old version until **Publish the update**; never published: **Publish it…**; a remix: **Publish your remix…**, or — the author doesn't allow it — "it stays yours to use". **Open in the theme editor** in each.
- **Acceptance criteria:**
  - [x] Your theme's colors change in place; its editor changes, id and registry record stay; everything using it shows the change.
  - [x] A downloaded theme is untouched; the remix has `remixedFrom` and no registry record.
  - [x] Publish the update opens with the theme's current visibility.
  - [x] Remove puts a changed theme's old colors back.

- Release 3 re-hosts about 4,000 lines of Create; keep its pieces (provider connect, approvals, build recovery) intact.
- Each hand-off adds a fast-model call; shown in the conversation's usage.
- A lead's ask can meet a member's scheduled run — one run per bot still applies; the lead reports "busy".
- A long wait on an approval inside a lead's tool call: capped at 3 minutes, then reported as pending.

## Implementation Notes

### Release 1 (2026-10-28)

- `electron/bots/teamTools.js`: `team_ask_bot` (deps.askBot).
- `electron/bots/leadAsk.js`: `askTeamBot` (via `lead:<id>`, approvalPolicy "ask", outside callers refused, 3-minute wait). `electron/controller/botController.js`: `_leadAskBot` (HandoffCap, `_runVia`, `_leadAsked` for stop).
- `electron/bots/teamLeads.js`: `ASK_BOTS` sentence prepended to the lead's action text; the previous action kept in `LEAD_ACTION_HISTORY`.
- `electron/bots/dashTeam.js`: `dashlead` role (appended to `ROLES`). `electron/bots/roleTools.js`: `ASK_TARGETS`, Dash Lead tools.
- `src/Components/Bots/DashTeamPage.js`, `src/Components/Create/AskStep.js`: the Dash Lead in the "To:" picker, asked with the words as typed.
- Leads already defaulted to the fast tier (`_resolveRunProfile`).

### Release 2 (2026-10-29)

- `src/Components/LeadWorkspace/`: `LeadWorkspace` (the window: switcher, per-lead Recents, conversation, resizable right column; loading and missing-lead states), `WorkspaceSide` (Needs you, Outputs, Team in this conversation with live lines; a lone bot's runs), `HandoffStep` + `handoffSteps.js` (steps from the lead's stream; per-question ids; stopped when the run ends without an answer), `workspaceContacts.js`.
- Opened by the `dash:open-workspace` event (`{ key: "role:dashlead" | "lead:<id>" | "bot:<id>" }`), hosted in `DashboardStage`; "Open conversation" on a lead's or lone bot's page, "Talk to the Dash Lead" on the Dash team page (both ask about unsaved edits first).
- `AskStep`: hand-off steps, Stop (only that lead or role, and what it asked — `botController` tracks `_askRole` runs for stop too), `onMessagesChange`, `approvalBots`, `hideTo`; a reopened thread picks up a newer saved copy.
- `createRecent` summaries carry `with` ("lead:<id>" | "role:<role>") for per-lead Recents.
- Approvals show in the chat and in the right column's Needs you, as in the approved mockup (frame 34).
- Not yet: a member's full run (actions, links, files) as an output — release 3 with the plan outputs; bots are matched to steps by name.

### Release 3a — the plan in the conversation (2026-10-29)

- The Planner's plan rides on its hand-off step (`handoffSteps.withResult` keeps `plan`, shows its words without the JSON). The latest one is the conversation's plan (`workspacePlan.js`); `useWorkspacePlan` holds it with the user's changes (remove, Swap, a provider picked) and Before it builds, saved with the conversation as `conversation.workspacePlan` (Recents tag it "Plan" — `createRecent` `planned`).
- In the chat (`PlanViews.js`): the plan's card under the Planner's step (opens it on the right); under the lead's answer, the Planner's questions as taps or **Yes, build it** / **Change something** (the reply box). A typed reply takes the plan as it stands and the changes along (`withPlanContext`), so a change reaches the Planner whole.
- On the right: the plan as an output (`PlanOutput`: pieces with Swap / remove, sketch, what to expect) and **Before it builds** (Create's checklist and dialogs; each item says "Planner · Dash team"); the Planner's row opens the plan.
- Shared with Create: the plan's pieces, checklist rows and What to expect moved to `Create/PlanParts.js` (CreatePlanStep uses them; its tests unchanged).
- The Dash Lead's instructions: the plan shows beside its answer with Yes, build it — summarise and ask, don't repeat it; changes go back to the Planner with the plan. Release 1's text is in its history, so a generated Dash Lead upgrades.
- Until 3b: **Yes, build it** opens Create's build with the plan, what's already done (`seed.checks`) and the user's words (`seed.messages`); the workspace closes so one window shows at a time. The conversation remembers it was sent (`workspacePlan.sent`, saved at once): reopened, it says "Sent to Create to build" instead of offering it again.
- Review fixes: while the lead is still answering the plan can't be changed (a new one may come — `stillAnswering`); the plan on the right has its own Yes, build it, so a chat ending on "Stopped." or an unrelated answer doesn't strand it; the choices show only under the answer to the same question as the plan; a plan that arrives after the window closed keeps what was done before building; the Planner's questions say who asks; a broken plan is described in plain words and its problems go to the lead unseen; the last change is saved when the window closes; step ids stay unique across reopens.

### Release 3a — matching the mockup (2026-10-29)

A screenshot-to-mockup check after merging found the workspace off the approved frames; fixed:

- The switcher's list scrolls inside the window, each lead with its avatar and the current one ticked; under the name at the top, its dashboard and how many bots ("Life HQ · 1 bot", "Dash team · 4 bots"; `workspaceContacts` `line`), and in the menu its dashboard and who's on the team ("Life HQ · Team: Email Reader"; `menuLine`). Changed 2026-11-09: a bot's name alone under the lead read like the lead's job.
- A new Dash Lead conversation (frame 13): the mockup's words and starters (outlined), a New conversation row in Recents, and **Start from** on the right — Describe it (the box), a dashboard from the registry (Create's starters until release 6), copy a dashboard (the Dashboards page) and edit a widget (the Widgets page), via `onOpenPage`.
- The right column in the mockup's order: Outputs, Before it builds (a warn-bordered box, a row per item with its mark, who asks and its action — `PlanChecklistRows rows`), approvals, output cards (icon tile and kind — `OutputCard`), a divider, the team (Scout, Planner, Builder, Checker; ready / done / waiting with each role's line; Findings ›, Plan › in the link colour), and Providers.
- The opened plan is read only (frame 6): a line ("2 widgets · uses Home Assistant") and a row per widget or bot with a warning row per provider to connect; changes are asked for in the chat. An earlier plan keeps its card in the chat and opens read only.
- Change something is a bordered button; Expand is "⇤ Expand"; expanded, the column takes half the window, and is never narrower than the width the user dragged it to; the close is a plain ×; the reply box says "Reply" with no hint line.
- Left as they are: the lead's reply keeps dash-react's ChatMessage box, the composer keeps its Ask button and the drag edge has no grip (dash-react primitives).
- A second check found: the cards' fill and tile, the link colour (Aurora role classes), the Planner's line ("drafted a plan — 2 widgets", not its first words), the Scout "not needed" when the plan came without it, hollow ○ for what's still to do, and the chat now follows its newest message (AskStep) so the reply choices are never below the fold.

### Release 3b — building in the conversation (2026-10-29)

Frames 3, 4, 7, 8, 31, 33.

- **Yes, build it** builds the plan in the conversation; the workspace stays open. What's left to review (installs, the Planner's approvals) opens first, one window at a time, as in Create (`BuildWalk`). A provider still to connect doesn't hold it up: what needs it waits, and it shows under **Needs you** with Connect (`BuildNeedsYou`). Once it's connected, here or anywhere, the waiting steps carry on by themselves.
- Which build a plan gets (`workspaceBuild.buildKind`): one new widget and nothing else is built like Create's widget on its own (`cell` + `standalone`) and waits on its live preview (frame 31: Looks good in the chat, or the preview on the right with Change something); one bot alone is a bot build; anything else builds a dashboard. A dashboard build doesn't stop for previews (decided for release 3).
- The build is the main process's plan build, kept on the conversation (`recentId`), so a reopened conversation, or one opened after a restart, picks it up. The conversation keeps its builds in `workspacePlan.builds` (`{ buildId, stepId, at, kind, leftOff }`): each shows after the message it started from, and earlier ones (a plan changed since) stay as they ended. A changed plan's build reuses what the earlier one made (`resumeFrom`), or starts fresh when it can't.
- In the chat (`BuildInChat`): "Yes, build it", the build's step line, its card (the dashboard, the widget or the bot), and the Dash Lead's words, written from the build's state, with no AI call per update. The reply choices:
  - Open <dashboard> when it's built;
  - Try again / Let the Builder fix it / Leave it off when a step fails (frame 33);
  - Looks good / Change something at a preview;
  - Carry on building when it stopped or the app closed mid-build.

  **Leave it off** is the conversation's own: the failed piece, and what was skipped because of it, count as left off, and the build reads as built ("Built · Camera strip left off").

- While it builds, the reply box says what's going on ("The team is working · the Builder is building 2 widgets"), and its Stop stops the build (AskStep `working`; `follow` keeps the chat on the newest step).
- On the right:
  - the plan's line follows the build ("Building · 3 of 7 done", "4 of 7 done · 1 failed", "Built");
  - the built dashboard is an output;
  - the Builder and Checker follow the build: working with their live line, failed with why, done with their tokens. Build log › opens a time and a line per step, then the new bots to try (Create's `TryBots`) and Remove what was built. Report › opens the Check report.
  - Before it builds goes once it builds; Providers says connected only when a provider really is (a skipped connect isn't).
- Shared with Create: the build subscription and its actions (`usePlanBuild`, now used by CreateBuildingStep too), Try the bots (`TryBots`), the unsaved-edits check (`dirtyDashboardId`).
- Recents tag a conversation by its build ("Building", "Built", "Built, with problems"…): `createRecent` `built`.
- The Dash Lead's instructions: it says the plan changed only when the Planner's answer has a new plan in it, and that a yes builds right there. 3a's text is kept in its history, so a generated Dash Lead upgrades.
- Seen live and in review, fixed: "Checker checked it" for one widget; the Build log in words (no draft or package ids); the Check report's first sentence only; the Planner's step says "drafted a plan"; the Checker "stopped" (and no Report ›) when a build stops before it checks; at a preview the Builder is "waiting for you" with Preview › (frame 31); the Builder's live line skips its memory notes; an opened output keeps ← Outputs and Expand in place and starts at its top; Yes, build it can't start two builds ("Starting the build…"); a build that started as the user switched conversation isn't added to the new one; each build keeps how it ended (`last`), so an earlier build still shows after a restart; a waiting provider resumes the build once per change in what's connected (never in a loop, and only for real provider types); after Remove what was built, **Build it again**; stopped before anything was built, "Start it again"; Recents count what was left off as built, and say Removed.
- Found live, not 3b: an AI-built widget that throws when it renders passes the Checker, and its preview stays on "Preview ready." with no error (CellPreview / the preview host — Create's widget preview too); the Planner, asked by the Dash Lead, says it can't use its memory tools.
- Not in 3b: the Bots' own rows during a build (a bot waiting for a provider shows under Needs you, not as a team row), and the mockup's per-piece counts ("2 of 5"), which count steps instead.

### Release 3c — leads bring in the Dash team; Create opens here; changes before and after (2026-10-29)

Frames 13, 18, 30.

- **A dashboard's lead brings in the Dash team** in its own conversation (frame 18):
  - It has a new team tool, `team_ask_dash_team` (the Planner or the Scout). botController `_leadAskDashTeam` asks the role through `_askRole`: the role only answers, and the call counts with the lead's other hand-offs. The lead's dashboard goes with the request, so the plan goes on it (`plan.dashboard`), and stopping the lead stops the role (`_leadAsked`).
  - The lead's instructions say to bring the team in, not to end with a `<handoff>` for Create. The release 1 text is kept in its history, so generated leads upgrade; old conversations keep their button.
  - The step reads "Brought in the Dash team · asked the Planner" (`handoffSteps`, `dashTeam`).
  - On the right, under the lead's own bots (now "not needed" for that plan), a group "Dash team · brought in by Kitchen Sink Lead" with the Scout, Planner, Builder and Checker indented.
  - The plan, Yes, build it and the build are 3a's and 3b's, and stay in the lead's conversation and Recents.
- **Making something starts a new Dash Lead conversation** (frame 13): the sidebar's Create, the rail's +, New Dashboard (the empty screen and the palette) and ⌘N / Ctrl+N (`openDashLead`).
  - **Open as a plan**, from the Dash team's chats on the Bots page and a bot's page, carries the plan on as a new Dash Lead conversation (`dash:open-workspace` with a `seed`; `workspacePlan.seedConversation`: the user's words, the Planner's answers as steps, the last one bringing the plan, and the lead asking whether to build).
  - An empty cell, Change with AI, the pages' own New buttons and Start from's registry dashboards still open Create, until release 6.
- **A plan for a dashboard the user has shows what changes** (frame 30, additions only for now):
  - **The opened plan:** "Planner · the changes", "Kitchen Sink — changes", "Nothing changes until you say yes"; then the dashboard's grid **Now** and **After** (`planChanges`, read through `useDashboard`), with each addition in the next free cell of the page it shows, or a new row when the grid is full, as the build places it. Then a row per addition and one for what's unchanged.
  - **The plan card** reads "Plan · 1 added · on Kitchen Sink", and the choices say **Yes, make the changes**.
- **Fixed after live testing and review:**
  - The Planner's plan for a lead always goes on the lead's dashboard: one that leaves `dashboard` out gets it (`leadAsk.withPlanDashboard`).
  - Stop reaches only a role the lead really started.
  - The group lists only the roles in it (asked, building, or the Builder waiting for the yes), matched by their Dash team steps; the Planner's link says **Changes ›**, and the chat's card "Kitchen Sink — changes".
  - The grids keep spanned cells in place, and treat a cell as empty exactly as the build does.
  - A change that fills no cell (a new bot, a theme) has its rows and no grids, and its card says what it makes.
  - Once it's built, the plan shows no before and after (the dashboard has it now).
  - The grids say "added" and "empty cell" to screen readers.
  - A plan from Open as a plan that can't be saved says so.
  - The dock's **Make something new…** starts a Dash Lead conversation too.
  - Leads don't name the button to press.
- **A choice made here:** frame 18 shows a new widget on a lead's dashboard as a plain plan, and frame 30 shows a change with before and after. Every plan for a dashboard the user has gets the before and after, the approved release 3 default.

### Release 4 — the bot notifications panel (2026-10-29)

Frames 22, 27–29.

- **The right rail's robot opens one panel for every dashboard** (`Bots/BotNotifications/BotNotificationsPanel`, hosted by dash-electron's `AssistantDock` in place of the old bot list):
  - The header is the shown dashboard's lead, with **Open conversation with <lead>**. Off a dashboard, it reads "Bot notifications".
  - **Needs you · N** (`needsYou.js`), newest first. Each item says which bot is asking and which dashboard it's on (tagged when it isn't the shown one), when, and NEW since the user last looked:
    - **Approvals:** Allow once / Deny.
    - **A bot whose latest run failed** in the last 7 days (not leads, not the Dash team, not while it runs again): **Retry**, or **Reconnect**, which opens the Providers page on its provider when it has one (a connection problem, read from the error as Bots does).
    - **A plan waiting for a yes** (a conversation with a plan and no build, in the last 7 days): **Review in conversation** opens that conversation (`dash:open-workspace` with `recentId`). It says which conversation.

    Details opens the lead's conversation, or a lone bot's page.

  - **Activity** (`activityLog.js`): a line per run, from this dashboard by default or **All**, each tagged; a lead's run opens its conversation.
  - **Nothing pending:** "Nothing needs you right now."

- **The panel opens by itself** when something new needs the user (not while editing a dashboard, never in a popout). The rail's robot shows a dot while anything does.
- **Small doors:** `dash:open-page` (`{ page: "providers", providerName? }` | `{ page: "bots" }`) for the panel; the workspace opens on a conversation (`request.recentId`).
- **Unchanged:** OS notifications; clicking one opens the panel, and the bot's conversation or page.
- **Fixed after live testing and review:**
  - It opens by itself only for what arrives after the dock mounted (not as its lists load, nor after leaving Edit).
  - A bot running again isn't listed as failed (`listRunning`'s ids).
  - A plan's time is when it came in (`workspacePlan.madeAt`, Recent's `plannedAt`), not the conversation's last change, and its title is the plan's name (`planName`).
  - Approvals say what the bot wants to do; "Reconnect Gmail" when the provider is known.
  - Failure text drops the engine's wrapper and is kept short; a failed bot's Details opens its page.
  - Under All, only other dashboards are tagged.
  - One Dash team read instead of a second set of every list; NEW is a pill; the footer is a link; `dash:open-page` is subscribed once.

### Theme round (2026-10-30)

- **Plan piece** (`teamPlan`, both copies): `kind "theme"`, `source "new"`, `colors` — four #rrggbb values; its name mustn't be one of the user's themes (`context.themes`, any case). A new theme isn't something built, so it needs no checks.
- **Build** (`planBuild`): a `maketheme` step (`deps.makeTheme({ name, colors })`). Theme only: that one step, no dashboard. On a dashboard: dashboard → maketheme → theme, and the theme step applies `state.madeTheme.key`, so a same-named theme can't be picked instead. Remove puts the old theme back; the made theme stays in the user's themes.
- **Controller** (`botController._planMakeTheme`): Dash's `generateCustomTheme` (pure JS, main-process safe) makes dark and light; saved with `themeController.saveThemeForApplication` under `theme-<time>`, like the wizard. It broadcasts `themes:changed`; `ThemeWrapper` reloads its themes.
- **Instructions:** the Planner's `NEW_THEMES` (the old Create theme maker's color rules); dashboard leads bring in the Dash team for "a new theme for it". Earlier texts are in their history.
- **Workspace:** `isThemeOnly` / `newTheme` / `themeColorRows` (`workspacePlan`), `ThemeLooks` (`PlanViews`, with `ThemePreview compact`), build kind `"theme"` with choices `"theme"`, and `onOpenThemeEditor` → DashboardStage's `handleOpenThemeManager(key)`.
- **Wizard:** `ThemeNewChooser onDescribe`; `makingStart({ kind: "theme", from: "themes" })`.
- **Mockup follow-up:** the Planner names each color (`colorNames`, rows read "Primary — rust", the hex when there is none); Describe it is bordered in the theme's primary color; a dashboard change names the theme it replaces ("Kitchen Sink's theme — Dusk → Autumn", from the app's saved themes).
- **Later:** changing a saved theme through the team; `themeFromPrompt` and DashboardStage's `themeInitial` are no longer reached.

### Theme change round (2026-10-30)

- **Plan piece:** `{"kind": "theme", "source": "update", "name", "colors", "colorNames", "colorNamesNow"}` — validated in both `teamPlan` copies against every saved theme (`savedThemes`, so a theme this conversation made can be changed).
- **Build:** a `changetheme` step (`deps.changeTheme`, retryable). A plan that only changes a theme is that one step even when it names a dashboard — the change, or the remix, reaches everywhere the theme is used; with other pieces on a dashboard it runs dashboard → changetheme → theme. `builtSummary.changedTheme` lets Remove put the old colors back, or the original back on the dashboards a remix replaced (`_planRestoreTheme`); a rebuild in the same conversation keeps the first colors (`_planPrevious`).
- **Controller** (`_planChangeTheme`): whose it is from `src/utils/themeStanding.js` (shared with the app; `themeOrigin`, `themePublished`). Yours: the four colors replaced, everything else kept; `published` with the registry's visibility (`getPackageInfo`). Downloaded: a copy named "Dusk (remix)" with `remixedFrom`, no `registryRef`/`_registryMeta`, `allowRemix` from the registry; the same conversation changes the same remix (`madeIn`). Both report `usedBy` (the app's theme, dashboards).
- **Planner:** `list_themes` gives each theme's colors as hex, whose it is and where it's used; `NEW_THEMES` explains changes; dashboard leads bring in the team "for a new theme for it or a change to the one it has". Earlier texts are in history.
- **Workspace:** `themeChange` / `isThemeChangeOnly` / `changeStanding` / `themeChangeRows` (`workspacePlan`), `ThemeLooks was` (Now / After), `useThemeUse`, build kind `"themechange"` with choices `"themechange"`, `onPublishTheme` → DashboardStage's `PublishThemeModal initialVisibility`.
- **Door:** `makingStart({ kind: "themechange", theme, by })`; ThemesPage's Change with AI.
- **Leftovers (approved 2026-10-30, frames 53–54):**
  - A theme installed from the user's own registry scope is theirs (`isOwnPackage`; the main process reads the stored username, the app `useRegistryUsername`): changed in place, Publish the update, and the Themes page's Publish… for it. Signed out, it's treated as downloaded (a remix).
  - The Publish window (Themes page or the conversation) asks `getThemePublishPreview` for a published theme's version and visibility, starts there and says so ("Published as v1.2.0 · private — This update is v1.2.1…"); private when the registry can't be asked.
  - A remix made while the app uses the original offers **Use the remix for the app**; the app's theme changes only when it's clicked (`changeCurrentTheme`). Remove leaves the app's theme as it is.

### Plan → build: always a next step (2026-10-31, approved mockups "Plan → build: always a next step", frames 1–8)

**Why:** a new Halloween theme got stuck. The Planner asked "on a dashboard, or just saved?". The user answered "Just save the theme", but the Dash Lead (Haiku) never passed that answer to the Planner, so the plan kept its question and **Yes never appeared**. A typed "yes build it" made the Lead ask the Builder, which can't save themes. Whether you moved on depended on a model choosing the right route.

- **The app routes, not the model.** Answers to the plan's questions go **straight to the Planner** from the app (`AskStep.askPlanner`, via `runTeamRole("planner", …)`), with the plan and the user's first words. This covers taps on the card or in the chat, "Or say it your way", and any reply typed while a question is open. The step is shown and saved like a lead's hand-off (`direct: true`), and its plan becomes the conversation's plan. The Lead isn't asked.
- **The plan card always shows the next step** (`planNext` → `PlanNext` in Outputs):
  - question: the question, its options, your own words, and **Decide for me and finish the plan**;
  - waiting: "finishing the plan…" and Stop;
  - ready: Yes;
  - nothing new came back (no plan, failed, paused or stopped): **Decide for me / Ask again / Start the plan over**;
  - gaps: Ask the Planner to fix it (direct);
  - building and built: the build's own choices (`BuildNext` shares `BuildChoices`: Try again, Leave it off, Looks good, Open…; a new theme adds **Use it for the app**).
  - The card is outlined whenever it waits on you.
- **A typed plain "yes"** (`isPlainYes`: "yes", "yes build it", "go ahead"…) builds a ready plan. "yes but purple" goes to the Lead.
- **An answer that made nothing** ("I haven't created anything…", `didNothing`) stays in the chat but isn't an output.
- **Prompts:**
  - The Lead sends answers to the Planner and can never ask the Builder to build a plan.
  - A new theme doesn't ask where it goes unless a dashboard was mentioned.
  - A reply typed while the plan asks carries "This answers the Planner's questions".
  - Earlier texts are kept in history, so saved Leads and Planners upgrade.
- **Tests:**
  - `planFlow.test.js` plays whole conversations against a scripted team at `window.mainApi`, with the real workspace and AskStep. It covers the Halloween path end to end, typed answers, Decide for me, no new plan → Ask again, Planner paused, Start over, several questions, typed yes vs "yes but…", a failed step → Try again, the Lead asking the Builder, the Lead answering without the Planner, Stop mid-answer, reopening a conversation saved stuck, and a plan that needs a provider.
  - Every scenario checks that the card has a button.
  - `planNext.test.js` covers the pure parts.
- **Review and live-check fixes:**
  - A conversation reopened while the app's hand-off runs picks up its answer (`directRuns`). After a restart, the hand-off is marked stopped, so it never spins.
  - Plan edits are taken only once the Planner is actually asked.
  - Stop on the card stops only the Planner.
  - The "nothing new" state keeps Yes when the plan can still be built.
  - `didNothing` keeps answers that made something after all ("…but I added…").
  - A bare "ok" or "sure" doesn't build.
  - **The card waits while the Lead is still writing** (`onBusyChange`). The live run showed the Planner's plan arriving before the Lead finished, so the card offered taps that couldn't go through.

### Create — one place to start (2026-10-31, approved mockups "Create — one place to start", frames 1–3)

The examples in the middle and "Start from" under **Outputs** on the right felt like two separate things. "Outputs" was also wrong before anything was made, and "Describe it" just pointed back at the box.

- **In the middle:**
  - **What the team can make**, one card each: A dashboard, A widget, A bot, A theme, A change. Each card has a hint and an example. Clicking a card puts its example in the box to change before asking; it isn't sent (`MAKE_KINDS`).
  - Below that, **Or start from**: registry, copy, blank, file, edit a widget (`START_FROM` in `workspaceStart.js`). New Dashboard keeps it without "Edit a widget".
  - A provider isn't something the team makes: a plan asks to connect one.
- **Outputs** holds only what's made. Until then it shows "What the team makes shows here."
- After the first message the middle is the conversation, so the start options go away.
- A role's line ("finds what you already have") is in the normal font. Only its live line ("› search_library") is code-ish.

### Make it in Create — bots and dashboards, one way at a time (approved 2026-11-10, page "Make a bot or dashboard in Create", frames 1–18)

The Create window is where every bot and dashboard starts. Before, a dashboard's **Add bot** opened a blank form, and only left-nav **+ → Bot** offered the AI conversation; the registry and team files were on the Bots view; a bot couldn't be copied; and the registry's dashboards opened beside the box, so a pick and a typed question could both be in play.

- **The doors:** left-nav **+ → Bot** / **Dashboard** (a page's New), a dashboard's **+ Add bot** (`making: { kind: "bot", from: "dashboard", target: { id, name } }`), and the start's **A dashboard** / **A bot** cards all open Create on that kind's **ways** (`waysFor`, `MakeWays.WaysChooser`, frames 2 and 10): "How do you want to make the bot?" — **Ask AI** first (marked Easiest), then **Or start from**: the registry, a copy, a blank one, a file. No box on this screen.
- **One way at a time:** picking one opens it on its own in the middle (`MakeWays.WayScreen`) with **← Back** to the ways and **Ask AI instead** at the bottom; nothing is kept from the way you leave. **Ask AI** is the box with the kind's examples, and ← Back. A door that brings words (a lead's hand-off) opens on Ask AI with them in the box. The plain start's Or start from (registry, copy) opens the dashboard ways the same way.
- **Where a bot goes:** one of the user's dashboards, or **No dashboard** — never a new one. From a dashboard's Add bot it's set; from left-nav + the blank, copy, registry and file ways ask first (`WherePicker`, frame 4; each dashboard with its bot count). Every bot way shows **Goes on: X · Change**.
- **A blank bot / a copy:** the bot form opens where it usually is — the dashboard's Bots view (`dash:new-bot` → `focusBot(…, "__new__", "settings", { initial, note })`), or a window for no dashboard (`NewBotModal`). Nothing is saved until Create.
- **Copy one of your bots** (frame 5): the user's bots by dashboard, then on no dashboard; leads and the Dash team aren't listed (`copyCandidates`). The copy (`botCopy`) keeps instructions, model, engine, style, limits, providers and tools, schedule, approval policy and results; it's named "<name> (<dashboard>)" ("(copy)" on the same dashboard). It never shares anything with the original. Not copied: runs, "Always allow" approvals, its record (id, sessions, registry links), and — on another dashboard — the old dashboard's widget and bot triggers. The form says so at the top (frame 6).
- **A bot from the registry / a bot file** (frames 7–9): `RegistryBrowse` (embedded) and the file picker, then `TeamImportReview` in the middle; installed paused on the chosen dashboard, or on none for a single bot (a team needs a dashboard — the review says so and Install waits). Then "<name> is installed" with **Open it** (the bot's page).
- **Dashboards** (frames 10–13): Ask AI; the registry's dashboards in the middle (`RegistryOutput`; **Use this** makes a plan, as before); **Copy one of your dashboards** picked right there — the Dashboards page's Duplicate (`dashboardCopy`), saved and opened; its bots stay with the original _(they come along since release 8)_; a blank dashboard and a dashboard file as before.
- **Bot plans** (frames 14–17):
  - The Planner is told the dashboard when the door set it (`makingStart` note with its id), "no dashboard", or to ask — one of theirs or none, never new (Planner instructions `BOT_PLACEMENT`). A plan whose dashboard has no id says to use list_dashboards' id or leave dashboard out (`validatePlan`).
  - Claude connectors: `list_providers` says which service each is and its tools; the Planner offers them for a bot's service, marked "(Claude connector)". The plan's "Or use one you have" offers them for what only bots need (`planHave`, `providerChoices({ bots })`). A planned bot that uses one shows **Runs on: Your Claude subscription**, and the build sets it there (`planBotDefinition` → `provider: "claude-code"`).
- **Not done:** _(the dashboard copy brings its bots since release 8, and Duplicate since 2026-12-28)_ the dashboard's Bots view only shows a new bot's form when it isn't being edited.

### Which model ran it (approved 2026-11-13, page "Which model ran it", frames 1–4)

The user changed the Planner and Builder to Opus · Thorough in Settings › AI and couldn't see in the conversation what each role ran on. (A saved job default beats a role's built-in tier, so the Planner had been on Sonnet.)

- **One pick** (`botController._modelPick`): the bot's own model › its job's default in Settings › AI (a model of its provider) › a Dash team role's tier › a lead's fast tier › the provider's default — with its style and `chosen` (the user picked it). Runs (`_resolveRunProfile`), `listDashTeam` and `listLeads` (`runsOn`, `style`, `chosen`) use it, so the list shows what a run uses. Saving Settings › AI tells open team lists (`BOT_LIST_CHANGED`).
- **Kept with the run:** the run record has `style` and `modelChosen` beside `model`; a plan build's steps keep `model`, `style`, `modelChosen` and `tookMs` (every try).
- **In the conversation:** each hand-off step ("Asked the Planner") and build step line ("Builder built …", "Checker passed it") ends with **Opus 5.5 · Thorough**; Dash's own check of what the user chose says **Dash itself**. A message's meta line names the model and style too (`runCostLabel`). Opening a step shows **Ran on**, **Why** ("Your choice for Create · Builder in Settings › AI" / "Built in for the Checker"), **Took** and **Change in Settings › AI** (opens Settings › AI over the workspace). A hand-off step takes the model its role starts on (the list at that moment); a direct Planner run and build steps take the run's own.
- **On the right:** **Who works on this** — Planner, Builder, Checker, Scout and the conversation's lead, each with its model · style and Your choice / Built in, "A change applies from the next step — one already running keeps its model.", and **Change in Settings › AI**.
- **Not as the mockup:** the per-model colours (Opus / Sonnet / Haiku) aren't shown — no theme token fits, so the tags are muted text; a step's count of steps isn't kept (only how long it took); a dashboard's own bots' hand-offs show no model.

### Clearing conversations, and room around them (approved 2026-11-15, canvas "Conversation spacing and removal", frames 1–3)

The conversation card touched the Recents column and the Outputs column. The Needs you list and Recents kept growing, with no way to clear either.

- **Room:** the conversation card has a 12px gap on every side (`mx-3 my-3`, was `my-2`; `m-3` isn't in the app's prebuilt CSS). The Outputs resize handle shows no line until it's hovered, focused or dragged (dash-react `ResizeHandle` `quiet`).
- **Needs you** (bot notifications, frames 2.1–2.3):
  - Plan and failed-run cards have an **×** (Dismiss). **Clear all** dismisses every one of them. Both leave an **Undo** line ("Dismissed “My calendar for today”. It's still in Recents.") for a few seconds.
  - Asks for permission have no × and Clear all leaves them; they wait for Allow or Deny.
  - Dismissing doesn't delete: the plan's conversation stays in Recents, the run in Activity. Each dismissal keeps when the thing happened, so a card comes back only for something newer — the plan ready again, the bot failing again (`dismissedNeeds.js`; a bot's failures share one key). Kept per device, beside when the panel was last seen.
- **Recents** (frames 3.1–3.3, `RecentsList.js`):
  - A row's **…** menu has **Delete conversation**. **Select** shows checkboxes, **Select all** and **Delete N conversations**.
  - Every delete is confirmed: the messages and plan are removed from this computer for good; widgets and dashboards they built stay. Deleting the open one starts a new conversation.
  - One still answering or building can't be ticked ("Running", "Stop it first to delete it") — the run would save it back when it finished. The main process refuses too: `removeCreateRecent` while a build is busy, or while a bot asked from that conversation is still running (`_answeringIn`). The Planner's direct runs are known only in the window (`AskStep.isAsking`).
  - Dash already keeps only the last 20 conversations of each kind (`createRecent` `MAX_ENTRIES`); delete is for clearing them sooner.
  - The row's **…** menu opens outside the scrolling list (dash-react `ActionMenu` `portal`, now placed inside the dialog it's in, and opening upward when there's no room below), so the list's edges can't cut it off.
- **Conversations in the left nav** (frame 4, approved 2026-11-15): under Create, opens the conversation window with **All conversations** in the lead box (`request.all`). Recents lists every lead's conversations, newest first, each row naming its lead (`allContactThreads`, `ownerOf` in `workspaceContacts.js`; a lone bot's chat and a deleted lead's aren't listed). Opening one goes on with its own lead; Recents stays on all. The lead box has All conversations at the top; picking a lead shows only its conversations. A new conversation goes to the lead the window is on (the Dash Lead when opened from the nav). Doors that bring a lead (a bot, a plan card, Build with AI) still open on that lead only.

### The Build log shows every step, what's happening now, and each try (DASH-20, approved 2026-11-18, canvas "Build log", frames 1–2)

- **Every step from the start, in order** (`buildLogSteps`, `LeadWorkspace/workspaceBuild.js`): done steps with their time (or tries · time, "passed · 1m 05s", "you said it looks good"); the running one; the ones to come with who does them ("Checker · next"), the user's own ("waits for your look") and the ones after it ("after you say it looks good").
- **The head** (`buildLogHead`): "Step 2 of 4 · building for 2m 40s" (counts up every second), "Waiting for you at step 3 of 4", "Stopped at step 1 of 4 · 3m 10s", "Done · 4 steps in 6m 20s · sent back once". The title is the plan's name ("Change Home Assistant Calendar").
- **The running step** shows who's on it ("Builder · writing the draft"), what its role did lately (the last 6 tool calls in words: "Read HaCalendar.js", "Read the widget guide"), a "2nd try" tag, and each earlier try with when and why it was sent back.
- **A step that can't finish** says why, once; the steps after it say "not started" (a change's save: "not started · your widget is unchanged") instead of repeating the error as "skipped".
- **Finished steps open** (click) to their tries, what the role did and their detail (the Checker's report, the Builder's answer).
- **Kept by the build** (`electron/bots/planBuild.js`): `step.tries` (at most 6: startedAt, finishedAt, by, error, mismatch) — kept on the build step when Dash or the Checker sends a draft back (`prepareFix`), and on a Dash step tried again (`retry`); `step.activity` (at most 6: at, tool, what), from the role's run as it goes (`askRole(role, request, { onEvent })` → `_planAskRole` → `_run`'s `opts.onEvent`), cleared when a new try starts, never kept after the step ends, and never the role's memory notes. Both stay small since Recent keeps the build's state.
- Seen live and in review, fixed: Dash's own steps show when they were done, not "0s"; steps to come are an empty ring (dashed when they won't start this time); at the user's look the steps after it say "after you say it looks good" (not "not started"); a stopped build says "stopped" once and the rest "not started"; a step cut off when the app closed says "interrupted"; a path names its file (file_path, path, pattern); live updates save the build at most once every 2s (each emit writes Recent and plan memory). Tries count what Dash or the Checker sent back, or a retry — not a change the user asked for at the preview.
- Seen in the user's test, fixed: a change to a widget that isn't @ai-built (the user's own package) wrote its draft but every try ended "the Builder didn't build it" — the build note only knew @ai-built names. `buildNoteOf` (planBuild) reads the package build_widget names ("installed as @scope/name"), any scope. Earlier tries are one line each in the log ("08:14 · 1st try sent back — why"), not boxes; the CLI's own tools read in words (Read, Searched, Looked for files) and a long answer it saved to read in parts is named ("the widget guide"); the log never shrinks in its scrolling column.
- What a bot was asked reads as words (`readableRequest`, handoffSteps): a plan sent to the Planner as data shows as its summary ("The plan so far: …"), never raw JSON; an opened step that's still working lists what it does as it goes. Nothing opens on the right by itself — tried and taken out the same day: the user wants the chat to tell what happens and the sidebar to hold only the outputs (DASH-21).
- **The right column holds only the outputs (DASH-21 frame 4, approved 2026-11-19; built in this PR):** "Outputs" lists Plan, Build log, Check report, Preview, the dashboard and bots' answers — one row each with its kind over the title and a status line, so a narrow column never squeezes it; opening one shows only that one (← Outputs). Gone: the team list, who works on it and its models, providers, and the plan's questions (PlanNext) — those are asked in the chat under the last message when no plan card carries them. Nothing opens on the right by itself (the preview and a bot's test included). The Check report shows only once the Checker has looked (`checkRan`: running, done or failed — a check skipped because its build failed was never checked). A plan opened on the right shows each part's name and badge on one line and what it is under them at full width. Approvals, connects, Before it builds and a bot's test card stay on the right until the rest of DASH-21 moves them into the chat.
- A failed step says why in one line; the Builder's own answer is folded under "What the Builder said", as plain text from a whole line (`answerTail`), never cut mid-word or in Markdown.
- Not done: the mockup's "Writing HaCalendar.js — the part that picks which events to show" (it would need the Builder to say what it means to do); the log shows its latest action instead.

### The conversation tells what's happening (DASH-21 frames 1–3, approved 2026-11-19, canvas "Plan and build in the conversation")

- **The plan, in full, in the chat, with Yes under it (frame 1).**
  - A change to a widget the user has reads as the plan's own words (`widgetChangeDetail` in planChanges.js; `WidgetChangeDetail` in PlanViews.js):
    - **What changes** (`piece.adds`, or the summary);
    - **How the Builder will do it** (`piece.notes`, exactly what the Builder is asked);
    - **Stays the same · N things** (`piece.keeps`);
    - **What happens next**.
  - The lead's line above it says this is exactly what the Builder will be asked to do.
  - The old row "What it does — the Builder changes it" is gone.
  - A settings-only change, or a plan with more than one piece, keeps its rows.
- **The build told in the chat as it goes (frame 2).** `buildStory(state)` (workspaceBuild.js), shown by `BuildStory` in BuildInChat:
  - the steps up front ("Building it now, in 4 steps: the Builder writes it, the Checker checks it, you look at a preview and I save it");
  - with their times, each draft sent back and exactly why ("The Builder's 1st draft was sent back: … It's trying again — 2nd try."), and each step done;
  - while it runs, "Step k of n · Builder is writing the draft · 1m 20s" with "Build log ›".
  - The bare "Building now — I'll tell you when it's done." line is gone.
  - Tries are counted without a total ("2nd try"), because how many are allowed depends on the plan.
- **When it can't finish (frame 3).** `stopTold` (workspaceBuild.js), shown by `StopCard` in place of the reply and its buttons. The card says:
  - what happened ("The Builder can't do this as planned." / "The Builder couldn't make this change in 3 tries." / "Camera strip didn't work.");
  - why, in the Builder's terms;
  - the closest that works, when there is one;
  - what's unchanged ("Your widget is unchanged — nothing was installed.");
  - **What you can do**: only the choices that are really there, each one explained, each with its button (Try again, Let the Builder fix it, Build it that way, Change the plan, Keep the widget as it was / Leave it out / Stop here).
- **Change the plan** puts the reply box to the Planner. The new plan shows in the chat with its own Yes before anything builds.
- **Reopened after Dash closed:** a build that couldn't finish is still told the same way. The choices that need the build running become **Carry on building**, explained.
- **Seen live:**
  - frame 1 on the user's real Music Assistant plan (8/8 checks);
  - frame 3 on the user's real stopped Latest Notes build (6/6), which is where the reopened case was found and fixed;
  - frame 2 by the user in a real widget change.
- **The last decisions, in the chat (frames 5–8, approved 2026-11-19).**
  - **Before it builds** is in the plan in the chat, above Yes. Each item says why it's needed (`beforeWhy`), and a line says what yes does with what's still open (`beforeYesLine`): installs and approvals are asked first, and what needs a connection waits while the rest builds.
  - **A provider the build waits for** is asked in the build's message (`BuildNeedsYou` from `needsTold`). It has Connect, or Later, which leaves one line to connect it later. What connecting does is said for a running, finished or reopened build.
  - **Approvals** show only in the chat. Where no conversation shows them (a bot's own chat, the start), they show at the top of the middle. Each says what its answers do.
  - **A bot's test** runs in the chat (`BotTestOutput` under the build's message), with Save the bot under the result.
  - The right column now holds only outputs.

### DASH-36: a plan longer than 8 KB (2026-11-21)

- **What broke:** a run's stored answer keeps its last 8 KB (`truncateText` in `BotRunner`). A Planner plan for several bots is longer, so its `<plan>` start was cut. Every reader got nothing, so no card showed, a typed yes went to the lead, and the lead said the build was starting.
- **The plan travels whole.** `BotRunner.run` hands back `wholeAnswer` (up to 256 KB) on a copy of the run when the stored one was cut, and never stores it. `_askRole` (team_ask_dash_team and ask_role), the background answer, `runTeamRole` and `askTeamLead` read it.
- **When a plan still can't be read** (`planLost` in teamPlan, both copies): `_askRole` tells the lead plainly, `withResult` marks the step `planLost`, and `planNext` gives "lost". `PlanNext` then shows "The Planner's plan couldn't be shown" with Ask again and, in a dashboard lead's chat, Open in Create (`planWithDashTeam`). A typed yes then gets a note from the app instead of going to the lead.
- **Leads never say a build started.** The Dash Lead's and a dashboard lead's instructions say so, with history entries so existing leads upgrade.
- **A typed yes:** `isPlainYes` also takes "build them", "build it all" and "make them all".

## Release 7 — The team lead's panel (DASH-291, epic DASH-286)

"Planner rail" stays only as the code's name (`PlannerRail`).

**Mockup:** dash-react `Screens/Main and Planner` (MainPlanner.stories.js) and John's Main mockup (rail closed / open / job open).

The Lead window and the right-hand notifications dock become **one rail beside the dashboard** — `PlannerRail` (dash-core `Components/PlannerRail`), rendered by `DashboardStage`. dash-electron no longer mounts its `AssistantDock`.

- **Tabs:** Lead / Inbox (with its count) / Running / History (dash-react Panel, PanelHeader, SegmentedControl).
  - **Lead** — the Lead conversation in the rail layout (`LeadWorkspace layout="rail"`): conversations and Outputs fold to ☰ and Outputs, as in a small window. It stays mounted while another tab shows or the rail is closed, so a conversation and its build carry on.
  - **Inbox** — `NeedsYouSection` (split from BotNotificationsPanel): approvals, plans, bot changes, failed runs, forms; answered in place, × with Undo.
  - **Running** — the jobs going (waiting on you first) and queued, each with Stop. **History** — the jobs that ended, then the bots' runs (`ActivitySection`). Both "This dashboard / All".
- **Launcher** when closed: the lead's avatar and name, the newest thing that needs you, and the count; bottom right, above the tab bar. Open/closed is kept per device (`dash:plannerRail:open`).
- **Job sheet** — a job opened anywhere in the rail (Running, History, Inbox, a job number, the Lead's "See the job", a checks card's "Open in Jobs") shows over the dashboard beside the rail, no backdrop (the rail stays usable): `JobDetail` from the Jobs page, with "Pop out" to open it there.
- **Header:** Pause all / Resume all (every bot), Full view, close. **Composer** with suggestions under Inbox, Running and History: what's sent goes to the Lead (its open conversation, or a new one).
- In the rail the Lead's messages drop the avatar column, and a build says its log is in "the Outputs list".

## Release 7b — The lead in the right sidebar (screen map, approved 2026-12-11)

_(Built in DASH-330, 2026-12-15, to the screen map's stories Lead Open, New Dashboard Lead Running and Folder Clash Option; see "Release 7b — implementation" below.)_

- [x] AC1: A thin **right sidebar** shows on every screen. It holds the team lead's icon: the shown dashboard's lead, or the Dash Lead where no dashboard shows. Its tooltip is the lead's name. A badge with a count shows while something needs you (`needsYou()`).
- [x] AC2: The icon opens and closes the **lead's panel** beside the screen. The floating launcher at the bottom right is gone (it covered widgets). Replaces the Launcher line above.
- [x] AC3: The panel's title is the lead's avatar and name ("Code Factory Lead"). The user never sees "Planner rail" or "Planner and activity". "Planner" shows only where the Planner is the bot asking ("Planner · Dash team", the 2026-10-28 Decisions, 8).
- [x] AC4: The panel's header has Full view and close. **Pause all / Resume all** leaves it (call 4). Replaces the Header line above. _(Done, DASH-340: call 4 A, John 2026-12-19; it's at the top of Settings › Bots & teams, in the tray menu and ⌘K.)_
- [x] AC5: The tabs are Lead, Inbox, Running and History in every state. An empty tab shows an empty state ("Nothing running", "No jobs yet"); it never goes away (John, 2026-12-11). A job picked in Inbox, Running or History (or from a past chat) opens on its dashboard's Jobs screen at that job and step (DASH-339; a job on no dashboard opens on Settings › Jobs); the rail has no job sheet (call 2 A; John, 2026-12-15: "drop the sheet").

- [ ] AC6: Running and History are the shown dashboard's lead's: that dashboard's jobs (every dashboard's for the Dash Lead, where no dashboard shows). Settings › Jobs lists every job. Rows read as the board's: "Job #N · title" and a word ("Needs you · Planner", "Coder · step 5 of 9", "Done · 30 s", "Failed at Coder"). History's filter (All, Done N, Failed N, Stopped N, Tests) shows in every state.
- [x] AC7 (W3; John 2026-12-18: "this needs to be resolved by the user so we need to have a feature with that available"): when a job would start in the folder another team's running job works in (the teams' work folder, workRoot / workFolder), it waits instead of starting. The Inbox shows "<team> · Job #N wants to start" · Same folder, "<other team>'s job #M is working in <folder> right now.", **Wait for it** (it starts when that job ends; the card goes) and **Start anyway** (it starts now).
- [x] AC8 (John 2026-12-18, every drawn control works): the Inbox's **Question** card ("<bot> · <dashboard>", a bot's question): **Answer here** opens that dashboard's Jobs screen at the question's step, where it's answered (John, QB), and **Go to <dashboard>** shows that dashboard with its lead's panel open. Other needs keep the Inbox's own card.
- [x] AC10 (John 2026-12-18, "Approve, build it"): **one approval card** for any bot's "You approve" stop, the same in the lead chat, the Inbox and the Jobs screen at that step (dash-react ScreenMap ApprovalCard): the badge (what it approves, "Plan"), "<Bot> · Job #N", the summary and the plan's numbered steps (its handoff), **Approve plan**, **Send back…** (a note for the bot, then Send back), **Open job** (the chat and the Inbox only: the Jobs screen at that step), **Edit <bot>'s checks ›** and **Stop job**. Answered anywhere, it says how (Approved, Sent back, Job stopped) and has no buttons. It replaces the Jobs screen's approve card, the job window's wait card for such a stop, and LeadJobCard's stop.
- [ ] AC10a (2026-12-27, drawings 16 and 17, John: "Yes, build it"; changes AC10 on the Jobs screen only): **while a job waits on you, the Jobs screen's bottom bar has what that need takes**, whichever bot it is, so it's in view however long the log is. Approving: **Send back…** (its note opens above the buttons) and **Approve plan**. A question: the question, your answer, **Close it (it fails)** and **Send answer**. A permission: what it wants, **Deny**, **Always allow for <bot>** and **Allow once**. A check that came to you: why, **Edit checks**, **Close it (it fails)** and **Send it back to <bot>**. A paused bot: **Resume <bot>**. Stop job and Run again from here stay. With nothing needed, the bar is as before. The cards in the lead chat and the Inbox don't change.
- [ ] AC10b (2026-12-27, drawing 18, approved by John, 2026-12-27; John: "it shows below reviewer so this is throwing me off in terms of the sequencing"): **what a step needs you for is in that step**, not in a card after the last one. A step that waits on you, opened (it's folded until you open it: AC10f), has what its bot said, in full, then its checks with **Edit <bot>'s checks ›**, then what it was told, its activity, its handoff and its files. The steps still to come follow it.
- [ ] AC10f (2026-12-29, John: "nothing telling the user what the approval will do" and, of the step's own name, "that sentence would be very helpful to a user who doesnt know what they are saying yes TO"): **a stop for your OK says what it is**, the same in the Jobs screen's bar, the lead chat and the Inbox: its **name from the workflow** as the heading ("You say yes to the merge"); **What you're approving** (the job's title, what the bot says about its work, a plan's steps, **See the pictures** and **See the code change** when the job has them); **If you approve** (the bot that goes next and its own sentence, "Version control goes next: Merges the change and cleans up."; the job's end when none does; left out when it isn't known); **If you send it back** (that bot does its work again, with your note). On the job's line: "Waiting for you: <the stop's name>". A message outside Dash has the name and "If you approve: …" too. The step's work stays folded: the bar has the question.
- [ ] AC10c (2026-12-27, John: "when I approved the planner detail stayed open"): **the Jobs screen follows the work.** A step closes when it finishes, also one you opened to answer it. Once you've answered (approved, sent an answer, allowed), the next bot's step comes into view as it starts, folded (2026-12-29, LJV-003 AC10). A finished step you open yourself stays open, and opening or closing any step stops the move to the next one.
- [ ] AC10d (2026-12-27, drawing 19, John: "Yes, build it"): **Ask the lead about a job.** Each job on the Jobs screen has **Ask the lead** in its header, beside Open <ticket>; it replaces Message the team at the bottom. It opens the lead's panel beside the screen on the Lead tab, with **About Job #<n> · <ticket>** and its ✕. The questions over the box fit the job: waiting ("What are you asking me?", "What happens if I approve?"), working ("What is it doing now?", "What's left?"), done ("What changed?", "Is anything left to do?", "What did the checks find?"), failed or stopped ("Why did it fail?", "What should I do now?"). Clicking one sends it. Each message tells the lead the job, how it stands and what each bot said; the chat shows only what you asked. The ✕, another lead or another dashboard ends it. In a small window the job list gives up its width first, so the job stays readable beside the panel.
- [ ] AC10e (2026-12-27, John: "Keep them out"): **A question to the lead isn't a row in the dashboard's job list**: you (or an app over MCP) asked and only the lead answered. It's in the lead's History, and Settings › Jobs still lists it. It becomes a job in the list once another bot works on it, or while it waits on you. What an event, a schedule or a task started is always listed. Opened from the lead's panel ("See the job"), it still shows on the right.
- [ ] AC10g (2026-12-31, DASH-370, John: "if a workflow didn't start how is a normal conversation a job?"): **AC10e's rule holds everywhere, not only in the dashboard's list.** A question only the lead answered is a conversation:
  - no job card under its answer. A job of the same conversation that's still going keeps its card.
  - not in Settings › Jobs (this replaces AC10e's "Settings › Jobs still lists it"), the lead's Running and History, the Jobs counts, the search bar's recent job, the Job run widget, or what the lead lists as the team's jobs. Past chats stay in History.
  - in the lead's **Activity** it's a run without a job number. Seeing its log and running it again are there; one question's record isn't deleted on its own ("Delete finished jobs after 90 days" still clears it). Job numbers don't change, so a list can skip some.
  - a question waiting in line for a folder another team uses is listed until it starts: Jobs is where it's taken out.
  - its link still opens it. The record (log, time, cost) is kept as before.
- [ ] AC10h (DASH-370): a job is named for what you typed, also in a conversation reopened from History, never "Earlier in this conversation:". Run again keeps the name and gives the lead all it was asked. The lead's **Activity** names a question the same way, and opening it offers **Run again** whether or not it failed: a question has no job page to run it again from.
- [ ] AC10i (DASH-370): the lead's panel names the model of its provider profile when it uses one; none when that profile is gone.
- [x] AC11: when one of a dashboard's jobs stops at a "You approve" stop, its lead says so in its newest conversation (a new one when it has none), once per stop: "Planner wrote a plan for Job #12. It needs your OK.", the approval card under it.
- [x] AC9: the replies a lead's answer offers ("Queue after #12", "Tonight") show as buttons under its latest answer; clicking one sends it. The lead ends such an answer with `<replies>["…", "…"]</replies>` (LEAD_REPLIES_RULE); Dash never shows the marker.

### Release 7b — implementation (DASH-330, 2026-12-15)

- `PlannerRail/LeadDock.js` (new): the 48px right sidebar (raised surface, hairline left edge): the lead's `ChatAvatar` in a `Button3` ("Open <lead>" / "Close <lead>", an accent ring while open), its name as the `Tooltip`, and a warning `StatusBadge` with the needs-you count while the panel is closed. It keeps the launcher's pulse for something new (decision 4).
- `PlannerRail.js`: renders the panel, then `LeadDock`, beside the screen; the launcher (`PlannerLauncher.js`) is deleted (approved removal: the bottom-right lead chip). The head is a `PanelHeader`: the lead's avatar and name, then ✕ ("Close <lead>"). The panel's label and tabs say the lead's name ("<lead> views"), never "Planner".
- `PlannerJobs.js`: Running and History as the board's rows (`ListRow` in one outline `Card`), History's filter as a `SegmentedControl` ("Show"), and dash-react `EmptyState`s: "Nothing running" / "A job shows here while it runs.", "No jobs yet" / "Finished jobs show here.". `jobChipText` (the job window's and sheet's words) is unchanged; rows use `jobRowWord`.
- A job picked anywhere in the panel still goes through the one callback `openHere` (the Jobs page at that job and step), so DASH-339's change to it merges as is.
- **Kept, not drawn on the board** (owner's rule: never remove a working control a board omits): **Back to the rail** in the full view, the rows' **Open** and **Stop** (Retry and Open on a failed job), History's **past chats** above the jobs, the composer's suggestions.
- **C9 (decision 3):** the board draws the sidebar on every screen, the layout editor included, so it now shows there and opens the panel beside the editor; a door there (Build with AI) still opens the Lead in its full view over the editor. Decision 3 needs John's word to change to this.
- The Lead tab's own conversation is LeadWorkspace's, unchanged.
- **W3** (electron/controller/folderWaitMethods.js, electron/jobs/jobQueue.js): the start gate's folder check runs when the team has nothing going (one job at a time first). The job is queued with `waitsFor: { kind: "folder", jobId, number, workspaceId, folder }`; its team's next turn never lets it out while that job runs; when it ends, it starts. `bots.waitForFolder(jobId)` (keeps waiting, `chosen: "wait"`) and `bots.startAnyway(jobId)` (releaseQueued). The IPC is registered in dash-core (botSkillMethods.setupSkillIpc), so dash-electron needs no change. The team queue moved from jobTracker.js to jobQueue.js unchanged.
- **The team bar's "N needs you"** is what the lead's Inbox lists for that dashboard (`jobButtonCounts`): its jobs waiting on you, and goals (a bot's checks job) waiting on you outside any open job, which the Inbox now lists too (their card, the shared approval card for a "You approve" stop).
- **Inbox cards** (InboxBoardCards.js): W3's Same folder card and the Question card; a "You approve" stop is the shared approval card (Jobs/ApprovalCard.js: ApprovalCard, ApprovalStop, ApprovalStopById).
- **The lead's note** (electron/controller/stopNoteMethods.js): checkJobs' "waiting" notify posts it (message `stop: { key: jobId:stepId:try, jobId, stepId, goalId }`); chatSteps draws ApprovalStopById under it.
- **Replies** (utils/leadReplies.js, LeadReplies.js): `leadAnswer()` reads a lead's answer (handoff, job, replies); chatSteps draws the replies under the latest answer.

**New dashboard (C11, John 2026-12-14):** the app nav's New dashboard keeps Create's ways (Describe it, a registry dashboard, a copy). The new dashboard's lead arrives the first time it opens; making it arrive when "Create team leads automatically" is off is DASH-341. _(DASH-341: the lead is made when the dashboard is first saved, and there's no switch; bot-teams TEAM-002 AC7–AC9.)_

## Release 7c — Every lead in the right sidebar (John, 2026-12-23)

_(John, 2026-12-23: "I do like the idea of having all of the leads in the right column, the lead for the current dashboard at the top, this way you could talk to any bot, so regardless if the bot is running you could see them in the list. If they are running or need you, the dot indicator would show." Board: "Every team's lead, always in the right column", approved the same day.)_

- [x] AC1: The right sidebar shows **every team's lead**, on every screen: the shown dashboard's at the top, a hairline, then the others in the left nav's order, a hairline, then the **Dash Lead** (John, 2026-12-23: "are we going to allow the user to talk to the Dash lead as well"). The Dash Lead is at the top where no dashboard shows, or it has no lead. A dashboard without a lead has none here. A long list scrolls.
- [x] AC2: Each lead shows its dashboard's state: a **blue dot** while work runs there (a job, or a bot on its own), an **amber number** for what needs you there, neither when idle. What needs you on no dashboard counts on the Dash Lead. Replaces 7b AC1's one count for everything.
- [x] AC3: The tooltip is the lead's name and its dashboard ("Planner, Code Factory's lead"), then "2 jobs running · 1 needs you".
- [x] AC4: Clicking a lead opens the panel on **its** chat; the dashboard shown stays. The lead you're talking to is highlighted, and the panel's head adds its dashboard's name when that isn't the one shown. Clicking the highlighted one closes the panel. Running and History are that lead's; the Inbox stays every dashboard's.
- [x] AC5: Going to another dashboard puts its lead at the top and the panel on it (Decision 8); a door (Create, Build with AI…) opens its own conversation as before.
- [x] AC6: **Avatars** (app-navigation NAV-014): a lead shows its avatar here, in the panel's head and wherever that bot shows. Here its dashboard's initials are under it.
- [x] AC7: Here the avatars are alive _(John, 2026-12-23)_: an idle one looks at the cursor when it comes near; a working one looks around; one that needs you hops every few seconds. They stand still when the computer asks for reduced motion, and while another app is in front.

### Release 7c — implementation (2026-12-23)

- `plannerRailView.js` `dockLeads()` builds the list (order from `utils/dashboardFolders.js` `dashboardGroups()`, moved there from DashSidebar), `dockLeadName()` and `dockLeadState()` the tooltip; `LeadDock.js` draws it, 70px wide with 46px avatars. `PlannerRail.js` keeps the picked lead (`picked`), which another dashboard or a door ends.
- The avatars move only when it's worth it: with five always moving, Dash used about 40% of a processor core. An idle one wakes while the cursor is within 280px of the sidebar (`useAwake`); working and needing-you ones move while Dash is the app in front.
- Two dashboards can share initials (Code Factory and Code Factory (Dash widgets) are both CF).
- Tests: `PlannerRail.test.js` "every team's lead in the right sidebar"; dash-electron `rail.spec.js` SM-L1, SM-L2, SM-L12.

### Decisions

1. **Who the Lead talks to:** the newest door's request (Create, New dashboard, ⌘N, Build with AI, Change with AI, a page's New, Add bot's "Let Planner walk me through it", a notification's conversation); otherwise the shown dashboard's lead (the Dash Lead on a page). Switching dashboards follows the new dashboard's lead **unless a conversation is open** — then it stays (it's in Recents either way).
2. **Wide views:** what doesn't fit 400px opens the rail's **full view** (the same component, laid out large over the app with its three columns; no remount, so nothing is lost): automatically for a way of making something on its own screen (registry, copy, file), the widget wizard's Looks step and expanded Outputs; by hand from the header's Full view. "Back to the rail" or Escape returns.
3. **In the dashboard editor** the rail and launcher hide (as the dock did); a door opened there (Build with AI on a cell) shows the Lead in its full view over the editor, as the window was. _(DASH-330 shows the sidebar there, as the screen map draws it on every screen; open call C9.)_
4. **No auto-open:** the old dock opened by itself for something new; the launcher now shows the newest item and the count instead, with a brief pulse when something new arrives while it's closed.
5. **Doors out of the Lead** (open a page, a built dashboard, the theme editor, Settings) leave the full view first, so what they open shows; the rail stays open.
6. **One rail whichever lands first:** DashboardStage still accepts `renderAiAssistant` (an older dash-electron passes its dock) but doesn't draw it.
7. **Escape** closes the full view. ⌘N leaves a draft typed in the rail alone.
8. The Lead mounts the first time the rail opens (or a door fires) and then stays; going to another dashboard switches it to that dashboard's lead (John, 2026-12-22: the head said "Probe Lead" while messages went to the Dash Lead). Only a conversation a door opened stays, and the head names who it is with.

## DASH-341 — Leads orchestrate; you talk only to leads (screen map 27–29, John 2026-12-11)

- [x] AC1: **Every dashboard has its lead**, made with it, and it can't be deleted (bot-teams TEAM-002 AC7–AC10). It can still be turned off from Dashboard settings › Team's lead tile (John, 2026-12-19, keeping DASH-337 D8c). This settles gap G3: the sidebar shows the dashboard's lead.
- [x] AC2: **A lead passes build requests to the Dash Lead.** Asked to make or change a widget, a bot, a skill or a theme, a dashboard's lead calls `team_ask_dash_team` with the user's words in full, every detail they gave, and what matters on its team. It goes to the **Dash Lead** (before: the lead asked the Planner or the Scout itself, release 3c), which decides who on the Dash team plans and builds it. The tool has no `role` now; an older lead's role is ignored.
- [x] AC3: **A team lead's built-in instructions keep none of the Dash team's know-how**: no Planner, Scout, Builder or Checker, and the pointers follow the screen map (Edit layout; a bot's window: Edit bot on its Workflow step, or Settings › Bots & teams). The Dash team's routing is in the Dash Lead's built-in instructions only, which now say requests also come from dashboards' leads. Every existing lead and Dash Lead picks this up on its next run (the built-in layer is added at run time; the earlier texts are kept as history so a copy an older bot holds is taken out).
- [x] AC4: **The plan and Yes, build it keep working in the lead's conversation.** The Dash Lead asks the Planner with `ask_role`; the app adds the lead's dashboard to the Planner's request (whatever the Dash Lead wrote) and keeps the Planner's answer. The lead gets back the Dash Lead's words and the Planner's plan, set on the lead's dashboard, so its conversation shows the plan as before. A plan the Dash Lead pasted itself is taken out (only the Planner's can be built); a plan that came through incomplete is said plainly (DASH-36); a busy Dash Lead says so. The conversation's step reads "Brought in the Dash team · asked the Dash Lead".
- [x] AC5 (John, 2026-12-19, confirming 2026-12-11 "A bot works only on a team"): **You talk only to leads.** A bot on no dashboard has no conversation: it isn't a contact in the lead workspace (`workspaceContacts.contactGroups` has no "Bots on no dashboard"), and its window has no Open conversation (decision 1's second sentence and 6b's "or a bot on no dashboard has Open conversation" go). Its Used in says "<bot> is not on a dashboard yet." Approved removals (DASH-341).
- [x] AC6 (same decision): **Talk to a bot** (DASH-314) talks only to its dashboard's lead. Its **Bot** setting (the bot picker) goes; a bot an older widget picked is ignored. Approved removal (DASH-341).

**Implementation (DASH-341, 2026-12-19):**

- `electron/bots/teamLeads.js`: `PASS_TO_DASH_LEAD` (the lead's new action text; the release 3c/DASH-36 text is `LEAD_ACTION_HISTORY[0]`); `planEnsureLead` ignores `autoLeads`, keeps a lead the user turned off off (unless `force`), and returns `restore` for a `formerLead`; `leadDeleteRefusal`, `keepLeadIdentity`.
- `electron/bots/leadToggle.js`: unchanged; turning a lead off and on still works (John, 2026-12-19).
- `electron/bots/dashLeadHandoff.js` (new, pure): the Dash Lead's request, the Planner's dashboard note, and what goes back to the lead.
- `electron/bots/dashTeam.js`: the Dash Lead's `FROM_TEAM_LEADS` paragraph; skills named among what the Planner plans; its earlier text kept as history.
- `electron/bots/teamTools.js`: `team_ask_dash_team` takes only `request`.
- `electron/controller/botController.js`: `_leadAskDashTeam` asks the Dash Lead through `_askRole`; `_askRole` adds the dashboard note to the Dash Lead's Planner request and keeps the Planner's answer (`_dashLeadAsks`); `ensureLead` (restore; `botLeadMethods.js`), `ensureEveryLead` (start and profile switch), `_onDashboardSaved`, `delete(botId, { withDashboard })`, `_prepareSave` keeps a lead's identity, `setBotSettings` drops `autoLeads`.
- `electron/utils/workspaceEvents.js` + `workspaceController.saveWorkspaceForApplication`: `emitWorkspaceSaved`.
- `electron/bots/BotStore.js`: `getSettings().autoLeads` is always true.
- `src/Components/LeadWorkspace/handoffSteps.js`: a `team_ask_dash_team` step with no role is "the Dash Lead"; "Dash Lead: " is taken off its answer.
- `src/Components/LeadWorkspace/workspaceContacts.js` (no lone-bot contacts), `Bots/BotPage.js` (Open conversation only for a lead or the Dash Lead), `Bots/SettingsPages/UsedInPage.js`, `src/Widgets/Bots/TalkToBotWidget.js` + `index.js` (lead only, no Bot setting).
- Tests: `electron/bots/leadsMandatory.test.js` (the real botController, models mocked), and teamLeads, leadToggle, teamTools, dashTeam, teamLeadWiring, BotStore; jest: workspaceContacts, BotPage, UsedInPage, dashWidgets.

## Release 8 — The Create window (2026-12-15, screen map marks 64–76)

**Why:** every "make something" door opened the Planner side panel: lead tabs, Pause all, a lead picker and Recents, then the conversation, then the full view. John: making a bot from a Workflow step sent him window → panel → window, forced a test, and never said the bot was in the step. **Create** is one focused window for making a dashboard, widget, bot, theme or skill. The lead workspace stays for conversations.

**The window** (`Components/Create/CreateWindow.js`, mounted by `DashboardStage`): a title ("Create", then "Making a bot"…) and ✕. No lead tabs, Pause all, lead picker or Recents. Over whatever opened it (a dashboard, Settings, the layout editor). ✕ cancels; nothing is made that wasn't finished.

- [ ] CRW-001 **First screen (mark 64).** "What should we make?", "Describe it in your own words…", five equal cards three a row (Dashboard, Bot, Widget, Theme, Skill: icon, name, one line) and the Reply / Ask box. Today's examples, the caption under them, **Or start from** and **A change** are not in it (A change approved for removal 2026-12-14; it leaves `workspaceStart.MAKE_KINDS`). A typed question is a Dash Lead conversation in the window.
- [ ] CRW-002 **Ways (mark 69).** "How do you want to make the <kind>?": **Ask AI · Easiest**, then **Or start from**: the registry, a copy, a blank one, a file, two a row, equal cards. Ways Dash doesn't have are shown dimmed ("Not in Dash today"): copy a widget, copy a skill, a theme file, a skill from the registry. ← Back goes to the kinds (or closes when the door opened on the kind).
  - **A bot asks its kind first** (2026-12-29, John: "Yes, build it"): "What kind of bot?" with **Uses AI** (picked to start, the ways above) and **No AI** (Describe it · Easiest, Pick the steps yourself, registry, copy, file). See bot-teams TEAM-018 AC38.
- [ ] CRW-003 **Ask AI** is Create's conversation (the lead workspace's conversation and Outputs, `LeadWorkspace layout="create"`): the kind's question, greeting and starters, the box, Outputs on the right. It goes to the Dash Lead, or for an empty cell to that dashboard's lead, never with a lead picker. A bot shows "Goes on: X · Change". Once asked, ← Back asks "Leave this? What you've said so far is kept."
- [ ] CRW-004 **Pick first, where second.** A bot whose dashboard the door didn't set asks "Where should the bot go?" (a dashboard or No dashboard) after the pick, before it's installed, imported or copied.
- [ ] CRW-005 **Registry (mark 71).** The list, with search and **Install** on every row (a dashboard too; "Use this" is gone). A row opens its detail: by, version, package, tags, then Includes theme, Required widgets (Installed / Will install), Required providers and tools, Event wiring, Bots; a theme's colors as swatches named **Main / Second / Highlight / Greys** (`utils/themeParts.CHANNELS`), also small in its row; a bot package's **Model: <your default model for new bots> · Your default for new bots** (Settings › AI's default, named) and its **Effort** when the package has one (DASH-348); **View in registry**; Install in the footer. Installs use today's APIs (`installDashboardFromRegistry`, `widgets.install`, `installThemeFromRegistry`; a bot or team goes through today's review, `TeamImportReview`, for its tools and values).
- [ ] CRW-006 **Copy (mark 72).** A list of yours; a row opens what the copy gets, then **Copy**: a dashboard's theme, widgets, every bot with its role (Lead, Step N, on its team), its workflow and providers — and the copy brings them: every bot, the lead included, is copied onto the new dashboard (`utils/dashboardTeamCopy.js`, botCopy), with hand-ons, checks, the workflow's first bot and results widgets pointing at the copies its team's shared values and its workflow's name (`bots.setWorkflowName`, registered by dash-core) come too (a failed dashboard save deletes the copied bots); a theme's swatches, strength and what uses it (`themeSummary.duplicateTheme`); a bot's skills, tools, model, spending cap and where it works now (`botCopy`, then the New bot form filled in).
- [ ] CRW-007 **File (mark 73).** Choose a file, see what it brings (the registry's sections), then **Import**: a dashboard file (`selectDashboardFile` → `importDashboardConfig`), a bot or team file (`previewTeamImport` → its review), a widget package (the install window's steps: From a .zip file… / From a folder…, then Installed / Loaded), a skill folder (its SKILL.md name, when to use it and files, read on pick by `skills.previewFolder`; `skills.importFolder` on Import).
- [ ] CRW-008 **Blanks (mark 74).** A dashboard asks for its **Name**, then makes it. A bot is the whole New bot form inside Create (Create's title "Making a bot", where it goes, ← Back; footer Show its results on <dashboard>, Test, Close, Create bot). A widget is the Widget Builder, Build by hand (`getWidgetBuilderRenderer`, with its leave guard on ← Back and ✕); when it installed (`dash:widget-installed`) it ends on "<widget> is installed", closed without installing Create closes. Its "Rather describe it? Ask the Dash team" opens Create at Making a widget › Ask AI with the words (its `dash:open-workspace` is Create's). A theme is the New theme window's body (`NewThemeModal withinCreate`): **Name it is step 1** and starts empty, no **The registry** start and no **Or describe it to the Dash Lead**; **Use it for the app now** is a checkbox, off. Settings › Themes' own New theme window is unchanged (a switch, on). A skill is Settings › Skills' Write one (`SkillDetail withinCreate`; ← Back discards).
- [ ] CRW-009 **Done.** Every way ends on "<name> is made" / "<name> is installed" with one line and only **Done**, which closes Create (a made dashboard is open behind it).
- [ ] CRW-010 **Doors (marks 64–68, 76).** Each opens Create, never the side panel:
  - the **+** beside Dash in the nav (the kinds);
  - **New dashboard** (Making a dashboard);
  - a Workflow step's **make a new one** (Making a bot — for <dashboard>). The bot it makes lands in that step (`onMade`, DASH-321): Create closes on Done and the Workflow says "<bot> is step N.";
  - Settings › Bots & teams' **New bot** (Making a bot — from the Bots page; over Settings);
  - the Add bot window's **+ Make a new bot** (same as a step's);
  - the layout editor's empty cell **Build with AI** (mark 76, John 2026-12-15): Create at Making a widget › Ask AI, "For: <dashboard> — the empty cell in row R, column C", over the editor, with that dashboard's lead and no lead picker; the built widget goes in that cell as before.
  - `dash:open-workspace` with `making` (dashboard, widget, bot, theme, skill) or `cell` opens Create; with `draft` it opens on Ask AI. Plain conversations, a theme change and Change with AI still open the rail. `dash:open-create` opens Create directly.
- [ ] CRW-011 **No forced test (John, 2026-12-15).** Create bot is on once the bot has a name and a job; Test is offered, not required (bot-test-run TST-001 AC6, TST-003 changed).
- [ ] CRW-012 **Check, the sixth kind (DASH-350, screen map marks 93, 94, 98; approved 2026-12-16).** Create's first screen has a sixth card, **Check**: "Makes sure a step's work is right before the job goes on". Making a check has a **ways** screen like every other kind (John, 2026-12-16: "that wouldnt be good for the user to limit then to just AI created checks"): **Describe it** (Easiest) first, then **Run a command** (Name, Command, Runs in, Time limit, Passes when), **A bot's verdict** (Name, Which bot judges — never the bot whose work it checks —, What it judges, its AI cost), **Write it yourself** (Name, What it checks, and its kind: Rules, Script or Tool call, each as the checks editor `CheckKindEditor` draws it), **A check from the registry** (check packages, Install) and **Copy one you have** (Copy; the copy is its own check). Each way's screen has ← Back (the ways) and "Rather describe it? Describe it instead", and ends in **Save check**.
  - **Describe it** opens on **What should the check make sure of?**: the user says it in their own words (examples offered; a picked example is sent). The Dash Lead writes it **once** as one of the engine's kinds: Rules, Script, Tool call (read-only tools only) or Command, or **A bot's verdict** when the user asks for a bot to judge. It never makes a kind the engine doesn't have.
  - **Here's what it will run** shows, before anything is saved: the name (editable), the kind and what a run costs, What it checks, what it runs (in full), its inputs with defaults, and how it fails ("It says why, e.g. …"). A reply has it rewritten; ← Back goes back to the description, keeping it.
  - **Save check**, on every way, saves it to Your checks (runs nothing); a registry install puts its package's checks under From packages. The saved screen says where it is ("It's in Settings › Workflow checks…"); Done closes Create. Opened from a step's **+ New check** (bot-teams TEAM-018 AC16), the check lands on that step too.

- An Ask AI bot made from a Workflow step lands in that step too: each bot the conversation's build saves is told to the door (`LeadWorkspace onBotMade`), as the blank bot is.

**Not done in this release:** a bot is saved only from its Test step (Save the bot) and a cell's widget only after its Looks good, both in the conversation. Closed before that, Create's door (the step, the cell) is gone: reopened from Recents in the rail, the bot joins the team but isn't placed in the step, and the cell offers Put it in the cell, as any reopened build does.

### Files (split, not wrapped)

LeadWorkspace.js (3.9k lines) became: `useLeadWorkspace` (composing `useLeadContacts`, `useLeadBuild`, `useLeadMaking`), `chatSteps`, `wayScreens`, `leadHelpers`, and the views `LeadNav`, `LeadConversation`, `LeadStart`, `LeadOutputs`; `LeadWorkspace.js` is the shell (rail or window). BotNotificationsPanel became `NeedsYouSection`, `ActivitySection`, `useNeedsList`, `useRecentRuns`, `notificationPlaces`; the panel composes them and stays exported.

## Release 9 — Give the lead a picture (2026-12-28, approved drawing 30, part D)

**Why (John):** "our leads conversations should be able to use images as inputs as well from either a drag or by clicking a plus button". It works for every dashboard's lead and for the Dash Lead.

- [ ] LW-PIC-1 **Adding.** **+** (Add a picture) left in the message box opens the file picker; or a picture is dropped anywhere on the conversation, which shows a dashed box, "Drop a picture here", while it's over it. The + is in the box on every tab of the panel, in the full window and in Create.
- [ ] LW-PIC-2 **Before it's sent** each picture shows small over the box, with ✕ to take it off. A message can be a picture alone. Up to 5 in a message; PNG, JPEG, GIF or WebP, 5 MB each; one over 2000 px across is made smaller first. Anything else says why under the pictures.
- [ ] LW-PIC-3 **Sent.** The bubble shows the pictures over the words; a click opens them large. They're there when the conversation is opened again.
- [ ] LW-PIC-4 **The lead sees them** whatever runs it (Claude Code, an Anthropic key, an OpenAI-compatible model). A model that can't read pictures says so. A bot the lead asks while it answers (its own team's, the Dash Lead, the Planner) is given them with the request; a later message, or the build, goes by the words. A conversation carried on after its model session is gone says an earlier message had a picture, without sending it again.
- [ ] LW-PIC-5 **Kept** sealed on this computer beside the bots' files (`bots/conversation-pictures`), and deleted with the last conversation that shows them; one added and never sent goes after a day.
- [ ] LW-PIC-6 **A job keeps them** (2026-12-29, John: "the user could drop a photo to the lead ... and the lead would pass that to the workflow"; "Start the photo change"). Start job (and Skip, a choice, Run it once) sends the pictures you gave for that request along with the words.
  - The first bot is shown them. The job keeps its own copies with that bot's work, as **Your picture** ("Your picture 2", …), so they stay when the conversation is deleted, and go when the job is.
  - Every later bot is told you gave them and can look (`see_pictures`, bot-checks CHK-009, which shows yours before the bots' when there are more than fit). Jobs shows them under the first bot's try.
  - A job run again has them again, also when its first bot had failed (the conversation's are kept while a job started with them is).
  - "For that request": your pictures since the lead last offered another job (another title, or none), at most 5. The lead gives every offer a title, the same one when it offers the same job again. No new button or screen, and "See the pictures" at a stop for your OK still shows only the bots' pictures.

**Code:** `src/Components/LeadWorkspace/pictureInput.js` (the +, drop area, small pictures), `Create/YouMessage.js`, `ChatComposer`'s `leading` and `ready` (dash-react), `electron/bots/conversationPictures.js`, `electron/controller/talkPictureMethods.js` (registers its own channels), `formatPrompt` on each model adapter. LW-PIC-6: `LeadJobCard`'s `picturesForJob`, `bots.runWithPictures` (the same channel as asking with pictures, so dash-electron needs no change), `goalPictures.keepPictures({ given })`, `talkPictureMethods` (`_picturesForRerun`, `_picturesNote`).
