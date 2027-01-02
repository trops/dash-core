# The first screen and the home screen

**Status:** In progress. Drawings approved by John, 2027-01-01. Built first without the two starters (John, 2027-01-01: "I want to get the new screen up and the new boards can wait"): Journal and Morning Brief show as Coming soon until they are in the registry, so AC5 is open.
**Date:** 2027-01-01

## Problem

A brand new user gets a window offering Kitchen Sink, a profile, or Skip. Skipping leaves "Pick a dashboard. Choose one on the left" with nothing on the left. Nothing explains bots, teams or Dash Lead, or asks for an AI model, which every bot needs.

## What the user should know after one look

1. A **dashboard** is what you see.
2. Each dashboard has its own **team of bots** that does the work. You talk to its **lead**.
3. **Dash Lead** looks after all of Dash, and is who to ask for anything new.
4. Bots need an **AI model**. Dashboards and widgets work without one.

**The idea behind it (John, 2027-01-01):** Dash is like an iPad on your own computer. Dashboards are the apps and the registry is the app store. AI and bots should feel easy: you don't have to chat all the time. Use ready-made dashboards, then change them with AI and talk to their bots when you want to.

**Order on the screen (John, 2027-01-01):** 1 Choose a look, 2 Connect an AI model, 3 Pick a dashboard. The box to ask for your own is above the steps. The AI comes before the dashboard because opening a dashboard leaves this screen; without a model they'd have to find Settings to add one.

## Requirements

- AC1: With no dashboards, the main area shows this screen. It replaces both the Welcome window and "Pick a dashboard", and stays until there is a dashboard. There is nothing to skip.
- AC2: Dash Lead, alive (it blinks, looks around and hops now and then; still with reduced motion or a hidden window. John, 2027-01-01), introduces itself in words that are part of the app, so it works before any AI model is connected.
- AC3: Step 2 connects an AI model there and then, using the same windows as Settings › AI models. **Add a provider**, on the heading's line, adds another one even when one is connected (John, 2027-01-01). Once connected, nothing on the screen moves or changes size: that card says Connected and Send turns on (John, 2027-01-01).
- AC4: The box right under Dash Lead's hello (John, 2027-01-01, after trying it: it was last on the screen, out of sight in a small window) asks what the user wants Dash to do. Sending it opens a Dash Lead conversation with those words. Until a model is connected, Send is off and says why.
- AC5: Ready-made dashboards can be added without an AI model or an account. Each says which connections it needs.
- AC5b: Beside the ready-made dashboards, a card introduces the **registry**: what it is, **Browse the registry**, no account needed to look around, and sign in later to publish or get private ones (John, 2027-01-01). **Create your own** is on the step's heading line, at the right, and opens the Create window for a dashboard (John, 2027-01-01).
- AC5c: **Choose a look** (John, 2027-01-01): Light or Dark, and four ready-made themes from the registry. One click installs a theme and uses it straight away, with no account; the one in use has a tick and a green edge, like a connected AI model. On the heading's line (John, 2027-01-01), **Browse the registry** opens the registry's themes and **Create your own** opens the Create page for a theme, so people learn how making something starts (John, 2027-01-01). A theme installed or made from there is used straight away. If the registry can't be reached, Light and Dark still work.
- AC6: Blank dashboard, and Load a profile from my account (the only thing here that needs a sign-in).
- AC7: Dash Lead is in the right sidebar from the start, where the user will find it later.

### Coming back: the home screen (John, 2027-01-01)

- AC8: With at least one dashboard, Dash opens on a home screen each time. It replaces "Pick a dashboard" and also shows whenever no dashboard is open. It has the first screen's layout, so it stays a simple way to get going (John, 2027-01-01, after trying it): Dash Lead and its box at the top, recent dashboards, then jobs. The look and the AI models aren't on it: they're "more like initial setup" (John, 2027-01-01), on the first screen and in Settings.
- AC8b: Dash never reopens the last dashboard by itself: "I don't want to assume they want the last dashboard open" (John, 2027-01-01). Today it does, so that is removed.
- AC9: **Recent dashboards**: the three opened last, as cards with a picture, the name, one line about it and when it was last opened. **View more** opens Settings › Dashboards, which has them all (John, 2027-01-01).
- AC10: **Running and recent jobs** (John, 2027-01-01): up to five, what waits on you first, then running, then the latest that ended, each with its dashboard and how it's going. A row opens the job on its dashboard; **View more** opens Settings › Jobs. Only jobs of this profile's dashboards. With none, it says so. The whole screen scrolls; the box is at the top, so it isn't pinned.
- AC11: Each section's buttons are on its heading's line, at the right, on both screens. **Browse the registry** is on Recent dashboards' line (John, 2027-01-01).

Later, perhaps: a live line on each card, such as "Today's brief is ready".

## Starters (John, 2027-01-01)

Journal and Morning Brief. Simple ones most people can use, and only a few.

## Going home

- Clicking **Dash** at the top left, or **Home** in the narrow nav, goes back to the home screen. Unsaved edits are asked about first.

## Implementation notes

- `src/Components/Start/`: `StartPage` shows `FirstScreen` with no dashboards, else `HomeScreen`, and neither until the dashboards have loaded.
- Order and "Opened…" come from the recents in `sessionController` (the last 20, per profile), whose handlers are registered in dash-core (`registerRecentHandlers`).
- The box opens Dash Lead with `dash:open-workspace { key: "role:dashlead", say }`; `say` is sent, where `draft` only fills the reply box.
- A first key or own server becomes what Dash runs on only when nothing else was connected.
- Light or dark is saved in settings (`themeVariant`); it used to go back to dark at every start.
- Removed, each approved by name (John, 2027-01-01): the Welcome window (`OnboardingModal`) with its Kitchen Sink offer, "Pick a dashboard" with its Search and New Dashboard, and reopening the last dashboard.
- Jira: epic DASH-374; this is DASH-375, its app tests DASH-376, the two starters DASH-377.
