/**
 * On load, a placed widget's settings follow a revised widget's new
 * defaults where the user never changed them (DASH-181).
 */
jest.mock("../utils/layout", () => ({ getNearestParentWorkspace: () => null }));
import { ComponentManager } from "../ComponentManager";
import { LayoutModel } from "./LayoutModel";

const V1 = {
  buttonLabel: {
    type: "text",
    displayName: "Button label",
    defaultValue: "Send to Lead",
  },
  title: { type: "text", displayName: "Title", defaultValue: "Tickets" },
};
const V2 = {
  buttonLabel: {
    type: "text",
    displayName: "Button label",
    defaultValue: "Add factory-dash",
  },
  title: { type: "text", displayName: "Title", defaultValue: "Tickets" },
};

describe("on load (LayoutModel)", () => {
  afterEach(() => jest.restoreAllMocks());
  const mockWidget = (userConfig) => {
    const defaults = Object.fromEntries(
      Object.entries(userConfig).map(([k, f]) => [k, f.defaultValue]),
    );
    jest.spyOn(ComponentManager, "config").mockImplementation((c, obj) => ({
      id: c,
      userConfig,
      userPrefs: { ...defaults, ...((obj && obj.userPrefs) || {}) },
      events: [],
    }));
    jest
      .spyOn(ComponentManager, "map")
      .mockReturnValue({ "ai-built.tickets.Tickets": { type: "widget" } });
    jest
      .spyOn(ComponentManager, "componentMap")
      .mockReturnValue({ "ai-built.tickets.Tickets": { type: "widget" } });
  };
  const item = (over) => ({
    id: 3,
    component: "ai-built.tickets.Tickets",
    type: "widget",
    ...over,
  });

  test("a copy placed under v1 shows v2's label after the widget is revised", () => {
    mockWidget(V1);
    const placed = LayoutModel(item({}), [], 7);
    expect(placed.userPrefsDefaults.buttonLabel).toBe("Send to Lead");
    mockWidget(V2);
    const loaded = LayoutModel(
      item({
        userPrefs: placed.userPrefs,
        userPrefsDefaults: placed.userPrefsDefaults,
      }),
      [],
      7,
    );
    expect(loaded.userPrefs.buttonLabel).toBe("Add factory-dash");
    expect(loaded.defaultChanges).toEqual([]);
  });

  test("a label the user set is kept and offered the new default", () => {
    mockWidget(V2);
    const loaded = LayoutModel(
      item({
        userPrefs: { buttonLabel: "Ship it", title: "Tickets" },
        userPrefsDefaults: { buttonLabel: "Send to Lead", title: "Tickets" },
        userPrefsSet: ["buttonLabel"],
      }),
      [],
      7,
    );
    expect(loaded.userPrefs.buttonLabel).toBe("Ship it");
    expect(loaded.defaultChanges.map((c) => c.key)).toEqual(["buttonLabel"]);
  });
});
