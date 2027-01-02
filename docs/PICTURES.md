# Pictures of Dash's screens

Show a change by picturing its screen before and after. The pictures are of the real app, on made-up data, taken on GitHub: nothing opens on your computer, and nothing real is read, sent or changed. About 4 minutes.

## In a Code Factory job

1. **The Planner names the screen** in its handoff, or leaves it out when the change isn't on a screen:

   ```json
   "screen": {
     "name": "dashsettings/Permissions/widget",
     "title": "Dashboard settings › Permissions",
     "press": "Grant manually"
   }
   ```

   `name` is one from the list below, exactly. `press` is what to press there, by the words on it, in order: `Edit bot > Tools`. Leave it out for the screen as it opens. If what it presses doesn't exist yet, still name it: the picture shows how far it got.

2. **`npm run -s before-after`** takes them. On a branch with nothing new yet: **Now** (`pictures/now.png`). With a change, pushed: **Before** and **After**. It needs `GH_TOKEN`, allowed to run Actions on `trops/dash-electron`.
3. **The Designer draws on Now.** `pictures/drawing.html` is a page the size of `pictures/now.png`, with that picture behind and only what changes drawn over it, in the same fonts, colours and sizes. `npm run picture -- pictures/drawing.html pictures/drawing.png` turns it into a picture.

`pictures/` is never committed.

## By hand

```bash
gh workflow run picture.yml -R trops/dash-electron \
  -f screen=dashsettings/Permissions/widget -f press="Grant manually" \
  -f before=master -f after=fix/DASH-295
```

## The screens

They're defined in dash-electron: `e2e/inventory/screens.js` and `e2e/picture/screens.js`. A screen added there is added here too.

