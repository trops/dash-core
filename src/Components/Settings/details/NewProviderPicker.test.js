/**
 * NewProviderPicker — class chooser shown when "+ New Provider" is
 * clicked from the Settings → Providers header without a pre-selected
 * class: 3 option cards (Credentials / MCP / WebSocket).
 *
 * Static source-presence test asserting:
 *   1. NewProviderPicker.js source exists and exports the component.
 *   2. The three card titles are present (Credentials, MCP, WebSocket).
 *   3. ProvidersSection.js wires the chooser via `isShowingClassChooser`
 *      state and imports NewProviderPicker.
 *
 * Why static rather than RTL: the chooser sits inside ProvidersSection,
 * which has many context dependencies (AppContext, dashApi, MCP
 * catalog). The static check verifies wiring; behavior is verified
 * end-to-end via the dash-electron-side hand-off after publish.
 */
const fs = require("fs");
const path = require("path");

describe("NewProviderPicker — class chooser wiring", () => {
  const detailsDir = path.join(__dirname);
  const sectionsDir = path.join(__dirname, "..", "sections");

  test("NewProviderPicker.js exists and exports the component", () => {
    const file = path.join(detailsDir, "NewProviderPicker.js");
    expect(fs.existsSync(file)).toBe(true);
    const source = fs.readFileSync(file, "utf8");
    expect(source).toMatch(/export\s+const\s+NewProviderPicker/);
  });

  test("NewProviderPicker shows all three class cards", () => {
    const source = fs.readFileSync(
      path.join(detailsDir, "NewProviderPicker.js"),
      "utf8",
    );
    expect(source).toMatch(/Credential/);
    expect(source).toMatch(/MCP/);
    expect(source).toMatch(/WebSocket/);
  });

  test("NewProviderPicker invokes onSelect with class strings", () => {
    const source = fs.readFileSync(
      path.join(detailsDir, "NewProviderPicker.js"),
      "utf8",
    );
    // One row per kind; a row calls onSelect with its class (DASH-342).
    expect(source).toMatch(/onSelect\(k\.cls\)/);
    for (const cls of ["credential", "mcp", "websocket", "connector"]) {
      expect(source).toMatch(new RegExp(`cls: "${cls}"`));
    }
  });

  test("ProvidersSection imports NewProviderPicker and uses isShowingClassChooser", () => {
    const source = fs.readFileSync(
      path.join(sectionsDir, "ProvidersSection.js"),
      "utf8",
    );
    expect(source).toMatch(/NewProviderPicker/);
    expect(source).toMatch(/isShowingClassChooser/);
  });

  test("ProvidersSection routes WebSocket class on the createRequested path", () => {
    const source = fs.readFileSync(
      path.join(sectionsDir, "ProvidersSection.js"),
      "utf8",
    );
    // The createRequested useEffect must branch on `websocket`
    // (in addition to the existing mcp + credential branches) so
    // the deep-link from Widget Builder works for WebSocket types.
    expect(source).toMatch(
      /startCreate\(initialProviderClass, initialProviderType\)/,
    );
    expect(source).toMatch(
      /function startCreate\(providerClass, providerType\)[\s\S]*?providerClass === "websocket"/,
    );
  });
});

/**
 * Back-button consistency — chooser → form → ← Back
 *
 * When the user reaches a create-provider form via the NewProviderPicker
 * class chooser (Credential / MCP / WebSocket), each form must render a
 * "← Back" affordance that returns to the chooser. The button is opt-in
 * via an `onBack` prop so the deep-link entry path (Widget Builder
 * dispatch) and the edit-mode entry path (list click → Edit) do not show
 * a button that has no chooser to return to.
 *
 * Static source-presence tests, mirroring the existing chooser-wiring tests
 * above. Behavior verified end-to-end via the dash-electron-side hand-off.
 */
