import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import {
  PROGRAMS,
  PROGRAM_SOURCE_OPTION,
  pickProgram,
  programExplanation,
  programFields,
  programOptions,
  withSetting,
} from "./programView";
import ProgramPicker from "./ProgramPicker";

describe("programView (DASH-221)", () => {
  it("lists the library's programs with what each is for", () => {
    expect(PROGRAMS.some((p) => p.id === "repo-check")).toBe(true);
    expect(programOptions()).toContainEqual({
      value: "repo-check",
      label:
        "Repo Check — Makes sure each repo can still be tested before any work starts.",
    });
    expect(PROGRAM_SOURCE_OPTION.label).toBe(
      "None — run a program instead of an AI",
    );
  });

  it("explains a program in the order a new user reads it", () => {
    const parts = programExplanation("repo-check");
    expect(parts.map((p) => p.title)).toEqual([
      "What it does",
      "What it needs",
      "What it hands on",
      "When it stops the job",
    ]);
    parts.forEach((p) => expect(p.text.length).toBeGreaterThan(15));
    expect(programExplanation("nope")).toEqual([]);
  });

  it("shows each setting with its label, description and default", () => {
    const fields = programFields(pickProgram("repo-check"));
    const baseline = fields.find((f) => f.name === "baseline");
    expect(baseline).toMatchObject({
      type: "select",
      label: "Run the tests",
      value: "picked",
      isDefault: true,
      options: ["picked", "all", "none"],
    });
    fields.forEach((f) => expect(f.description).toBeTruthy());
  });

  it("keeps only settings that differ from the default", () => {
    let step = pickProgram("repo-check");
    step = withSetting(step, "minLevel", "2");
    expect(step).toEqual({ use: "repo-check", with: { minLevel: 2 } });
    step = withSetting(step, "minLevel", "1");
    expect(step).toEqual({ use: "repo-check", with: {} });
    step = withSetting(step, "stopOnDrop", false);
    expect(step.with).toEqual({ stopOnDrop: false });
    expect(pickProgram("nope")).toBeNull();
  });
});

describe("ProgramPicker", () => {
  it("shows the picked program's explanation and settings", () => {
    render(
      <ProgramPicker step={pickProgram("repo-check")} onChange={() => {}} />,
    );
    const box = screen.getByTestId("bot-program-explanation");
    expect(box).toHaveTextContent("What it does");
    expect(box).toHaveTextContent("When it stops the job");
    expect(screen.getByTestId("bot-program-setting-root")).toHaveTextContent(
      "The folder holding Dash's copy of each repo",
    );
  });

  it("with nothing picked, shows no explanation or settings", () => {
    render(<ProgramPicker step={null} onChange={() => {}} />);
    expect(screen.queryByTestId("bot-program-explanation")).toBeNull();
    expect(screen.queryByTestId("bot-program-setting-root")).toBeNull();
  });

  it("a changed setting is handed back as the step", () => {
    const onChange = jest.fn();
    render(
      <ProgramPicker step={pickProgram("repo-check")} onChange={onChange} />,
    );
    const input = screen
      .getByTestId("bot-program-setting-root")
      .querySelector("input");
    fireEvent.change(input, { target: { value: "/work/_repos" } });
    expect(onChange).toHaveBeenLastCalledWith({
      use: "repo-check",
      with: { root: "/work/_repos" },
    });
  });
});
