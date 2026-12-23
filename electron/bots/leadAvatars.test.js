const { AVATARS, freeAvatar } = require("./leadAvatars");
const { planEnsureLead } = require("./teamLeads");

describe("leadAvatars", () => {
  it("gives one no other bot has; the least used once all are taken", () => {
    expect(freeAvatar([])).toBe(AVATARS[0]);
    expect(
      freeAvatar([{ avatar: AVATARS[0] }, { avatar: "initials" }, {}]),
    ).toBe(AVATARS[1]);
    const all = AVATARS.map((avatar) => ({ avatar }));
    expect(freeAvatar([...all, { avatar: AVATARS[0] }])).toBe(AVATARS[1]);
  });

  it("a new lead has one", () => {
    const plan = planEnsureLead({
      bots: [{ id: "b", avatar: AVATARS[0] }],
      workspaceId: 7,
      dashboardName: "Probe",
    });
    expect(plan.definition.avatar).toBe(AVATARS[1]);
  });

  it("a lead from before gets one; one the user picked stays", () => {
    const lead = {
      id: "l",
      role: "lead",
      workspaceId: 7,
      name: "Pat",
      namedFor: "Probe",
    };
    const plan = (bots) =>
      planEnsureLead({ bots, workspaceId: 7, dashboardName: "Probe" });
    expect(plan([lead]).avatar).toBe(AVATARS[0]);
    expect(plan([{ ...lead, avatar: "initials" }]).avatar).toBeUndefined();
  });
});
