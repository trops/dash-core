import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";

jest.mock("react-dnd", () => ({ useDrag: () => [{}, null] }), {
  virtual: true,
});
jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    map: () => ({
      "trops.github.PullRequests": {
        type: "widget",
        displayName: "Pull requests",
        _sourcePackage: "@trops/github",
      },
      "dash.bots.JobRun": { type: "widget", displayName: "Job run" },
    }),
  },
}));

import {
  LeadOffers,
  botLine,
  leadOfferCards,
  offerLine,
  offerPieces,
  pieceWidgetKey,
} from "./LeadOffers";
import { previewGhost } from "../Dashboard/AddFlows/addFlowStore";
import { ComponentManager } from "../../ComponentManager";

// The lead's suggestions (DASH-315, the AddViaLead board), drawn from the
// engine's own plan shape (electron/bots/teamPlan.js). Reaching them in
// Dash Test needs the Planner (a model) to answer, so the board's two
// states (the suggestions, Preview on dashboard) are proved here.

const PLAN = {
  summary: "Pull requests waiting for review, and a nudger",
  dashboard: { id: 7, name: "Code Factory" },
  questions: [],
  pieces: [
    {
      kind: "widget",
      source: "yours",
      name: "Pull requests",
      package: "@trops/github",
      component: "PullRequests",
      settings: { filter: "review" },
      notes: 'Set to "waiting for review" on dash-core and dash-electron.',
      sample: [
        "fix/DASH-251-formatcount · review requested",
        "fix/DASH-263-style-check · review requested",
      ],
    },
    {
      kind: "bot",
      source: "new",
      name: "Review nudger",
      instructions:
        "# Review nudger\nMessages you about PRs waiting more than 24 h.",
      tools: [{ provider: "GitHub", tools: ["list_pull_requests"] }],
    },
  ],
};

describe("which plans are offers", () => {
  test("a dashboard you have, no questions, widgets you have and new bots", () => {
    const o = offerPieces(PLAN);
    expect(o.dashboard).toEqual({ id: 7, name: "Code Factory" });
    expect(o.widgets.map((p) => p.name)).toEqual(["Pull requests"]);
    expect(o.bots.map((p) => p.name)).toEqual(["Review nudger"]);
  });

  test("anything else stays a plan to build", () => {
    expect(offerPieces({ ...PLAN, dashboard: undefined })).toBeNull();
    expect(
      offerPieces({ ...PLAN, questions: [{ question: "Which repos?" }] }),
    ).toBeNull();
    // A Registry widget (installed by the plan's Yes), a widget to build,
    // or only bots: not offers.
    expect(
      offerPieces({
        ...PLAN,
        pieces: [{ kind: "widget", source: "registry", name: "Weather" }],
      }),
    ).toBeNull();
    expect(
      offerPieces({
        ...PLAN,
        pieces: [...PLAN.pieces, { kind: "widget", source: "new", name: "X" }],
      }),
    ).toBeNull();
    expect(offerPieces({ ...PLAN, pieces: [PLAN.pieces[1]] })).toBeNull();
    expect(offerPieces(null)).toBeNull();
  });

  test("the widget a piece names, and the lines under the cards", () => {
    const map = ComponentManager.map();
    expect(pieceWidgetKey(map, PLAN.pieces[0])).toBe(
      "trops.github.PullRequests",
    );
    expect(pieceWidgetKey(map, { name: "Job run" })).toBe("dash.bots.JobRun");
    expect(pieceWidgetKey(map, { name: "Review queue" })).toBeNull();
    expect(offerLine(PLAN.pieces[0])).toBe(PLAN.pieces[0].notes);
    expect(
      offerLine({ settings: { filter: "review", repos: ["a", "b"] } }),
    ).toBe("filter: review · repos: a, b");
    expect(botLine(PLAN.pieces[1])).toBe(
      "Messages you about PRs waiting more than 24 h.",
    );
  });

  test("chatSteps' switch: off while a build, the wizard or bot cards are on", () => {
    expect(leadOfferCards({ wp: { plan: PLAN } }).offers).toBe(true);
    expect(leadOfferCards({ wp: { plan: PLAN }, wizardOn: true }).offers).toBe(
      false,
    );
    expect(leadOfferCards({ wp: { plan: PLAN }, botCards: true }).offers).toBe(
      false,
    );
    const { offerCard } = leadOfferCards({ wp: { plan: PLAN, build: {} } });
    expect(offerCard({ busy: false })).toBeNull();
  });
});

