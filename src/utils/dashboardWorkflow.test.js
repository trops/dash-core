/**
 * DASH-321 — what a dashboard keeps about its workflow: its first bot.
 */
import {
  byHandOn,
  cleanWorkflow,
  onDashboardsChange,
  rememberDashboards,
  scheduleOnlyText,
} from "./dashboardWorkflow";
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

  it("keeps By hand off; on is the default and isn't kept (DASH-321)", () => {
    expect(cleanWorkflow({ byHand: false })).toEqual({ byHand: false });
    expect(cleanWorkflow({ first: "a", byHand: true })).toEqual({ first: "a" });
    expect(cleanWorkflow({ byHand: true })).toBeNull();
    // No first said: the line isn't kept as empty.
    expect("first" in cleanWorkflow({ byHand: false })).toBe(false);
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

describe("By hand, or by asking the lead (DASH-321)", () => {
  afterEach(() => rememberDashboards([]));

  it("on unless the dashboard turned it off", () => {
    expect(byHandOn(null)).toBe(true);
    expect(byHandOn({ id: 1 })).toBe(true);
    expect(byHandOn({ workflow: { first: "a" } })).toBe(true);
    expect(byHandOn({ workflow: { byHand: false } })).toBe(false);
  });

  it("the window knows which dashboards only run on their schedule, and says when that changes", () => {
    const heard = jest.fn();
    const off = onDashboardsChange(heard);
    rememberDashboards([{ id: 1, workflow: { byHand: false } }, { id: 2 }]);
    expect(scheduleOnlyText(1)).toBe("This workflow only runs on its schedule");
    expect(scheduleOnlyText("1")).toBe(
      "This workflow only runs on its schedule",
    );
    expect(scheduleOnlyText(2)).toBeNull();
    expect(scheduleOnlyText(null)).toBeNull();
    expect(heard).toHaveBeenCalledTimes(1);
    // The same again: nothing to say.
    rememberDashboards([{ id: 1, workflow: { byHand: false } }, { id: 2 }]);
    expect(heard).toHaveBeenCalledTimes(1);
    off();
  });
});
