/**
 * A skill plan on Create's plan card (bot-skills PRD, DASH-270): what it's
 * for, its whole text, who gets it and what leaves their instructions —
 * before the user says yes.
 */
import { isSkillOnly, planName, planRows, skillRows } from "./workspacePlan";
import { countsLine } from "../Create/planChecklist";
import { MAKE_KINDS, makingStart } from "./workspaceStart";

const piece = {
  kind: "skill",
  source: "new",
  name: "life-hq-handoffs",
  description: "How Life HQ bots hand work off.",
  instructions: "1. One hand-off per item.\n2. Urgent only for safety.",
  attachTo: ["Home Bot", "team"],
  replaces: { "Home Bot": "HAND-OFFS\n- One hand-off per item." },
};

describe("skill plan rows", () => {
  it("shows its purpose, its whole text, who gets it and what is taken out", () => {
    const rows = skillRows(piece);
    expect(rows.map((r) => r.main)).toEqual([
      "life-hq-handoffs",
      "Its instructions",
      "Given to",
      "Taken out of Home Bot's instructions",
    ]);
    expect(rows[0].sub).toBe("New skill — How Life HQ bots hand work off.");
    expect(rows[1].sub).toBe(piece.instructions);
    expect(rows[1].skill).toBe(true);
    expect(rows[2].sub).toBe("Home Bot, every bot on the team");
    expect(rows[3].sub).toBe(piece.replaces["Home Bot"]);
  });

  it("are the plan's rows", () => {
    const rows = planRows({ pieces: [piece] });
    expect(rows[0].main).toBe("life-hq-handoffs");
    expect(rows).toHaveLength(4);
  });

  it("a change to one of yours says so", () => {
    expect(skillRows({ ...piece, source: "update" })[0].sub).toMatch(
      /^Your skill, changed/,
    );
  });

  it("a skill plan is named by its skills, even on a dashboard", () => {
    const plan = { pieces: [piece], dashboard: { id: "1", name: "Factory" } };
    expect(isSkillOnly(plan)).toBe(true);
    expect(planName(plan)).toBe("life-hq-handoffs");
    expect(isSkillOnly({ pieces: [piece, { kind: "bot", name: "b" }] })).toBe(
      false,
    );
  });

  it("the plan's line counts it", () => {
    expect(countsLine({ pieces: [piece] })).toBe("1 skill: 1 new");
  });
});

describe("Create offers a skill", () => {
  it("has a skill card and the Skills page's start", () => {
    expect(MAKE_KINDS.map((k) => k.kind)).toContain("skill");
    const start = makingStart({ kind: "skill", from: "skills" });
    expect(start).toBeTruthy();
    expect(JSON.stringify(start)).toMatch(/skill/i);
  });
});
