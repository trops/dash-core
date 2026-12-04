import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { previewHead } from "./previewHead";
import { PreviewOutput } from "./BuildViews";

// The connect dialog opens the providers screen: not what's tested here.
jest.mock("../Settings/sections/ProvidersSection", () => ({
  ProvidersSection: () => null,
}));

describe("previewHead (DASH-256)", () => {
  test("an in-place change is an update, not a new widget", () => {
    const h = previewHead({ mode: "update", displayName: "FS Probe 2" });
    expect(h.sub).toMatch(/^Update to your widget/);
    expect(h.sub).not.toMatch(/not in your widgets yet/);
    expect(h.approveLabel).toBe("Looks good — update it everywhere");
  });
  test("a change saved as a new widget stays a new widget", () => {
    expect(previewHead({ mode: "new" }).sub).toBe(
      "New widget · not in your widgets yet",
    );
  });
  test("no change (a new widget)", () => {
    expect(previewHead(null).approveLabel).toBe(
      "Looks good — add it to my widgets",
    );
  });
});

describe("PreviewOutput header (DASH-256)", () => {
  const state = {
    steps: [
      {
        id: "preview:w1",
        kind: "preview",
        piece: "w1",
        status: "needs-you",
        label: "Preview FS Probe 2",
      },
    ],
    made: { w1: {} },
  };
  const pb = { approve: jest.fn(), revise: jest.fn() };
  test("in place: says it's an update", () => {
    render(<PreviewOutput state={state} pb={pb} change={{ mode: "update" }} />);
    const head = screen.getByTestId("workspace-preview");
    expect(head).toHaveTextContent("Update to your widget");
    expect(head).not.toHaveTextContent("not in your widgets yet");
  });
  test("new widget: unchanged", () => {
    render(<PreviewOutput state={state} pb={pb} />);
    expect(screen.getByTestId("workspace-preview")).toHaveTextContent(
      "New widget · not in your widgets yet",
    );
  });
});
