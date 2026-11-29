/**
 * StepMessage — links in a step's prose and handoff card look clickable:
 * the theme's accent color, underline, pointer cursor.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render } from "@testing-library/react";
import { ThemeContext, DASH_ROLES } from "@trops/dash-react";
import { StepProse, HandoffCard } from "./StepMessage";

const withTheme = (accent, ui) =>
  render(
    <ThemeContext.Provider
      value={{ currentTheme: { [DASH_ROLES.accent.key]: accent } }}
    >
      {ui}
    </ThemeContext.Provider>,
  );

const card = {
  status: { label: "Status", word: "Done", tone: null },
  item: { label: "Work item", id: "DASH-1", url: "https://example.com/1" },
  workspace: null,
  summary: null,
  question: null,
  items: [],
  picks: [],
  details: [
    {
      key: "pr",
      label: "PR",
      text: "https://example.com/pr/1",
      url: "https://example.com/pr/1",
      display: "example.com/pr/1",
    },
  ],
  clipped: false,
  fromJob: null,
};

describe("StepProse links", () => {
  it("carry the accent, hover underline and pointer", () => {
    const { container } = withTheme(
      "text-theme-link",
      <StepProse text="See [docs](https://example.com)" />,
    );
    const cls = container.querySelector("a").className;
    expect(cls).toContain("text-theme-link");
    expect(cls).toContain("hover:underline");
    expect(cls).toContain("cursor-pointer");
  });

  it("follow the theme (dark and light)", () => {
    const text = "[docs](https://example.com)";
    const dark = withTheme("text-dark-link", <StepProse text={text} />);
    expect(dark.container.querySelector("a").className).toContain(
      "text-dark-link",
    );
    dark.unmount();
    const light = withTheme("text-light-link", <StepProse text={text} />);
    const cls = light.container.querySelector("a").className;
    expect(cls).toContain("text-light-link");
    expect(cls).not.toContain("text-dark-link");
  });
});

describe("HandoffCard links", () => {
  it("the link and the work item button carry accent and pointer", () => {
    const { getByTestId, container } = withTheme(
      "text-theme-link",
      <HandoffCard card={card} />,
    );
    for (const el of [
      container.querySelector("a"),
      getByTestId("handoff-item-link"),
    ]) {
      expect(el.className).toContain("text-theme-link");
      expect(el.className).toContain("cursor-pointer");
      expect(el.className).toContain("hover:underline");
    }
  });
});
