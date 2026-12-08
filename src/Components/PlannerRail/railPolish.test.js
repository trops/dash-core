/**
 * The Planner rail's Lead tab (DASH-292 polish, the Main story): full-width
 * bubbles with no name / model column, "Message <lead>" with Send and the
 * suggestion chips — sent as a new question, never as a plan's answer or a
 * widget fix — and long answer chips that wrap inside the rail.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { AskStep } from "../Create/AskStep";
import { LeadStart } from "../LeadWorkspace/LeadStart";
import { PlanChoices } from "../LeadWorkspace/PlanViews";
import { LeadLayoutContext } from "../LeadWorkspace/leadLayoutContext";
import { railChipsShown } from "../LeadWorkspace/leadHelpers";
import { RAIL_STARTERS } from "./plannerRailView";
import { AppContext } from "../../Context/App/AppContext";

jest.mock("../Settings/sections/ProvidersSection", () => ({
  ProvidersSection: () => <div data-testid="providers-section" />,
}));
jest.mock("../../hooks/useRegistryUsername", () => ({
  useRegistryUsername: () => null,
}));

const team = [{ id: "b_planner", role: "planner", name: "Planner" }];
function api() {
  window.mainApi = {
    bots: {
      listDashTeam: jest.fn().mockResolvedValue(team),
      onStream: jest.fn(() => 1),
      removeListener: jest.fn(),
      run: jest.fn().mockResolvedValue({
        status: "completed",
        model: "claude-opus-4-8",
        usage: { inputTokens: 1000, outputTokens: 100 },
        cost: { usd: 0, includedInPlan: true },
        output: "Nothing ran today.",
      }),
      saveCreateRecent: jest.fn().mockResolvedValue({ id: "plan_q1" }),
      getCreateRecent: jest.fn().mockResolvedValue(null),
      listCreateRecent: jest.fn().mockResolvedValue([]),
      onCreateRecent: jest.fn(() => 3),
    },
    drafts: { list: jest.fn().mockResolvedValue([]) },
  };
  return window.mainApi.bots;
}
afterEach(() => {
  delete window.mainApi;
});

const inRail = (ui) => (
  <LeadLayoutContext.Provider value="rail">{ui}</LeadLayoutContext.Provider>
);

describe("the Lead tab's conversation (AskStep in the rail)", () => {
  test("bubbles without the name and model column; Message … and Send; the chips", async () => {
    api();
    render(
      inRail(
        <AskStep
          question="What ran?"
          placeholder="Message Probe Lead"
          suggestions={RAIL_STARTERS}
        />,
      ),
    );
    const answer = await screen.findByTestId("ask-answer");
    expect(answer).toHaveTextContent("Nothing ran today.");
    expect(answer.querySelector("[data-chat-label]")).toBeNull();
    expect(answer.querySelector("[data-chat-meta]")).toBeNull();
    expect(screen.getByPlaceholderText("Message Probe Lead")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask" })).toBeNull();
    const chips = screen.getByTestId("rail-suggestions");
    for (const s of RAIL_STARTERS)
      expect(within(chips).getByRole("button", { name: s })).toBeTruthy();
  });

  test("outside the rail it keeps the name, the model line and Ask", async () => {
    api();
    render(<AskStep question="What ran?" />);
    const answer = await screen.findByTestId("ask-answer");
    expect(answer.querySelector("[data-chat-label]")).toHaveTextContent(
      "Planner",
    );
    expect(answer.querySelector("[data-chat-meta]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy();
    expect(screen.queryByTestId("rail-suggestions")).toBeNull();
  });

  test("a chip is a new question: it never goes to takeReply (a plan's answer, a fix)", async () => {
    const bots = api();
    const takeReply = jest.fn(() => true);
    render(
      inRail(
        <AskStep
          question="What ran?"
          suggestions={RAIL_STARTERS}
          takeReply={takeReply}
        />,
      ),
    );
    await screen.findByTestId("ask-answer");
    fireEvent.click(
      within(screen.getByTestId("rail-suggestions")).getByRole("button", {
        name: "Is anything waiting on me?",
      }),
    );
    expect(takeReply).not.toHaveBeenCalled();
    await waitFor(() => expect(bots.run).toHaveBeenCalledTimes(2));
    expect(bots.run.mock.calls[1][1]).toMatch(/Is anything waiting on me\?/);
    await waitFor(() =>
      expect(screen.getAllByTestId("ask-answer")).toHaveLength(2),
    );
    // Typed words still go through takeReply.
    fireEvent.change(screen.getByLabelText("Ask a follow-up"), {
      target: { value: "yes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(takeReply).toHaveBeenCalledWith("yes");
  });
});

describe("railChipsShown — only when a new question is what's wanted", () => {
  test("hidden while a plan asks or waits for its yes, or a widget waits for a look", () => {
    expect(railChipsShown({ rail: true })).toBe(true);
    expect(railChipsShown({ rail: false })).toBe(false);
    expect(railChipsShown({ rail: true, next: "question" })).toBe(false);
    expect(railChipsShown({ rail: true, next: "nothing", plan: {} })).toBe(
      false,
    );
    expect(railChipsShown({ rail: true, planChange: true })).toBe(false);
    expect(railChipsShown({ rail: true, previewWaiting: { id: 1 } })).toBe(
      false,
    );
    expect(railChipsShown({ rail: true, answering: true })).toBe(false);
    expect(railChipsShown({ rail: true, walking: true })).toBe(false);
  });
});

describe("a new conversation in the rail (LeadStart)", () => {
  const ws = (over = {}) => ({
    ask: jest.fn(),
    backToWays: jest.fn(),
    composer: { current: null },
    contact: { name: "Probe Lead" },
    draft: "",
    editByHand: jest.fn(),
    fieldBg: "",
    goesOn: null,
    hairline: "",
    link: "",
    making: null,
    makingShown: false,
    muted: "",
    seedError: null,
    selectedBg: "",
    setDraft: jest.fn(),
    start: { title: "Ask Probe Lead", text: "", starters: [], kinds: null },
    startFrom: jest.fn(),
    startMaking: jest.fn(),
    startsHere: false,
    strong: "",
    ways: null,
    layout: "rail",
    narrow: true,
    ...over,
  });

  test("Message <lead>, Send, and chips that ask", () => {
    const w = ws();
    render(<LeadStart ws={w} />);
    expect(screen.getByPlaceholderText("Message Probe Lead")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "What's running right now?" }),
    );
    expect(w.ask).toHaveBeenCalledWith("What's running right now?");
  });

  test("in the window: Reply and Ask, no chips", () => {
    render(<LeadStart ws={ws({ layout: "modal", narrow: false })} />);
    expect(screen.getByPlaceholderText("Reply")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy();
    expect(screen.queryByTestId("rail-suggestions")).toBeNull();
  });
});

test("a long answer chip wraps inside the rail (its words break, it stays in the column)", () => {
  const long =
    "Use the 24-hour clock with seconds, and the date under it in a smaller size";
  render(
    <AppContext.Provider value={{ providers: {} }}>
      <PlanChoices
        plan={{
          summary: "x",
          questions: [{ question: "Which clock?", options: [long, "12-hour"] }],
        }}
        onAnswer={jest.fn()}
        onSend={jest.fn()}
        onChange={jest.fn()}
      />
    </AppContext.Provider>,
  );
  const chip = screen.getByRole("button", { name: long });
  expect(chip).toHaveClass("max-w-full");
  const words = within(chip).getByText(long);
  expect(words).toHaveClass("whitespace-normal", "break-words");
});
