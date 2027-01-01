# PRD: Registry account (what signing in gets you)

**Status:** Implemented (this page writes down what's there); wording fixes open
**Last Updated:** 2027-01-01
**Owner:** John Giatropoulos
**Related PRDs:** [Dashboard Marketplace](./dashboard-marketplace.md), [Dash Profiles](./dash-profiles.md), [MCP Providers](./mcp-providers.md), [Widget Display & Installation](./widget-display-and-installation.md)

---

## Executive Summary

Dash works without an account. A free Dash registry account is for sharing what you make, getting what was shared only with you, and keeping your setup in your account so another computer can load it. Dash asks for a sign-in when an action needs one, and never before.

This is the account in Settings › Account & app. It isn't a sign-in to an AI model (Settings › AI models) or to a connection such as Google or Slack (Settings › Connections).

---

## Context & Background

### Problem Statement

Dash has a Sign In button, but nowhere said what it's for. The app's own words disagree: one screen says an account unlocks installing widgets, another mentions only the profile and published packages.

---

## What needs an account

| You want to                                                                              | Signed out                              | Signed in |
| ---------------------------------------------------------------------------------------- | --------------------------------------- | --------- |
| Make and run dashboards, widgets, bots, teams, themes, skills and checks                 | Yes                                     | Yes       |
| Connect apps and AI models                                                               | Yes                                     | Yes       |
| Browse the registry's public items                                                       | Yes                                     | Yes       |
| Install or update a public item                                                          | Yes (up to 120 downloads in 10 minutes) | Yes       |
| Save and load a profile file (`.dashprofile`), make a full backup                        | Yes                                     | Yes       |
| See, install or update private items: yours, and those shared with you                   | No                                      | Yes       |
| Publish a widget, theme, dashboard, bot or team; manage what you published               | No                                      | Yes       |
| Change a widget you published in place, without making a copy                            | No                                      | Yes       |
| Export a dashboard (ZIP) or a team (file)                                                | No                                      | Yes       |
| Save a profile to your account, load it on another computer, be told when the two differ | No                                      | Yes       |

**Why exports need it:** anything that goes out of Dash carries its maker's registry name (John, 2026-12-26; see MCP Providers, "Exports too"). A profile file and a full backup are the user's own copy, so they don't.

**What the registry keeps about a signed-out install:** an anonymous ID made once per Dash install, to count installs, and a scrambled (hashed) network address, kept 90 days, to limit downloads.

---

## User Stories

### ACCT-001: Use Dash without an account (P0)

- [x] AC1: No screen requires a sign-in before Dash can be used. The first-run screen can be skipped.
- [x] AC2: Public items install and update signed out. Dash asks only when the registry answers that an item needs a sign-in, and then tries again by itself.
- [x] AC3: An expired sign-in never stops a public item from installing.

### ACCT-002: Asked at the moment it's needed (P0)

- [x] AC1: The sign-in window says what it's for ("Sign in to export this dashboard."), and after signing in the action goes on.
- [x] AC2: Cancelling leaves everything as it was.
- [x] AC3: Signing in happens in the browser. Dash never sees the password.

### ACCT-003: The app says what an account is for (P1)

- [ ] AC1: The first-run sign-in screen doesn't say an account is needed for public widgets, dashboards or themes. Today it says an account "unlocks the community ecosystem" and lists installing them. It shows only when the registry refuses the starter dashboard.
- [x] AC2: Settings › Account & app, signed out, says "You can use Dash without an account." An ⓘ beside "Not signed in" opens **Why sign in**: publish what you make; install private packages, yours or shared with you; keep a profile in your account and load it on another computer; export a dashboard or team to a file (John, 2027-01-01).

AC1 changes words on screen, so it needs an approved picture first.

---

## Rules for new features

- A feature that works on this computer alone never needs an account.
- A new sign-in needs a reason in the table above, and a row in it.
- Ask with `useRegistryAuthGate` (`ensureAuthed({ message })`), with a message that names the action. For a download, try first and ask only when `isRegistryAuthError` says so.

## Non-Goals

- Requiring a sign-in to start Dash.
- Payments or plans: the account is free.

---

## Where it lives

- Sign-in and its token: `electron/controller/registryAuthController.js`; asking: `src/hooks/useRegistryAuthGate.js`, `src/Components/Registry/RegistryAuthModal.js`.
- Downloads, signed in or out: `electron/registryDownload.js`; the registry's side: dash-registry `src/app/api/packages/[scope]/[name]/download/route.ts`.
- Profiles in the account: `electron/profile/profileAccount.js`.
- For users: dash-electron's README, "Do I need an account?".

## Revision History

| Version | Date       | Author            | Changes                                                |
| ------- | ---------- | ----------------- | ------------------------------------------------------ |
| 1.0     | 2027-01-01 | John Giatropoulos | What an account gets you, as built; wording fixes open |
