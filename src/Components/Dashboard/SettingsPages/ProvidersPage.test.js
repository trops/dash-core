/**
 * Dashboard settings › Providers: Settings › Providers' Used by opens a
 * dashboard here at its service (DASH-342), so the page can start on a type.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { ProvidersPage } from "./ProvidersPage";

const grouped = new Map([
  ["slack", [{ widgetId: "w1", providerType: "slack", label: "Inbox" }]],
  ["github", [{ widgetId: "w2", providerType: "github", label: "PRs" }]],
]);
const providersByType = new Map([
  ["slack", [{ name: "Slack" }]],
  ["github", [{ name: "trops", isDefaultForType: true }]],
]);

const shown = () =>
  screen
    .getByLabelText(/^Provider for every .* widget$/)
    .getAttribute("aria-label");

describe("ProvidersPage — the type it opens on", () => {
  it("starts on the first type", () => {
    render(
      <ProvidersPage
        grouped={grouped}
        providersByType={providersByType}
        onBulk={jest.fn()}
        onPerWidget={jest.fn()}
      />,
    );
    expect(shown()).toBe("Provider for every slack widget");
  });

  it("starts on the type it was opened at", () => {
    render(
      <ProvidersPage
        initialType="github"
        grouped={grouped}
        providersByType={providersByType}
        onBulk={jest.fn()}
        onPerWidget={jest.fn()}
      />,
    );
    expect(shown()).toBe("Provider for every github widget");
  });

  it("a type the dashboard doesn't have falls back to the first", () => {
    render(
      <ProvidersPage
        initialType="jira"
        grouped={grouped}
        providersByType={providersByType}
        onBulk={jest.fn()}
        onPerWidget={jest.fn()}
      />,
    );
    expect(shown()).toBe("Provider for every slack widget");
  });
});
