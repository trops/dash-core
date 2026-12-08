import { teamPlacement } from "./stageTeamView";

const ws = { id: 7, name: "Probe" };
const lead = { id: "l1", role: "lead" };
const bot = { id: "b1" };

describe("teamPlacement (DASH-290)", () => {
  it("a dashboard with a team, viewed: the strip", () => {
    expect(
      teamPlacement({
        previewMode: true,
        workspace: ws,
        team: { bots: [lead, bot] },
      }),
    ).toEqual({ strip: true, headerActions: false });
  });

  it("a team that is only its lead still gets the (small) strip", () => {
    expect(
      teamPlacement({
        previewMode: true,
        workspace: ws,
        team: { bots: [lead] },
      }),
    ).toEqual({ strip: true, headerActions: false });
  });

  it("no bots at all: Team / Jobs in the header instead", () => {
    expect(
      teamPlacement({ previewMode: true, workspace: ws, team: { bots: [] } }),
    ).toEqual({ strip: false, headerActions: true });
  });

  it("a popout counts as viewing", () => {
    expect(
      teamPlacement({ popout: true, workspace: ws, team: { bots: [bot] } })
        .strip,
    ).toBe(true);
  });

  it("editing the layout: neither", () => {
    expect(
      teamPlacement({
        previewMode: false,
        workspace: ws,
        team: { bots: [bot] },
      }),
    ).toEqual({ strip: false, headerActions: false });
    expect(
      teamPlacement({
        previewMode: true,
        workspace: null,
        team: { bots: [bot] },
      }),
    ).toEqual({ strip: false, headerActions: false });
  });
});
