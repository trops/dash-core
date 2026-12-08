/**
 * Suggested skills on Settings › Skills (bot-skills PRD, DASH-273).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// The suggestions open from the list's line (DASH-299): Review.
import { ThemeContext } from "@trops/dash-react";
import { SkillsPage } from "./SkillsPage";
import { costText, suggestionRequest } from "./SkillSuggestions";

const PATTERN = {
  key: "b1|Short answer|# of # passed # words needs",
  botId: "b1",
  botName: "Brief Bot",
  check: "Short answer",
  reasons: ["544 words: needs 0–60.", "695 words: needs 0–60."],
  hit: 3,
  episodes: 6,
  extraRuns: 3,
  extraTokens: 19400,
  extraSeconds: 130,
  started: false,
};

function setup(data) {
  const skills = {
    list: jest.fn(async () => []),
    suggestions: jest.fn(async () => data),
    actOnSuggestion: jest.fn(async () => ({ started: true })),
    onChanged: jest.fn(() => () => {}),
  };
  window.mainApi = { skills, bots: { list: jest.fn(async () => []) } };
  render(
    <ThemeContext.Provider value={{ currentTheme: {} }}>
      <SkillsPage workspaces={[]} />
    </ThemeContext.Provider>,
  );
  return { skills };
}

afterEach(() => {
  delete window.mainApi;
});

describe("suggested skills", () => {
  it("says which bot keeps failing what, how often and what it cost", async () => {
    setup({ open: [PATTERN], added: [] });
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(
      await screen.findByText(
        /Brief Bot failed “Short answer” in 3 of its last 6 jobs/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Those tries cost 3 extra runs, about 19k tokens and 2 min.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("544 words: needs 0–60.")).toBeInTheDocument();
  });

  it("Make a skill with AI starts it and opens Create with the evidence in the reply box", async () => {
    const { skills } = setup({ open: [PATTERN], added: [] });
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Make a skill with AI" }),
    );
    await waitFor(() =>
      expect(skills.actOnSuggestion).toHaveBeenCalledWith(PATTERN.key, "start"),
    );
    const detail = opened.mock.calls[0][0].detail;
    expect(detail.making).toEqual({ kind: "skill", from: "skills" });
    expect(detail.draft).toBe(suggestionRequest(PATTERN));
    expect(detail.draft).toMatch(/3 of its last 6 jobs/);
    expect(detail.draft).toMatch(/If a skill isn't the right fix/);
    window.removeEventListener("dash:open-workspace", opened);
  });

  it("Dismiss hides it", async () => {
    const { skills } = setup({ open: [PATTERN], added: [] });
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    await waitFor(() =>
      expect(skills.actOnSuggestion).toHaveBeenCalledWith(
        PATTERN.key,
        "dismiss",
      ),
    );
  });

  it("shows whether a skill added for one helped", async () => {
    setup({
      open: [],
      added: [
        {
          key: PATTERN.key,
          botName: "Brief Bot",
          check: "Short answer",
          skills: ["brief-answers"],
          outcome: {
            before: { episodes: 6, firstTryFails: 3, tokensPerEpisode: 12000 },
            after: { episodes: 3, firstTryFails: 0, tokensPerEpisode: 6000 },
          },
        },
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(
      await screen.findByText("No bot keeps failing the same check right now."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("3/6 → 0/3 first tries failed it · -50% tokens per job"),
    ).toBeInTheDocument();
  });

  it("costText", () => {
    expect(costText({ ...PATTERN, extraSeconds: 0 })).toBe(
      "3 extra runs, about 19k tokens",
    );
  });
});
