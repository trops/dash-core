/**
 * PanelEditItemProviders.handleProviderChange must write through to
 * BOTH provider-binding layers — the per-widget item.selectedProviders
 * (layer 1) AND the workspace.selectedProviders[widgetId] map (layer 2).
 *
 * Bug repro: open a widget's per-widget settings → Providers tab →
 * unset a provider → Save Changes → open the dashboard config bulk
 * modal. Expected: bulk modal shows the binding cleared. Actual
 * (before this fix): bulk modal still shows the OLD provider as set
 * because PanelEditItemProviders only deleted the layer-1 key. Layer
 * 2 retained the stale value, and `resolveProviderName` fell through
 * empty layer 1 to find it.
 *
 * Same write-through invariant applyBulkProviderBindings enforces
 * for the bulk path. Both write paths must agree or the modals fall
 * out of sync.
 *
 * Static source-presence test mirroring the LayoutBuilder
 * propagation pattern. Extracts just the handleProviderChange block
 * so the assertions can't accidentally match a sibling helper.
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { AppContext } from "../../../../../Context/App/AppContext";
import { PanelEditItemProviders } from "./PanelEditItemProviders";

let mockConfig = {};
jest.mock("../../../../../ComponentManager", () => ({
  ComponentManager: { config: () => mockConfig },
}));
jest.mock("../../../../../utils/layout", () => ({
  replaceItemInLayout: (layout, id, item) =>
    layout.map((x) => (x.id === id ? item : x)),
}));

const fs = require("fs");
const path = require("path");

describe("PanelEditItemProviders.handleProviderChange — both-layer write-through", () => {
  const panelPath = path.join(__dirname, "PanelEditItemProviders.js");
  const source = fs.readFileSync(panelPath, "utf8");

  const handlerMatch = source.match(
    /function handleProviderChange\([\s\S]*?\n  \}\n/,
  );

  test("handleProviderChange function block exists in the source", () => {
    expect(handlerMatch).not.toBeNull();
  });

  test("layer 1: updates updatedItem.selectedProviders (existing behaviour)", () => {
    expect(handlerMatch[0]).toMatch(/updatedItem\.selectedProviders/);
  });

  test("layer 2: also updates updatedWorkspace.selectedProviders so the bulk modal sees the change", () => {
    expect(handlerMatch[0]).toMatch(/updatedWorkspace\.selectedProviders/);
  });

  test("layer 2: keys by the canonical widget-identity chain (uuidString || uuid || id)", () => {
    // Same chain `applyBulkProviderBindings` uses; required so the
    // workspace-level write lands under the key the runtime hooks
    // and bulk modal will read by.
    expect(handlerMatch[0]).toMatch(
      /uuidString\s*\|\|[\s\S]{0,40}uuid\s*\|\|[\s\S]{0,40}id/,
    );
  });
});

const FILES = "@modelcontextprotocol/server-filesystem";
const named = (name) => ({
  type: `${FILES}#${name}`,
  service: "filesystem",
  providerClass: "mcp",
  named: FILES,
  connector: FILES,
  slot: name,
  required: true,
  ask: true,
});
const folder = (more) => ({
  type: "filesystem",
  providerClass: "mcp",
  connector: { id: FILES },
  ...more,
});

function open(providers, declared, item = {}) {
  mockConfig = { providers: declared };
  const onUpdate = jest.fn();
  const placed = { id: 2, uuid: "u2", component: "a.b.W", ...item };
  render(
    <AppContext.Provider value={{ providers, providersLoaded: true }}>
      <PanelEditItemProviders
        workspace={{ id: 1, layout: [placed] }}
        item={placed}
        onUpdate={onUpdate}
      />
    </AppContext.Provider>,
  );
  return onUpdate;
}

describe("PanelEditItemProviders — its rows", () => {
  test("two accounts of one connection are two rows, each picked on its own", () => {
    const onUpdate = open({ A: folder(), B: folder() }, [
      named("Work"),
      named("Personal"),
    ]);
    expect(screen.getAllByTestId("connection-row")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Filesystem · Work connection"), {
      target: { value: "B" },
    });
    const [item, workspace] = onUpdate.mock.calls[0];
    expect(item.selectedProviders).toEqual({ [`${FILES}#Work`]: "B" });
    expect(workspace.selectedProviders.u2).toEqual({ [`${FILES}#Work`]: "B" });
  });

  test("none yet: Set up in place of the picker, and no old tags", () => {
    open({}, [
      { type: "slack", connector: "slack-mcp-server", required: true },
    ]);
    expect(screen.getByLabelText("Set up Slack")).toBeTruthy();
    expect(screen.queryByLabelText("Slack connection")).toBeNull();
    expect(
      screen.queryByText(/^(required|override|using default)$/i),
    ).toBeNull();
  });

  test("with no pick it names the default it runs on", () => {
    open({ Mine: folder({ isDefaultForType: true }) }, [
      { type: "filesystem", providerClass: "mcp", required: true },
    ]);
    expect(screen.getByText("— use default (Mine) —")).toBeTruthy();
  });

  test("a pick that can't work stays, and says so", () => {
    open(
      { Old: folder({ connector: { id: "own" } }) },
      [{ type: "filesystem", connector: FILES, required: true }],
      { selectedProviders: { filesystem: "Old" } },
    );
    expect(screen.getByLabelText("Filesystem connection").value).toBe("Old");
    expect(screen.getByTestId("connection-none").textContent).toMatch(
      /the one this widget was built for/,
    );
  });
});
