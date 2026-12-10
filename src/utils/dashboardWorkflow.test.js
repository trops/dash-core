/**
 * DASH-321 — what a dashboard keeps about its workflow: its first bot.
 */
import { cleanWorkflow } from "./dashboardWorkflow";
import { WorkspaceModel } from "../Models/WorkspaceModel";

jest.mock("./layout", () => ({ getNearestParentWorkspace: () => null }));
jest.mock("../ComponentManager", () => ({
  ComponentManager: {
    componentMap: () => ({}),
    config: () => null,
  },
}));

describe("cleanWorkflow", () => {
  it("keeps the first bot's id, or null", () => {
    expect(cleanWorkflow({ first: "bot_a" })).toEqual({ first: "bot_a" });
    expect(cleanWorkflow({ first: null })).toEqual({ first: null });
    expect(cleanWorkflow({ first: 3, other: 1 })).toEqual({ first: null });
  });

  it("isn't one: null", () => {
    expect(cleanWorkflow(null)).toBeNull();
    expect(cleanWorkflow("bot_a")).toBeNull();
    expect(cleanWorkflow([])).toBeNull();
  });
});

describe("the workflow on a dashboard", () => {
  it("survives the dashboard model", () => {
    const ws = WorkspaceModel({
      id: 1,
      name: "Probe",
      workflow: { first: "bot_lead" },
    });
    expect(ws.workflow).toEqual({ first: "bot_lead" });
  });

  it("a dashboard without one has none", () => {
    expect("workflow" in WorkspaceModel({ id: 1, name: "Probe" })).toBe(false);
  });
});