| Name                                | Where it is                                                          |
| ----------------------------------- | -------------------------------------------------------------------- |
| `home`                              | The home screen                                                      |
| `account-menu`                      | The Account menu in the left nav                                     |
| `dashboard`                         | A dashboard (Code Factory)                                           |
| `dashboard/widgets`                 | A dashboard with widgets on it                                       |
| `dashboard/lead-only`               | A dashboard with only its lead (Probe)                               |
| `dashboard/widget-menu`             | A widget's ⋮ menu                                                    |
| `dashboard/widget-sheet`            | A widget's own settings                                              |
| `dashboard/widget-sheet/results`    | A Bot results widget's settings                                      |
| `dashboard/add-gallery`             | Adding a widget: the gallery                                         |
| `layout/edit`                       | Edit layout                                                          |
| `layout/edit-widgets`               | Edit layout, with widgets                                            |
| `layout/theme-tab`                  | Edit layout › Theme                                                  |
| `layout/card-menu`                  | Edit layout › a widget's options                                     |
| `layout/row-sizing`                 | Edit layout › Row sizing                                             |
| `workflow`                          | A dashboard's Workflow                                               |
| `workflow/start`                    | Workflow › what starts it                                            |
| `workflow/how-it-runs`              | Workflow › How it runs                                               |
| `workflow/step`                     | Workflow › a bot's step                                              |
| `workflow/empty`                    | A Workflow with no steps                                             |
| `workflow/plus`                     | Workflow › adding a step between two                                 |
| `workflow/new-step`                 | Workflow › adding a bot at the end                                   |
| `workflow/end`                      | Workflow › its end                                                   |
| `workflow/checks`                   | Workflow › a bot's checks                                            |
| `workflow/check-step`               | Workflow › one check                                                 |
| `workflow/brief`                    | Workflow › a step's brief                                            |
| `workflow/setup-panel`              | Workflow › Setup                                                     |
| `workflow/dry-run`                  | Workflow › Dry run                                                   |
| `botsettings/Activity`              | A bot's settings › Activity                                          |
| `botsettings/Spending`              | A bot's settings › Spending                                          |
| `botsettings/Used in`               | A bot's settings › Used in                                           |
| `botsettings/SOUL.md`               | A bot's settings › SOUL.md                                           |
| `botsettings/Skills`                | A bot's settings › Skills                                            |
| `botsettings/Tools and permissions` | A bot's settings › Tools and permissions                             |
| `botsettings/Commands`              | A bot's settings › Commands                                          |
| `botsettings/Model`                 | A bot's settings › Model                                             |
| `botsettings/Log`                   | A bot's settings › Log                                               |
| `botsettings/When it runs`          | A bot's settings › When it runs                                      |
| `botsettings/Results it reports`    | A bot's settings › Results it reports                                |
| `botsettings/Setup and teardown`    | A bot's settings › Setup and teardown                                |
| `botsettings/Its own settings`      | A bot's settings › Its own settings                                  |
| `botsettings/menu`                  | A bot's settings › More actions                                      |
| `addbot/Name and SOUL.md`           | Adding a bot › Name and SOUL.md                                      |
| `addbot/Skills`                     | Adding a bot › Skills                                                |
| `addbot/Tools and permissions`      | Adding a bot › Tools and permissions                                 |
| `addbot/Commands`                   | Adding a bot › Commands                                              |
| `addbot/Model`                      | Adding a bot › Model                                                 |
| `create`                            | Create                                                               |
| `create/dashboard`                  | Create › Dashboard                                                   |
| `create/bot`                        | Create › Bot                                                         |
| `create/widget`                     | Create › Widget                                                      |
| `create/theme`                      | Create › Theme                                                       |
| `create/skill`                      | Create › Skill                                                       |
| `create/check`                      | Create › Check                                                       |
| `create/blank-bot`                  | Create › Bot › A blank bot                                           |
| `commandbar`                        | The command bar                                                      |
| `rail/lead`                         | The lead's panel › Lead                                              |
| `rail/inbox`                        | The lead's panel › Inbox                                             |
| `rail/running`                      | The lead's panel › Running                                           |
| `rail/history`                      | The lead's panel › History                                           |
| `jobs/sheet`                        | A dashboard's Jobs                                                   |
| `dashsettings/General`              | Dashboard settings › General                                         |
| `dashsettings/Providers`            | Dashboard settings › Connections                                     |
| `dashsettings/Listeners`            | Dashboard settings › Wiring                                          |
| `dashsettings/Notifications`        | Dashboard settings › Notifications                                   |
| `dashsettings/Widgets`              | Dashboard settings › Widgets                                         |
| `dashsettings/Permissions`          | Dashboard settings › Permissions, nothing to allow yet               |
| `dashsettings/Permissions/widget`   | Dashboard settings › Permissions, with a widget that asks for access |
| `dashsettings/Dependencies`         | Dashboard settings › Dependencies                                    |
| `dashsettings/Team`                 | Dashboard settings › Team                                            |
| `dashsettings/Team/add-bots`        | Dashboard settings › Team › adding bots                              |
| `settings/Connections`              | Settings › Connections                                               |
| `settings/AI models`                | Settings › AI models                                                 |
| `settings/Skills`                   | Settings › Skills                                                    |
| `settings/Bots & teams`             | Settings › Bots & teams                                              |
| `settings/Widgets`                  | Settings › Widgets                                                   |
| `settings/Themes`                   | Settings › Themes                                                    |
| `settings/Workflow checks`          | Settings › Workflow checks                                           |
| `settings/Permissions & approvals`  | Settings › Permissions & approvals                                   |
| `settings/Notifications`            | Settings › Notifications                                             |
| `settings/MCP Server`               | Settings › MCP Server                                                |
| `settings/Account & app`            | Settings › Account & app                                             |
| `settings/Dashboards`               | Settings › Dashboards                                                |
| `settings/Jobs`                     | Settings › Jobs                                                      |
| `settings/Issues`                   | Settings › Issues                                                    |
| `settings/Profiles`                 | Settings › Profiles                                                  |