describe("Create-provider forms — consistent back-to-chooser button", () => {
  const detailsDir = path.join(__dirname);
  const sectionsDir = path.join(__dirname, "..", "sections");

  const readDetail = (name) =>
    fs.readFileSync(path.join(detailsDir, name), "utf8");
  const readSection = (name) =>
    fs.readFileSync(path.join(sectionsDir, name), "utf8");

  test("a new API key (NewApiKeyProvider) takes onBack and shows Back only with it", () => {
    // DASH-298: the credential create form is the detail's "new" state.
    const source = readDetail("NewApiKeyProvider.js");
    expect(source).toMatch(/onBack[\s,=}]/);
    expect(source).toMatch(/\{onBack \?[\s\S]{0,300}Back/);
  });

  test("McpCatalogDetail accepts onBack prop and renders Back conditionally", () => {
    const source = readDetail("McpCatalogDetail.js");
    expect(source).toMatch(/onBack[\s,=}]/);
    // The board's "‹ Back" (DASH-342), only when there's somewhere to go.
    expect(source).toMatch(/\{onBack \?[\s\S]{0,200}title="‹ Back"/);
  });

  test("WebSocketProviderForm accepts onBack prop and renders Back conditionally", () => {
    const source = readDetail("WebSocketProviderForm.js");
    expect(source).toMatch(/onBack[\s,=}]/);
    expect(source).toMatch(/\{onBack\s*&&/);
    expect(source).toMatch(/\{onBack\s*&&[\s\S]{0,500}chevron-left/);
    expect(source).toMatch(/\{onBack\s*&&[\s\S]{0,500}Back/);
  });

  test("ProvidersSection tracks chooser-entry and re-opens chooser via onBack", () => {
    const source = readSection("ProvidersSection.js");
    // A flag that distinguishes chooser-entry from deep-link / list-click entry
    expect(source).toMatch(/cameFromClassChooser/);
    // The chooser onSelect sets it true so the next form knows to show ← Back
    expect(source).toMatch(/setCameFromClassChooser\(true\)/);
    // Re-opening the chooser happens in more than one place (the original
    // createRequested useEffect path, plus the new onBack handler).
    const reopens = (source.match(/setIsShowingClassChooser\(true\)/g) || [])
      .length;
    expect(reopens).toBeGreaterThan(1);
  });

  test("ProvidersSection passes onBack only on the chooser-entry path", () => {
    const source = readSection("ProvidersSection.js");
    // onBack is forwarded to each of the three create-flow details, gated
    // on cameFromClassChooser so the edit/deep-link paths stay unaffected.
    expect(source).toMatch(/onBack=\{cameFromClassChooser/);
  });

  test("Sidebar list-item click dismisses the class chooser", () => {
    // Bug repro: chooser open + click an existing provider → list
    // highlights but chooser stays. Render-branch order has
    // isShowingClassChooser ahead of the selected-provider branch, so
    // the click was silently setting selectedName behind the chooser.
    // The list-item onClick must clear every detail-overlay flag so
    // the read-only detail wins on the next render.
    const source = readSection("ProvidersSection.js");
    expect(source).toMatch(/onClick=\{\(\) => selectProvider\(name\)\}/);
    // DASH-298: through the unsaved-changes guard, which closes every flow.
    const selectBlock = source.match(
      /const selectProvider = \(name\) =>[\s\S]*?\n    \}\);/,
    );
    expect(selectBlock).toBeTruthy();
    expect(selectBlock[0]).toMatch(/setSelectedName\(name\)/);
    expect(selectBlock[0]).toMatch(/closeFlows\(\)/);
    const close = source.match(/function closeFlows\(\) \{[\s\S]*?\n  \}/);
    expect(close[0]).toMatch(/setIsShowingClassChooser\(false\)/);
  });
});

/**
 * Providers list (app-navigation NAV-007): a page-style filter bar —
 * search, class chips (All / Credentials / MCP / WebSocket) and a Needs
 * setup chip — over a list grouped by class. Adding goes through the
 * chooser opened by the header "New Provider" button; there are no
 * per-class "Add …" buttons. Behaviour is covered by
 * ProvidersSection.test.js; these pin the source shape.
 */
describe("Providers list — search and class filter", () => {
  const sectionsDir = path.join(__dirname, "..", "sections");
  const readSection = (name) =>
    fs.readFileSync(path.join(sectionsDir, name), "utf8");

  test("no search or filter: the Library board's rows (DASH-317)", () => {
    const source = readSection("ProvidersSection.js");
    expect(source).not.toMatch(/\bSearchInput\b/);
    expect(source).not.toMatch(/SegmentedControl/);
  });

  test("the rows keep the kinds' order through groupProviders", () => {
    const source = readSection("ProvidersSection.js");
    expect(source).toMatch(/groupProviders\(/);
  });

  test("Per-tab footer 'Add MCP Server' / 'Add WebSocket Provider' buttons are removed", () => {
    const source = readSection("ProvidersSection.js");
    // The chooser ("New Provider" header button) is the canonical add path.
    expect(source).not.toMatch(/Add MCP Server/);
    expect(source).not.toMatch(/Add WebSocket Provider/);
  });
});

describe("NewProviderPicker — the board's rows (DASH-342)", () => {
  const React = require("react");
  const { render, screen, fireEvent } = require("@testing-library/react");
  const { NewProviderPicker } = require("./NewProviderPicker");

  test("Add a new provider, then a row per kind; a row picks its kind", () => {
    const onSelect = jest.fn();
    render(React.createElement(NewProviderPicker, { onSelect }));
    expect(screen.getByText("Add a new provider")).toBeTruthy();
    for (const [title, cls] of [
      ["Credential", "credential"],
      ["MCP", "mcp"],
      ["WebSocket", "websocket"],
      ["LLM connector", "connector"],
    ]) {
      fireEvent.click(screen.getByText(title));
      expect(onSelect).toHaveBeenLastCalledWith(cls);
    }
  });
});