describe("the cards (the board's suggestions state)", () => {
  let events;
  const on = (e) => events.push([e.type, e.detail]);
  beforeEach(() => {
    events = [];
    window.addEventListener("dash:add-widget", on);
    window.addEventListener("dash:new-bot", on);
    act(() => previewGhost.set(null));
  });
  afterEach(() => {
    window.removeEventListener("dash:add-widget", on);
    window.removeEventListener("dash:new-bot", on);
  });

  test("a widget card, a bot card and Or browse everything", () => {
    render(<LeadOffers offers={offerPieces(PLAN)} />);
    expect(screen.getByText("Pull requests")).toBeInTheDocument();
    expect(screen.getByText("Installed")).toBeInTheDocument();
    expect(screen.getByText(PLAN.pieces[0].notes)).toBeInTheDocument();
    expect(screen.getByText("Review nudger")).toBeInTheDocument();
    expect(
      screen.getByText("Messages you about PRs waiting more than 24 h."),
    ).toBeInTheDocument();
    expect(screen.getByText("Preview on dashboard")).toBeInTheDocument();
    expect(screen.getByText("See the bot")).toBeInTheDocument();
    fireEvent.click(screen.getByText("browse everything"));
    expect(events).toEqual([
      ["dash:add-widget", { workspaceId: 7, open: "gallery" }],
    ]);
  });

  test("Add opens Try with your data with the plan's settings", () => {
    render(<LeadOffers offers={offerPieces(PLAN)} />);
    fireEvent.click(screen.getByLabelText("Add Pull requests"));
    expect(events).toEqual([
      [
        "dash:add-widget",
        {
          workspaceId: 7,
          open: "configure",
          widgetKey: "trops.github.PullRequests",
          settings: { filter: "review" },
        },
      ],
    ]);
  });

  test("a widget Dash can't find by that name: Add searches the gallery", () => {
    const plan = {
      ...PLAN,
      pieces: [{ kind: "widget", source: "yours", name: "Review queue" }],
    };
    render(<LeadOffers offers={offerPieces(plan)} />);
    fireEvent.click(screen.getByLabelText("Add Review queue"));
    expect(events[0][1]).toEqual({
      workspaceId: 7,
      open: "gallery",
      query: "Review queue",
    });
  });

  test("the bot's buttons open Add bot with the lead's draft", () => {
    render(<LeadOffers offers={offerPieces(PLAN)} />);
    fireEvent.click(screen.getByLabelText("Add Review nudger"));
    fireEvent.click(screen.getByText("See the bot"));
    expect(events.map(([type]) => type)).toEqual([
      "dash:new-bot",
      "dash:new-bot",
    ]);
    expect(events[0][1].workspaceId).toBe(7);
    expect(events[0][1].initial.name).toBe("Review nudger");
    expect(events[0][1].initial.mcpServers).toEqual(["GitHub"]);
  });

  // The board's preview state: the widget drawn on the dashboard.
  test("Preview on dashboard puts the widget's ghost there, and takes it off", () => {
    render(<LeadOffers offers={offerPieces(PLAN)} />);
    fireEvent.click(screen.getByText("Preview on dashboard"));
    expect(previewGhost.get()).toEqual({
      workspaceId: 7,
      name: "Pull requests",
      lines: PLAN.pieces[0].sample,
    });
    fireEvent.click(screen.getByText("Preview on dashboard"));
    expect(previewGhost.get()).toBeNull();
  });
});
