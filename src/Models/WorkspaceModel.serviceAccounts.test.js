import { WorkspaceModel } from "./WorkspaceModel";
import { DashboardModel } from "./DashboardModel";

jest.mock("../utils/layout", () => ({ getNearestParentWorkspace: () => null }));
jest.mock("../ComponentManager", () => ({
  ComponentManager: {
    componentMap: () => ({}),
    config: () => null,
  },
}));

// The dashboard's account per service (Connections' "Default for this dashboard",
// DASH-335) survives loading and an edit's save.
describe("the dashboard's accounts", () => {
  it("WorkspaceModel keeps them, without empty ones", () => {
    const ws = WorkspaceModel({
      id: 1,
      serviceAccounts: { github: "trops", jira: "" },
    });
    expect(ws.serviceAccounts).toEqual({ github: "trops" });
    expect("serviceAccounts" in WorkspaceModel({ id: 2 })).toBe(false);
  });
  it("DashboardModel keeps them through an edit's save", () => {
    const ws = WorkspaceModel({ id: 1, serviceAccounts: { github: "trops" } });
    expect(new DashboardModel(ws).workspace().serviceAccounts).toEqual({
      github: "trops",
    });
    expect("serviceAccounts" in new DashboardModel({ id: 2 }).workspace()).toBe(
      false,
    );
  });
  it("keeps each team bot's own picks, an empty list too", () => {
    const ws = WorkspaceModel({
      id: 1,
      botAccounts: { b1: { github: "trops-reviewer", jira: "" }, b2: {} },
    });
    expect(ws.botAccounts).toEqual({
      b1: { github: "trops-reviewer" },
      b2: {},
    });
    expect(new DashboardModel(ws).workspace().botAccounts).toEqual({
      b1: { github: "trops-reviewer" },
      b2: {},
    });
    expect("botAccounts" in WorkspaceModel({ id: 2 })).toBe(false);
  });
});
