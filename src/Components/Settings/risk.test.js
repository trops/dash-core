import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { SwitchRow } from "./AppSettingsPage";
import { APPROVAL_RISK, BUILTIN_RISK, RISK_LEVELS } from "./risk";
import { APPROVAL_OPTIONS, BUILTIN_OPTIONS } from "./details/botDetailOptions";

describe("risk levels on settings", () => {
  it("a switch shows its level and what could go wrong, its name unchanged", () => {
    render(
      <SwitchRow
        label="Enforce permissions"
        risk="risky"
        riskWhy="Any widget can use every service."
        checked={false}
        onChange={() => {}}
      />,
    );
    expect(screen.getByText("Risky")).toBeInTheDocument();
    expect(
      screen.getByText("Any widget can use every service."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Enforce permissions" }),
    ).toBeInTheDocument();
  });

  it("a safe choice shows no label", () => {
    render(
      <SwitchRow
        label="Enforce permissions"
        risk="safe"
        checked
        onChange={() => {}}
      />,
    );
    expect(screen.queryByText("Safe")).toBeNull();
  });

  it("a setting with no level shows none", () => {
    render(<SwitchRow label="Debug mode" checked onChange={() => {}} />);
    Object.values(RISK_LEVELS).forEach((r) =>
      expect(screen.queryByText(r.label)).toBeNull(),
    );
  });

  it("every choice of a bot's access has a level", () => {
    APPROVAL_OPTIONS.forEach((o) =>
      expect(RISK_LEVELS[APPROVAL_RISK[o.value]]).toBeTruthy(),
    );
    BUILTIN_OPTIONS.forEach((o) =>
      expect(RISK_LEVELS[BUILTIN_RISK[o.value]]).toBeTruthy(),
    );
  });
});
