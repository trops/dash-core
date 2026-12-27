import { WorkspaceModel } from "./WorkspaceModel";
import { DashboardModel } from "./DashboardModel";
import { applyDashboardSettings } from "../utils/applyDashboardSettings";

jest.mock("../utils/layout", () => ({ getNearestParentWorkspace: () => null }));
jest.mock("../ComponentManager", () => ({
  ComponentManager: {
    componentMap: () => ({}),
    config: () => null,
  },
}));

// Dashboard settings › General › Space between widgets: on unless turned off.
describe("space between widgets", () => {
  it("off survives loading and an edit's save; on isn't stored", () => {
    const off = WorkspaceModel(
      applyDashboardSettings({ id: 1 }, { general: { widgetSpacing: false } }),
    );
    expect(off.widgetSpacing).toBe(false);
    expect(new DashboardModel(off).workspace().widgetSpacing).toBe(false);
    const on = WorkspaceModel(
      applyDashboardSettings(off, { general: { widgetSpacing: true } }),
    );
    expect("widgetSpacing" in on).toBe(false);
    expect("widgetSpacing" in new DashboardModel(on).workspace()).toBe(false);
  });
});
