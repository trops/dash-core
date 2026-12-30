# Widget Development Guide

Step-by-step guide for creating, implementing, and testing widgets with `@trops/dash-core`.

> Widgets are developed in the consuming app (e.g., dash-electron), not in dash-core directly.

## Quick Start

```bash
# 1. Generate widget scaffold (in your app, e.g., dash-electron)
node ./scripts/widgetize MyWidget

# 2. Implement your widget in src/Widgets/MyWidget/

# 3. Run the app
npm run dev

# 4. Widget auto-registers and appears in the dashboard
```

## Creating a New Widget

### Using the Scaffold Generator

The consuming app provides a scaffold command:

```bash
node ./scripts/widgetize MyWidget
```

This creates:

```
src/Widgets/MyWidget/
├── widgets/
│   ├── MyWidget.js           # Widget component
│   └── MyWidget.dash.js      # Widget configuration
└── index.js                  # Exports
```

## Implementing Widgets

### Widget Component

```javascript
// MyWidget.js
import React, { useState, useEffect, useContext } from "react";
import { Widget, Panel, Heading, SubHeading } from "@trops/dash-react";
import { ThemeContext } from "@trops/dash-react";

export const MyWidget = ({
  // User config props (from .dash.js userConfig)
  title = "My Widget",
  subtitle = "",
  // Injected props
  api,
  ...props
}) => {
  const { currentTheme } = useContext(ThemeContext);
  const [data, setData] = useState(null);

  // Load saved data on mount
  useEffect(() => {
    api.readData({
      callbackComplete: (savedData) => setData(savedData),
      callbackError: (err) => console.error("Load failed:", err),
    });
  }, []);

  const handleSave = () => {
    api.storeData({ timestamp: Date.now(), title });
  };

  return (
    <Widget {...props}>
      <Panel>
        <Heading text={title} />
        {subtitle && <SubHeading text={subtitle} />}
        <button onClick={handleSave}>Save</button>
      </Panel>
    </Widget>
  );
};
```

### Widget Configuration (.dash.js)

```javascript
// MyWidget.dash.js
import { MyWidget } from "./MyWidget";

export default {
  component: MyWidget,
  canHaveChildren: false,
  workspace: "my-widget-workspace",
  type: "widget",
  userConfig: {
    title: {
      type: "text",
      defaultValue: "My Widget",
      displayName: "Title",
      instructions: "The title shown at the top of the widget",
      required: true,
    },
    subtitle: {
      type: "text",
      defaultValue: "",
      displayName: "Subtitle",
      required: false,
    },
  },
};
```

### userConfig Field Types

| Type         | Description     | Extra Properties              |
| ------------ | --------------- | ----------------------------- |
| `"text"`     | Text input      | —                             |
| `"number"`   | Numeric input   | `min`, `max`                  |
| `"boolean"`  | Toggle switch   | —                             |
| `"select"`   | Dropdown select | `options: [{ label, value }]` |
| `"color"`    | Color picker    | —                             |
| `"password"` | Masked input    | —                             |

### Field Properties

| Property       | Type    | Required | Description               |
| -------------- | ------- | -------- | ------------------------- |
| `type`         | string  | Yes      | Field type (see above)    |
| `defaultValue` | any     | No       | Default value             |
| `displayName`  | string  | No       | Label shown in UI         |
| `instructions` | string  | No       | Help text                 |
| `required`     | boolean | No       | Whether field is required |

## Context / Dependency Injection

Widgets manage their own context internally, providing state to sub-components:

```javascript
// MyWidgetContext.js
import React from "react";
export const MyWidgetContext = React.createContext();

// In widget — provide context
import { useMyApi } from "./hooks/useMyApi";
import { MyWidgetContext } from "../MyWidgetContext";

export const MyWidget = (props) => {
  const myApi = useMyApi();
  return (
    <MyWidgetContext.Provider value={{ myApi }}>
      <MyWidgetContent />
    </MyWidgetContext.Provider>
  );
};

// In sub-component — consume context
import { useContext } from "react";
import { MyWidgetContext } from "../MyWidgetContext";

const MyWidgetContent = () => {
  const { myApi } = useContext(MyWidgetContext);
  return <div>{/* Use myApi */}</div>;
};
```

## Widget API

Every widget receives an `api` prop with these methods:

### The card around a widget

The dashboard decides whether widgets are cards with space between them or fill it edge to edge with square corners (Dashboard settings › General › Space between widgets). A `Panel` from `@trops/dash-react` follows that by itself. A widget that draws its own card uses these on its outermost element:

```css
background: var(--widget-background, var(--raised));
border: var(--widget-border, 1px solid var(--hairline));
border-radius: var(--widget-radius, 12px);
```

For something that has to hide what's behind it, like a table heading that stays put while its rows scroll, use the solid match: `var(--widget-cover, var(--raised))`.

### Data Persistence

```javascript
// Save data (auto-persisted to Electron storage)
api.storeData({ key: "value", items: [1, 2, 3] });

// Load data
api.readData({
  callbackComplete: (data) => console.log("Loaded:", data),
  callbackError: (err) => console.error("Error:", err),
});
```

### Event Publishing

```javascript
import { useWidgetEvents } from "@trops/dash-core";

const { publishEvent } = useWidgetEvents();

// Something happened. Only widgets listening right now get it.
publishEvent("searchCompleted", { query: "test", results: 42 });

// Something is true now. A widget that starts listening later (swapped in,
// added, on another page) gets the last one, marked `replay: true`.
publishEvent("projectOpened", { name: "Bath Vanity" }, { remember: true });
```

