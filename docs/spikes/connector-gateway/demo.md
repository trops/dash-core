# Demo: Connector Gateway Spike (DASH-351)

How to repeat the spike's experiments. Nothing here touches your real Dash or Dash Test. The spike app has its own name and data folder.

## E1: sidecar in a packaged app

```bash
# 1. dash-core spike build, packed for dash-electron
cd ~/Development/dash-core-DASH-351 && npm ci && npm run build
npm pack --pack-destination /tmp

# 2. dash-electron spike worktree: sidecar + packaged app with its own identity
cd ~/Development/dash-electron-DASH-351 && npm ci
npm install --no-save /tmp/trops-dash-core-*.tgz
npm run build:open-connector-node            # Electron 45+: bundle run by Dash's own Node
# PROVIDERS=all npm run build:open-connector-node  # or every provider
# npm run build:open-connector               # Electron 39: the Bun helper (DASH_CONNECTORS_RUNTIME=bun)
# Electron names the data folder and keychain item after productName: never leave it "Dash"
node -e 'const f="package.json",p=require("./"+f);p.productName="Dash Connector Spike";require("fs").writeFileSync(f,JSON.stringify(p,null,4)+"\n")'
DASH_EXPERIMENTAL_CONNECTORS=1 \
REACT_APP_PACKAGE_NAME="Dash Connector Spike" REACT_APP_APP_NAME="Dash Connector Spike" \
REACT_APP_NAME="Dash Connector Spike" REACT_APP_IDENTIFIER=dash-connector-spike \
REACT_APP_APPLE_CERT_ID= REACT_APP_APPLE_ID= GENERATE_SOURCEMAP=false \
npm run package

# 3. Launch it in the background with its own data folder
open -g -n "out/Dash Connector Spike-darwin-arm64/Dash Connector Spike.app" \
  --env DASH_EXPERIMENTAL_CONNECTORS=1 \
  --args --user-data-dir=/tmp/dash-connector-spike --remote-debugging-port=9334
```

Then, in that app's DevTools console (or over CDP on port 9334):

```js
await mainApi.connectors.start(); // starts the sidecar
await mainApi.connectors.runAction("hackernews.get_top_stories", {}); // no sign-in needed
await mainApi.connectors.status(); // port, memory, timings
```

Check: `lsof -nP -iTCP:47153 -sTCP:LISTEN` shows `127.0.0.1` only. Quit the app and the sidecar process is gone.

## E2: an account as a Dash provider

In the spike app's DevTools console, with a **test** GitHub key you made for this:

```js
await mainApi.connectors.connect({
  appId: "<the app's id>",
  name: "GitHub (spike)",
  service: "github",
  apiKey: "<test key>",
});
// optional: allowedTools: ["get_current_user", "create_issue"]; without it, read-only actions
```

"GitHub (spike)" is then an ordinary provider: pick it for a bot or grant it to a widget as usual. Deleting it deletes the key.

## Signing and notarizing

Push to `feat/DASH-351-connector-gateway-spike` in dash-electron. The **Spike — connector gateway (sign + notarize)** workflow builds, signs, notarizes and staples an arm64 DMG, runs the signed sidecar from it, and keeps the DMG as a 7-day build artifact. It never creates a tag or a release.

## E2 / E3

Added when those experiments run.
