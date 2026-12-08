/**
 * Save as skill and the duplicate finder on Settings › Skills (bot-skills
 * PRD, DASH-272).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { SkillsPage } from "./SkillsPage";
import { paragraphsOf } from "./SkillExtract";

const HANDOFF =
  "HAND-OFFS\n- One hand-off per item.\n- Urgent only for safety.";

function setup() {
  const skills = {
    list: jest.fn(async () => []),
    findShared: jest.fn(async () => [
      {
        text: HANDOFF,
        chars: HANDOFF.length,
        near: true,
        bots: [
          { id: "h", name: "Home Bot", workspaceId: "life", text: HANDOFF },
          {
            id: "s",
            name: "Social Bot",
            workspaceId: "life",
            text: `${HANDOFF} Also say who.`,
          },
        ],
      },
    ]),
    extract: jest.fn(async (def) => ({
      skill: { name: def.name },
      bots: def.bots.map((b) => ({ id: b.id, attached: true, trimmed: true })),
    })),
    onChanged: jest.fn(() => () => {}),
  };
  const bots = {
    list: jest.fn(async () => [
      {
        id: "h",
        name: "Home Bot",
        workspaceId: "life",
        instructions: `You look after the house.\n\n${HANDOFF}\n\nRESULT: short.`,
      },
      { id: "lead", name: "Life HQ Lead", role: "lead", instructions: "x" },
    ]),
  };
  window.mainApi = { skills, bots };
  render(
    <ThemeContext.Provider value={{ currentTheme: {} }}>
      <SkillsPage workspaces={[{ id: "life", name: "Life HQ" }]} />
    </ThemeContext.Provider>,
  );
  return { skills };
}

afterEach(() => {
  delete window.mainApi;
});

describe("paragraphsOf", () => {
  it("splits on blank lines", () => {
    expect(paragraphsOf("a\nb\n\n c \n\n\nd")).toEqual(["a\nb", "c", "d"]);
  });
});

describe("Find shared text", () => {
  it("lists what bots share and makes a skill from it, taking each bot's own copy out", async () => {
    const { skills } = setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "+ New skill ▾" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Find shared text" }));
    expect(await screen.findByText("2 bots share this")).toBeInTheDocument();
    expect(
      screen.getByText("Home Bot · Life HQ, Social Bot · Life HQ"),
    ).toBeInTheDocument();
    expect(screen.getByText("Some copies differ a little")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Make a skill from it" }),
    );
    const form = await screen.findByTestId("skill-extract");
    // Each bot's own copy is shown, the one worded differently says so.
    expect(form).toHaveTextContent("its copy is worded a little differently");
    fireEvent.change(form.querySelector("input"), {
      target: { value: "Life HQ Handoffs" },
    });
    fireEvent.change(form.querySelectorAll("textarea")[0], {
      target: { value: "How Life HQ bots hand work off." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save as skill" }));
    await waitFor(() => expect(skills.extract).toHaveBeenCalled());
    expect(skills.extract.mock.calls[0][0]).toEqual({
      name: "life-hq-handoffs",
      description: "How Life HQ bots hand work off.",
      body: HANDOFF,
      bots: [
        { id: "h", remove: HANDOFF },
        { id: "s", remove: `${HANDOFF} Also say who.` },
      ],
    });
    expect(
      await screen.findByText("Saved life-hq-handoffs: given to 2, trimmed 2."),
    ).toBeInTheDocument();
  });

  it("a bot left unticked keeps its text and doesn't get the skill", async () => {
    const { skills } = setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "+ New skill ▾" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Find shared text" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Make a skill from it" }),
    );
    const form = await screen.findByTestId("skill-extract");
    fireEvent.click(screen.getByLabelText("Social Bot · Life HQ"));
    fireEvent.change(form.querySelector("input"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Save as skill" }));
    await waitFor(() => expect(skills.extract).toHaveBeenCalled());
    expect(skills.extract.mock.calls[0][0].bots).toEqual([
      { id: "h", remove: HANDOFF },
    ]);
  });
});

describe("From a bot", () => {
  it("ticks paragraphs of one bot; they become the skill and leave the bot", async () => {
    const { skills } = setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "+ New skill ▾" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "From a bot…" }));
    const picker = await screen.findByTestId("from-bot");
    const select = picker.querySelector("select");
    // A lead isn't offered.
    expect(
      [...select.querySelectorAll("option")].map((o) => o.textContent),
    ).toEqual(["Choose a bot…", "Home Bot · Life HQ"]);
    fireEvent.change(select, { target: { value: "h" } });
    const boxes = await screen.findAllByRole("checkbox");
    fireEvent.click(boxes[1]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const form = await screen.findByTestId("skill-extract");
    fireEvent.change(form.querySelector("input"), {
      target: { value: "handoffs" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save as skill" }));
    await waitFor(() => expect(skills.extract).toHaveBeenCalled());
    expect(skills.extract.mock.calls[0][0]).toMatchObject({
      name: "handoffs",
      body: HANDOFF,
      bots: [{ id: "h", remove: [HANDOFF] }],
    });
  });
});
