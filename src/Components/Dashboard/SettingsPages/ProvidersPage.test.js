/**
 * Dashboard settings › Connections (ProvidersPage): Settings › Providers'
 * Used by opens a dashboard here at its service (DASH-342), so the page can
 * start on a service (DASH-335 builds the page on `services`).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProvidersPage } from "./ProvidersPage";

// The service's own setup, saved: it reports the new account's name.
jest.mock("./ConnectAccount", () => ({
  ConnectAccount: ({ onDone }) => (
    <button type="button" onClick={() => onDone("work")}>
      saved
    </button>
  ),
}));

const svc = (type, label, account) => ({
  type,
  label,
  providerClass: "mcp",
  accounts: [{ name: account, isDefaultForType: true }],
  connectors: [],
  saved: account,
  dashboard: account,
  widgets: [
    {
      widgetId: `w-${type}`,
      providerType: type,
      label: `${label} widget`,
      value: "",
      resolved: account,
      needs: false,
    },
  ],
  bots: [],
  missing: false,
});
const services = [
  svc("slack", "Slack", "Slack"),
  svc("github", "GitHub", "trops"),
];

const shown = () =>
  screen
    .getByLabelText(/ account for this dashboard$/)
    .getAttribute("aria-label");

const renderPage = (props = {}) =>
  render(
    <ProvidersPage
      services={services}
      onAccount={jest.fn()}
      onPerWidget={jest.fn()}
      onPerBot={jest.fn()}
      {...props}
    />,
  );

describe("ProvidersPage — the service it opens on", () => {
  it("starts on the first service", () => {
    renderPage();
    expect(shown()).toBe("Slack account for this dashboard");
  });

  it("starts on the service it was opened at", () => {
    renderPage({ initialType: "github" });
    expect(shown()).toBe("GitHub account for this dashboard");
  });

  it("a service the dashboard doesn't have falls back to the first", () => {
    renderPage({ initialType: "jira" });
    expect(shown()).toBe("Slack account for this dashboard");
  });
});

describe("ProvidersPage — + Connect a <service> account (36)", () => {
  it("a service with no account takes the new one as the dashboard's", () => {
    const onAccount = jest.fn();
    const none = { ...svc("slack", "Slack", ""), accounts: [], dashboard: "" };
    renderPage({ services: [none], onAccount });
    fireEvent.click(
      screen.getByRole("button", { name: "+ Connect a Slack account" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "saved" }));
    expect(onAccount).toHaveBeenCalledWith("slack", "work");
    expect(screen.queryByRole("button", { name: "saved" })).toBeNull();
  });

  it("one that has an account keeps it", () => {
    const onAccount = jest.fn();
    renderPage({ onAccount });
    fireEvent.click(
      screen.getByRole("button", { name: "+ Connect a Slack account" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "saved" }));
    expect(onAccount).not.toHaveBeenCalled();
  });
});

describe("ProvidersPage — ⓘ help (John, 2026-12-20)", () => {
  it("Default for this dashboard has an ⓘ that says what it does", () => {
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "About Default for this dashboard" }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "Used by every widget and bot below that hasn't picked its own",
    );
  });
});
