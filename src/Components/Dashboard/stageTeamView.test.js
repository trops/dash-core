import { teamPlacement } from "./stageTeamView";

const ws = { id: 7, name: "Probe" };

describe("teamPlacement (DASH-290, DASH-329)", () => {
  it("a dashboard, viewed: the team bar", () => {
    expect(teamPlacement({ previewMode: true, workspace: ws })).toEqual({
      strip: true,
    });
  });

  it("every dashboard gets it: a lead-only team or no bots at all", () => {
    expect(
      teamPlacement({ previewMode: true, workspace: ws, team: { bots: [] } }),
    ).toEqual({ strip: true });
  });

  it("a popout counts as viewing", () => {
    expect(teamPlacement({ popout: true, workspace: ws }).strip).toBe(true);
  });

  it("editing the layout, or no dashboard: none", () => {
    expect(teamPlacement({ previewMode: false, workspace: ws })).toEqual({
      strip: false,
    });
    expect(teamPlacement({ previewMode: true, workspace: null })).toEqual({
      strip: false,
    });
  });
});
