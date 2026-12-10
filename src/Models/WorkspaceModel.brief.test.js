import { WorkspaceModel } from "./WorkspaceModel";
import { DashboardModel } from "./DashboardModel";

jest.mock("../utils/layout", () => ({ getNearestParentWorkspace: () => null }));
jest.mock("../ComponentManager", () => ({
  ComponentManager: {
    componentMap: () => ({}),
    config: () => null,
  },
}));

// The dashboard brief (DASH-316) lives on the dashboard: it survives
// loading (WorkspaceModel) and an edit's save (DashboardModel).
const BRIEF = {
  goal: "Ship Dash bug fixes.",
  rules: "One ticket per pull request.",
  checks: [{ id: "ci.green", label: "CI is green", on: true }],
};

describe("the dashboard brief on a dashboard", () => {
  it("WorkspaceModel keeps it, cleaned", () => {
    const ws = WorkspaceModel({ id: 1, name: "Code Factory", brief: BRIEF });
    expect(ws.brief).toEqual(BRIEF);
  });
  it("WorkspaceModel leaves out an empty one", () => {
    const ws = WorkspaceModel({ id: 1, name: "Code Factory", brief: null });
    expect("brief" in ws).toBe(false);
    expect(
      "brief" in WorkspaceModel({ id: 1, brief: { goal: " ", checks: [] } }),
    ).toBe(false);
  });
  it("DashboardModel keeps it through an edit's save", () => {
    const ws = WorkspaceModel({ id: 1, name: "Code Factory", brief: BRIEF });
    const saved = new DashboardModel(ws).workspace();
    expect(saved.brief).toEqual(BRIEF);
    expect("brief" in new DashboardModel({ id: 2 }).workspace()).toBe(false);
  });
});
