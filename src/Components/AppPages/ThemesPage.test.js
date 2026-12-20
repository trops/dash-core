/**
 * ThemesPage — Settings › Themes on the list + flat detail layout
 * (DASH-304; before it app-navigation PRD NAV-009).
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";

jest.mock("../Settings/details/DiscoverThemesDetail", () => ({
  DiscoverThemesDetail: () => <div data-testid="discover" />,
}));
jest.mock("../Settings/details/PublishThemeModal", () => ({
  PublishThemeModal: ({ isOpen, themeKey }) =>
    isOpen ? <div data-testid="publish">{themeKey}</div> : null,
}));
jest.mock("../Theme/NewTheme/NewThemeModal", () => ({
  // The palette's colour editor (Swatch, HexInput) is the real one.
  ...jest.requireActual("../Theme/NewTheme/NewThemeModal"),
  NewThemeModal: ({ open, start, onCreated, onClose }) =>
    open ? (
      <div data-testid="theme-wizard" data-start={start}>
        <button
          type="button"
          onClick={() => {
            onCreated({
              key: "theme-c",
              name: "Coral",
              usedForApp: true,
              previousAppKey: "theme-a",
            });
            onClose();
          }}
        >
          fake create
        </button>
      </div>
    ) : null,
}));

import { ThemesPage } from "./ThemesPage";

const variant = (hex) => ({
  cssValue: {
    "bg-neutral-very-dark": hex,
    "bg-primary-dark": hex,
  },
});
const processed = (name, extra = {}) => ({
  name,
  primary: "indigo",
  dark: variant("#000001"),
  light: variant("#ffff01"),
  ...extra,
});
const themes = {
  "theme-a": processed("Aurora"),
  "theme-b": processed("Bravo"),
  "theme-c": processed("Coral", { _registryMeta: { package: "@x/coral" } }),
};
const rawThemes = {
  "theme-a": { id: "theme-a", name: "Aurora", primary: "indigo" },
  "theme-b": { id: "theme-b", name: "Bravo", primary: "sky" },
  "theme-c": {
    id: "theme-c",
    name: "Coral",
    _registryMeta: {},
    registryRef: { package: "@x/coral", origin: "installed" },
  },
};
const workspaces = [
  { id: 1, name: "Kitchen Sink", themeKey: "theme-b" },
  { id: 2, name: "Plain" },
];

function setup(props = {}, ctxOver = {}) {
  const ctx = {
    themes,
    rawThemes,
    themeKey: "theme-a",
    themeVariant: "dark",
    currentTheme: {},
    changeCurrentTheme: jest.fn(),
    changeThemeVariant: jest.fn(),
    changeThemesForApplication: jest.fn(),
    ...ctxOver,
  };
  const dashApi = {
    saveTheme: jest.fn((appId, key, theme, ok) =>
      ok(null, { themes: { ...rawThemes, [key]: theme } }),
    ),
    deleteTheme: jest.fn((appId, key, ok) => ok(null, { themes: rawThemes })),
    listThemes: jest.fn(),
  };
  const onOpenWorkspace = jest.fn();
  const onOpenThemeEditor = jest.fn();
  const utils = render(
    <ThemeContext.Provider value={ctx}>
      <ThemesPage
        workspaces={workspaces}
        dashApi={dashApi}
        credentials={{ appId: "app" }}
        onOpenWorkspace={onOpenWorkspace}
        onOpenThemeEditor={onOpenThemeEditor}
        {...props}
      />
    </ThemeContext.Provider>,
  );
  return { ...utils, ctx, dashApi, onOpenWorkspace, onOpenThemeEditor };
}

const list = () => screen.getByRole("list", { name: "Themes" });
const detail = () => screen.getByTestId("theme-detail");
const names = () =>
  within(list())
    .getAllByRole("button")
    .map((b) => b.querySelector("[data-name]").textContent);
const row = (name) =>
  within(list())
    .getAllByRole("button")
    .find((b) => b.querySelector("[data-name]").textContent === name);
const more = () =>
  fireEvent.click(
    within(detail()).getByRole("button", { name: "More actions" }),
  );
const menuItems = () =>
  within(detail())
    .getAllByRole("menuitem")
    .map((m) => m.textContent);
const saveBar = () => screen.getByTestId("themes-save-bar");

describe("ThemesPage list (DASH-304)", () => {
  it("groups the themes under In use and Not used, the app theme tagged App", () => {
    setup();
    expect(names()).toEqual(["Aurora", "Bravo", "Coral"]);
    expect(
      screen.getAllByTestId("theme-group").map((g) => g.textContent),
    ).toEqual(["In use", "Not used"]);
    const groups = screen.getAllByTestId("theme-group-items");
    expect(within(groups[0]).getByText("Aurora")).toBeInTheDocument();
    expect(within(groups[0]).getByText("Bravo")).toBeInTheDocument();
    expect(within(groups[1]).getByText("Coral")).toBeInTheDocument();
    expect(screen.getAllByTestId("theme-app-tag")).toHaveLength(1);
    expect(screen.getByTestId("theme-app-tag")).toHaveTextContent("App");
    expect(within(list()).getAllByTestId("theme-swatch")).toHaveLength(3);
  });

  it("searches and filters by All / Yours / Marketplace", () => {
    setup();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "cor" },
    });
    expect(names()).toEqual(["Coral"]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("radio", { name: "Marketplace" }));
    expect(names()).toEqual(["Coral"]);
    fireEvent.click(screen.getByRole("radio", { name: "Yours" }));
    expect(names()).toEqual(["Aurora", "Bravo"]);
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(names()).toEqual(["Aurora", "Bravo", "Coral"]);
  });

  it("has no app-wide Light / Dark switch (the app's mode is in the account menu)", () => {
    const { ctx } = setup();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(ctx.changeThemeVariant).not.toHaveBeenCalled();
  });

  it("+ New theme ▾ holds the ways in: the wizard on each start, and the marketplace", () => {
    setup();
    const open = () =>
      fireEvent.click(screen.getByRole("button", { name: "+ New theme ▾" }));
    open();
    const menu = screen.getByTestId("new-theme-menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual([
      "From a preset",
      "From a colour",
      "Surprise me",
      "From a website",
      "Browse marketplace",
    ]);
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "From a colour" }),
    );
    expect(screen.getByTestId("theme-wizard")).toHaveAttribute(
      "data-start",
      "color",
    );
    open();
    fireEvent.click(
      within(screen.getByTestId("new-theme-menu")).getByRole("menuitem", {
        name: "Browse marketplace",
      }),
    );
    expect(screen.getByTestId("discover")).toBeInTheDocument();
  });

  it.each([
    ["From a preset", "preset"],
    ["Surprise me", "random"],
    ["From a website", "website"],
  ])("%s opens the wizard on that start", (label, start) => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+ New theme ▾" }));
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
    expect(screen.getByTestId("theme-wizard")).toHaveAttribute(
      "data-start",
      start,
    );
  });

  it("New Theme from elsewhere opens the creation wizard", () => {
    const onCreateAcknowledged = jest.fn();
    setup({ createRequested: true, onCreateAcknowledged });
    expect(screen.getByTestId("theme-wizard")).toBeInTheDocument();
    expect(onCreateAcknowledged).toHaveBeenCalled();
  });

  it("after Create the new theme is selected, says so, and Undo takes it back", () => {
    const { ctx, dashApi } = setup(
      { createRequested: true },
      { themeKey: "theme-c" },
    );
    fireEvent.click(screen.getByRole("button", { name: "fake create" }));
    expect(screen.queryByTestId("theme-wizard")).toBeNull();
    expect(
      within(detail()).getByRole("textbox", { name: "Theme name" }),
    ).toHaveValue("Coral");
    expect(
      within(detail()).getByText("Coral is made and is now your app theme."),
    ).toBeInTheDocument();
    fireEvent.click(within(detail()).getByRole("button", { name: "Undo" }));
    expect(ctx.changeCurrentTheme).toHaveBeenCalledWith("theme-a");
    expect(dashApi.deleteTheme).toHaveBeenCalledWith(
      "app",
      "theme-c",
      expect.any(Function),
      expect.any(Function),
    );
    expect(
      screen.queryByText("Coral is made and is now your app theme."),
    ).toBeNull();
  });

  it("Undo is only for right after: picking another theme ends it", () => {
    setup({ createRequested: true });
    fireEvent.click(screen.getByRole("button", { name: "fake create" }));
    fireEvent.click(row("Bravo"));
    fireEvent.click(row("Coral"));
    expect(within(detail()).queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("Undo on a theme that isn't the app theme only removes it", () => {
    const { ctx, dashApi } = setup({ createRequested: true });
    fireEvent.click(screen.getByRole("button", { name: "fake create" }));
    fireEvent.click(within(detail()).getByRole("button", { name: "Undo" }));
    expect(ctx.changeCurrentTheme).not.toHaveBeenCalled();
    expect(dashApi.deleteTheme).toHaveBeenCalled();
  });
});

describe("ThemesPage detail (DASH-304)", () => {
  it("the header: swatch, Theme · <kind>, the name in place, App theme badge", () => {
    setup();
    const header = within(detail()).getByTestId("theme-header");
    expect(within(header).getByTestId("theme-swatch")).toBeInTheDocument();
    expect(header).toHaveTextContent("Theme · yours");
    expect(
      within(header).getByRole("textbox", { name: "Theme name" }),
    ).toHaveValue("Aurora");
    expect(within(header).getByTestId("app-theme-badge")).toHaveTextContent(
      "App theme",
    );
    expect(
      within(header).queryByRole("button", { name: "Use as app theme" }),
    ).toBeNull();
    fireEvent.click(row("Coral"));
    expect(within(detail()).getByTestId("theme-header")).toHaveTextContent(
      "Theme · marketplace",
    );
  });

  it("flat sections: Preview, Palette, Strength, Used by", () => {
    setup();
    const titles = within(detail())
      .getAllByRole("heading", { level: 3 })
      .map((h) => {
        // A title's words, without its ⓘ button.
        const c = h.cloneNode(true);
        c.querySelectorAll("button").forEach((b) => b.remove());
        return c.textContent;
      });
    expect(titles).toEqual(["Preview", "Palette", "Strength", "Used by"]);
  });

  it("previews the theme, with a Dark / Light preview toggle that leaves the app alone", () => {
    const { ctx } = setup();
    fireEvent.click(row("Bravo"));
    const preview = within(detail()).getByTestId("theme-preview");
    expect(preview.style.backgroundColor).toBe("rgb(0, 0, 1)");
    fireEvent.click(within(detail()).getByRole("radio", { name: "Light" }));
    expect(
      within(detail()).getByTestId("theme-preview").style.backgroundColor,
    ).toBe("rgb(255, 255, 1)");
    expect(ctx.changeThemeVariant).not.toHaveBeenCalled();
  });

  it("Used by: the app and the dashboards without their own; a dashboard's Open", () => {
    const { onOpenWorkspace } = setup();
    expect(within(detail()).getByTestId("theme-used-by")).toHaveTextContent(
      "The app, and 1 dashboard that don't pick their own.",
    );
    fireEvent.click(row("Bravo"));
    const used = within(detail()).getByTestId("theme-used-by");
    expect(used).toHaveTextContent("Kitchen Sink");
    fireEvent.click(within(used).getByRole("button", { name: "Open" }));
    expect(onOpenWorkspace).toHaveBeenCalledWith(workspaces[0]);
    fireEvent.click(row("Coral"));
    expect(within(detail()).getByTestId("theme-used-by")).toHaveTextContent(
      "Not used yet.",
    );
  });
});

describe("ThemesPage editing and Save (DASH-304)", () => {
  it("renames in place; Save writes the theme, Discard puts it back", async () => {
    const { dashApi, ctx } = setup();
    fireEvent.click(row("Bravo"));
    const name = within(detail()).getByRole("textbox", { name: "Theme name" });
    expect(screen.getByTestId("themes-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    fireEvent.change(name, { target: { value: "Bravo 2" } });
    expect(screen.getByTestId("themes-changes")).toHaveTextContent(
      "Unsaved changes",
    );
    fireEvent.click(within(saveBar()).getByRole("button", { name: "Discard" }));
    expect(name).toHaveValue("Bravo");
    fireEvent.change(name, { target: { value: "Bravo 2" } });
    fireEvent.click(within(saveBar()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(dashApi.saveTheme).toHaveBeenCalledTimes(1));
    const [appId, key, theme] = dashApi.saveTheme.mock.calls[0];
    expect(appId).toBe("app");
    expect(key).toBe("theme-b");
    expect(theme).toMatchObject({
      id: "theme-b",
      name: "Bravo 2",
      primary: "sky",
    });
    expect(ctx.changeThemesForApplication).toHaveBeenCalled();
  });

  it("click a palette colour to change it, then Save", async () => {
    const { dashApi } = setup();
    fireEvent.click(row("Bravo"));
    const palette = within(detail()).getByTestId("theme-palette");
    expect(palette).toHaveTextContent("Click a colour to change it.");
    fireEvent.click(
      within(palette).getByRole("button", { name: "Change Main" }),
    );
    const edit = within(palette).getByTestId("color-edit");
    // The box shows the colour being changed, not the placeholder.
    expect(within(edit).getByRole("textbox").value).toMatch(/^#[0-9a-f]{6}$/i);
    fireEvent.change(within(edit).getByRole("textbox"), {
      target: { value: "#123456" },
    });
    fireEvent.click(within(edit).getByRole("button", { name: "Use" }));
    expect(screen.getByTestId("themes-changes")).toHaveTextContent(
      "Unsaved changes",
    );
    fireEvent.click(within(saveBar()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(dashApi.saveTheme).toHaveBeenCalledTimes(1));
    expect(dashApi.saveTheme.mock.calls[0][2]).toMatchObject({
      primary: "#123456",
    });
  });

  it("Strength has an ⓘ that says what it changes", () => {
    setup();
    const box = within(detail()).getByTestId("theme-strength");
    fireEvent.click(
      within(box).getByRole("button", { name: "About Strength" }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "tints backgrounds, cards, panels and lines",
    );
  });

  it("Strength is Subtle / Balanced / Bold, saved with Save", async () => {
    const { dashApi } = setup();
    const box = within(detail()).getByTestId("theme-strength");
    expect(within(box).getByRole("radio", { name: "Balanced" })).toBeChecked();
    fireEvent.click(within(box).getByRole("radio", { name: "Subtle" }));
    expect(dashApi.saveTheme).not.toHaveBeenCalled();
    fireEvent.click(within(saveBar()).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(dashApi.saveTheme).toHaveBeenCalledWith(
        "app",
        "theme-a",
        { ...rawThemes["theme-a"], strength: "subtle" },
        expect.any(Function),
        expect.any(Function),
      ),
    );
  });

  it("unsaved edits ask before another theme, the search or a filter", () => {
    setup();
    fireEvent.change(
      within(detail()).getByRole("textbox", { name: "Theme name" }),
      { target: { value: "Changed" } },
    );
    fireEvent.click(row("Bravo"));
    let modal = screen.getByTestId("confirmation-modal");
    expect(modal).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(modal).getByText("Cancel"));
    expect(
      within(detail()).getByRole("textbox", { name: "Theme name" }),
    ).toHaveValue("Changed");
    fireEvent.click(screen.getByRole("radio", { name: "Marketplace" }));
    modal = screen.getByTestId("confirmation-modal");
    fireEvent.click(within(modal).getByText("Cancel"));
    fireEvent.click(row("Bravo"));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(
      within(detail()).getByRole("textbox", { name: "Theme name" }),
    ).toHaveValue("Bravo");
    // Nothing unsaved now: Aurora opens without asking.
    fireEvent.click(row("Aurora"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(
      within(detail()).getByRole("textbox", { name: "Theme name" }),
    ).toHaveValue("Aurora");
  });

  it("unsaved edits ask before Edit theme", () => {
    const { onOpenThemeEditor } = setup();
    fireEvent.click(within(detail()).getByRole("radio", { name: "Bold" }));
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Edit theme" }),
    );
    expect(onOpenThemeEditor).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(onOpenThemeEditor).toHaveBeenCalledWith("theme-a");
  });
});

describe("ThemesPage actions — every one reachable (DASH-304)", () => {
  it("··· on your theme: Change with AI, Duplicate, Publish…, Delete theme…", () => {
    setup();
    fireEvent.click(row("Bravo"));
    more();
    expect(menuItems()).toEqual([
      "Change with AI",
      "Duplicate",
      "Publish…",
      "Delete theme…",
    ]);
  });

  it("the app theme can't be deleted; a marketplace theme can't be published", () => {
    setup();
    more();
    expect(menuItems()).toEqual(["Change with AI", "Duplicate", "Publish…"]);
    fireEvent.click(row("Coral"));
    more();
    expect(menuItems()).toEqual([
      "Change with AI",
      "Duplicate",
      "Delete theme…",
    ]);
  });

  it("a marketplace app theme's two actions are icon buttons, not ···", () => {
    const onOpen = jest.fn();
    window.addEventListener("dash:open-workspace", onOpen);
    const { dashApi } = setup({}, { themeKey: "theme-c" });
    const header = within(detail()).getByTestId("theme-header");
    expect(
      within(header).queryByRole("button", { name: "More actions" }),
    ).toBeNull();
    expect(
      within(header).queryByRole("button", { name: "Publish…" }),
    ).toBeNull();
    expect(
      within(header).queryByRole("button", { name: "Delete theme…" }),
    ).toBeNull();
    fireEvent.click(
      within(header).getByRole("button", { name: "Change with AI" }),
    );
    window.removeEventListener("dash:open-workspace", onOpen);
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(within(header).getByRole("button", { name: "Duplicate" }));
    expect(dashApi.saveTheme).toHaveBeenCalledTimes(1);
  });

  it("Use as app theme with unsaved edits asks first", () => {
    const { ctx } = setup();
    fireEvent.click(row("Bravo"));
    fireEvent.change(
      within(detail()).getByRole("textbox", { name: "Theme name" }),
      { target: { value: "Changed" } },
    );
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Use as app theme" }),
    );
    expect(ctx.changeCurrentTheme).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(ctx.changeCurrentTheme).toHaveBeenCalledWith("theme-b");
  });

  it("uses another theme as the app theme", () => {
    const { ctx } = setup();
    fireEvent.click(row("Bravo"));
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Use as app theme" }),
    );
    expect(ctx.changeCurrentTheme).toHaveBeenCalledWith("theme-b");
  });

  it("Edit theme (Palette) opens the full editor on that theme", () => {
    const { onOpenThemeEditor } = setup();
    fireEvent.click(row("Bravo"));
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Edit theme" }),
    );
    expect(onOpenThemeEditor).toHaveBeenCalledWith("theme-b");
  });

  it("Change with AI opens a Dash Lead conversation, crediting a marketplace theme", () => {
    const onOpen = jest.fn();
    window.addEventListener("dash:open-workspace", onOpen);
    setup();
    fireEvent.click(row("Coral"));
    more();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Change with AI" }),
    );
    window.removeEventListener("dash:open-workspace", onOpen);
    expect(onOpen.mock.calls[0][0].detail).toEqual({
      key: "role:dashlead",
      making: { kind: "themechange", theme: "Coral", by: "@x" },
    });
  });

  it("Duplicate saves a copy and selects it", () => {
    const { dashApi, ctx } = setup();
    fireEvent.click(row("Bravo"));
    more();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Duplicate" }),
    );
    expect(dashApi.saveTheme).toHaveBeenCalledTimes(1);
    const [appId, key, theme] = dashApi.saveTheme.mock.calls[0];
    expect(appId).toBe("app");
    expect(key).toMatch(/^theme-\d+$/);
    expect(theme).toMatchObject({ name: "Bravo (Copy)", primary: "sky" });
    expect(ctx.changeThemesForApplication).toHaveBeenCalled();
  });

  it("Publish… opens the publish dialog for that theme", () => {
    setup();
    fireEvent.click(row("Bravo"));
    more();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Publish…" }),
    );
    expect(screen.getByTestId("publish")).toHaveTextContent("theme-b");
  });

  it("Delete theme… asks first (naming the dashboards using it), then deletes", async () => {
    const { dashApi } = setup();
    fireEvent.click(row("Bravo"));
    more();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Delete theme…" }),
    );
    const modal = screen.getByTestId("confirmation-modal");
    expect(
      within(modal).getByText(
        "Kitchen Sink uses it and will switch to the app theme. This can't be undone.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByText("Delete"));
    await waitFor(() =>
      expect(dashApi.deleteTheme).toHaveBeenCalledWith(
        "app",
        "theme-b",
        expect.any(Function),
        expect.any(Function),
      ),
    );
  });
});
