/**
 * handlePageWorkspaceChange must update React state (the shown dashboard), not
 * just the per-page ref.
 *
 * Bug: when a widget edit happens on a page (any workspace with
 * activePageId), the change flows through PageLayoutBuilder →
 * onPageWorkspaceChange → DashboardStage.handlePageWorkspaceChange.
 * That handler only updated `pageRefsMap.current[pageId]` — leaving
 * the React state (the shown dashboard, and therefore `workspaceSelected`,
 * which is derived from it) stale. The dashboard config bulk-edit
 * modal reads `workspaceSelected` directly, so even though every
 * other cycle's fix landed correctly, the bulk modal still saw
 * pre-edit data.
 *
 * The fix is in DashboardStage.handlePageWorkspaceChange — it must
 * also call setShownDashboard, with editStaging's withEditedPage, to:
 *   1) replace the matching page's layout with the updated one
 *   2) mirror the workspace-level selectedProviders map (so the
 *      layer-2 writes from PanelEditItemProviders propagate)
 *
 * Static source-presence test mirroring the LayoutBuilder
 * propagation pattern. Extracts just the handlePageWorkspaceChange
 * block so the assertions can't accidentally match a sibling
 * helper.
 */
const fs = require("fs");
const path = require("path");
const { withEditedPage } = require("./editStaging");

describe("DashboardStage.handlePageWorkspaceChange — state propagation", () => {
  const stagePath = path.join(__dirname, "DashboardStage.js");
  const source = fs.readFileSync(stagePath, "utf8");

  // Capture the function body. Defined as a useCallback assigned to
  // a const; prettier may put the params/body on separate lines, so
  // the regex tolerates whitespace and newlines between the
  // `useCallback(` and the params, and between the body's closing
  // `}` and the `, [deps]` array.
  const handlerMatch = source.match(
    /handlePageWorkspaceChange\s*=\s*useCallback\(\s*\([^)]*\)\s*=>\s*\{([\s\S]*?)\n\s*\},\s*\[/,
  );

  test("handlePageWorkspaceChange function block exists in the source", () => {
    expect(handlerMatch).not.toBeNull();
  });

  test("preserves the existing pageRefsMap update (save path still reads from it)", () => {
    expect(handlerMatch[1]).toMatch(/pageRefsMap\.current/);
  });

  test("calls setShownDashboard so workspaceSelected (derived from it) stays in sync", () => {
    // Without this, the dashboard config bulk-edit modal — which
    // reads workspaceSelected — keeps showing pre-edit provider
    // bindings even after the user unsets a provider in the
    // per-widget settings.
    expect(handlerMatch[1]).toMatch(/setShownDashboard/);
  });

  test("hands the edit to withEditedPage", () => {
    expect(handlerMatch[1]).toMatch(/withEditedPage\(tab, pageId/);
  });
});

describe("withEditedPage", () => {
  const listener = (id, from) => ({
    id,
    component: "a.b.Listener",
    listeners: { onSaved: [`${from}[5].saved`] },
  });
  const tab = () => ({
    id: 1,
    workspace: {
      pages: [
        { id: "p1", layout: [{ id: 5, component: "a.b.Old" }] },
        { id: "p2", layout: [listener(6, "a.b.Old")] },
      ],
      sidebarLayout: [listener(1, "a.b.Old")],
      selectedProviders: { x: { algolia: "Old" } },
    },
  });
  const refs = () => ({
    pageRefsMap: { current: {} },
    sidebarWorkspaceRef: { current: null },
  });

  test("propagates the page's layout and selectedProviders (layer-2 writes)", () => {
    // Without these, the dashboard config's bulk edit keeps showing the
    // provider bindings from before the per-widget settings changed them.
    const before = tab();
    const layout = [{ id: 5, component: "a.b.Old", userPrefs: { a: 1 } }];
    const r = refs();
    const { workspace } = withEditedPage(
      before,
      "p1",
      { layout, selectedProviders: { x: {} } },
      r,
    );
    expect(workspace.pages[0].layout).toBe(layout);
    expect(workspace.pages[1]).toBe(before.workspace.pages[1]);
    expect(workspace.selectedProviders).toEqual({ x: {} });
    expect(r.pageRefsMap.current).toEqual({});
  });

  test("a widget changed into another keeps its listeners elsewhere, and Save has them (US-013 AC8)", () => {
    const r = refs();
    const layout = [{ id: 5, component: "c.d.New" }];
    const { workspace } = withEditedPage(tab(), "p1", { layout }, r);
    expect(workspace.pages[1].layout).toEqual([listener(6, "c.d.New")]);
    expect(workspace.sidebarLayout).toEqual([listener(1, "c.d.New")]);
    expect(r.pageRefsMap.current.p2.current.layout).toEqual([
      listener(6, "c.d.New"),
    ]);
    expect(r.sidebarWorkspaceRef.current.layout).toEqual([
      listener(1, "c.d.New"),
    ]);
  });
});