List every event in `events` in the widget's `.dash.js`. Use `remember` for what is open or selected, never for a command such as "send this". Add `show: true` when a click opens something: if no widget on the open page listens, the dashboard goes to the first page with one that does. The user's wiring decides which, so never name a page.

### Event Listening

```javascript
const { listen, listeners } = useWidgetEvents();

// `listeners` is what the user picked in the widget's settings.
useEffect(() => {
  listen(listeners, {
    onProjectOpened: ({ message }) => setProject(message),
  });
}, [listen, listeners]);
```

List every handler in `eventHandlers` in the widget's `.dash.js`. The user chooses which event each one listens for, so never write another widget's name in the code. That is what lets widgets be swapped.

### The dashboard's jobs

```javascript
import { useDashboardJob, useDashboardJobs } from "@trops/dash-core";

const { jobs, loading } = useDashboardJobs({ limit: 20 }); // newest first, live
const { job, open } = useDashboardJob(jobs[0]?.id);
// job.steps: [{ id, name, status, text, handoff, checks, pictures }], job.next: bots still to come
// job.talk: only the lead so far (it's answering a question); step.lead: the lead's own step
// open(stepId) shows the job on Dash's Jobs screen
```

A step and each of its checks may have `pictures`: `[{ label, note, src }]` (a drawing, before and after). `job.pictures` has all of the job's, in order. `JobPictures` shows them side by side (`size="one"`: one at a time, across the room there is), and a click opens that one large. Give it the `job` and that window has the job's other pictures too:

```javascript
import { JobPictures } from "@trops/dash-core";

<JobPictures pictures={check.pictures} title="DASH-295 · Before and after" size="sm" job={job} />;
```

A widget reads its own dashboard's jobs. It can't start, approve or stop one. To start one, publish an event and let the user pick it under a bot's "Runs when…". Say what the job is about in `item`:

```javascript
publishEvent("jobRequested", {
  item: { id: "DASH-266", title: "Every button looks the same", url },
});
```

To ask the dashboard's lead for something, add a `message`: what the user meant by the click. When the user has the lead listen to the event, it arrives in the lead's conversation as their message.

```javascript
publishEvent("workRequested", {
  message: "Work on DASH-266",
  item: { id: "DASH-266", title: "Every button looks the same", url },
});
```

Call `listen` once per widget: a second call replaces the first.

## Provider Integration

A widget names the connections it uses in `connections` and reads each with `useConnection(id)`. See [Widget Provider Configuration](WIDGET_PROVIDER_CONFIGURATION.md#naming-a-connection). For an API key, use `providers`:

```javascript
// MyWidget.dash.js — declare provider requirement
export default {
  component: MyWidget,
  // ...
  providers: [
    {
      type: "slack",
      providerClass: "credential",
      required: true,
      credentialSchema: {
        token: {
          type: "password",
          required: true,
          displayName: "Bot Token",
        },
      },
    },
  ],
};

// MyWidget.js — access provider
import { useWidgetProviders } from "@trops/dash-core";

export const MyWidget = (props) => {
  const { providers } = useWidgetProviders();
  const slackToken = providers?.slack?.credentials?.token;
  // Use token to call Slack API
};
```

## Running & Testing

### Development Mode

```bash
npm run dev
```

1. React dev server starts with hot module reloading
2. Electron app launches
3. Widget changes auto-reload without restart

### Debugging

**Browser DevTools:** Electron → View → Toggle Developer Tools

```javascript
// Console: Check widget registration
ComponentManager.config("MyWidget");

// Console: Check providers
window.dashApi.listProviders();
```

**React Developer Tools:** Install the React DevTools extension to inspect component hierarchy, props, and context.

**Console Logging:** Add `console.log` in widget code — visible in Electron DevTools Console.

### Testing Checklist

- [ ] Widget renders correctly in dashboard
- [ ] User config fields appear in edit modal
- [ ] Default values applied correctly
- [ ] Data persistence works (save → reload → data present)
- [ ] Events publish and listeners receive
- [ ] Provider credentials accessible (if applicable)
- [ ] Error boundary catches widget errors gracefully

## Hot Module Reloading

During development (`npm run dev`), changes to widget files automatically reload:

- File change detected → Webpack recompiles → React hot-reloads component
- No manual restart needed
- State may reset on reload (use `api.storeData` for persistence)

## Troubleshooting

### Widget not appearing in dashboard

- Check ComponentManager registration: `ComponentManager.config("MyWidget")`
- Ensure `index.js` exports the widget

### Widget shows blank

- Check DevTools Console for errors
- Verify all imports resolve (no `Module not found` errors)
- Ensure `Widget` wrapper component is used

### Data not persisting

- Use `api.storeData()` / `api.readData()` (not localStorage)
- Check DevTools Console for IPC errors
- Verify Electron main process is running

### Provider not available

- Ensure `.dash.js` has correct `providers` configuration
- Check that the provider is created in Settings → Providers
- Use `useWidgetProviders()` hook, not direct context access
- Verify using `AppContext.providers` (not `DashboardContext.providers`)

## Component Import Rules

```javascript
// UI components — always from @trops/dash-react
import { Panel, Button, Heading, Widget } from "@trops/dash-react";
import { ThemeContext } from "@trops/dash-react";
import { FontAwesomeIcon } from "@trops/dash-react";

// Core hooks and utilities — from @trops/dash-core
import {
  useWidgetProviders,
  useMcpProvider,
  useDashboard,
} from "@trops/dash-core";
```

**Never** import `FontAwesomeIcon` directly from `@fortawesome/*` — always use the `@trops/dash-react` re-export.
