import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  BotDraftCard,
  BotQuestions,
  botChatCards,
  builtBotId,
  cardOptions,
  draftRows,
  isBotMaking,
  newBots,
  questionFlow,
} from "./BotQuestionCards";

// The lead's question cards for a new bot (DASH-313, the AddBotLead
// board), drawn from the engine's own shapes: a plan's `questions`
// (electron/bots/teamPlan.js) and its new bot piece. Reaching these in Dash
// Test needs the Planner (a model) to answer, so the board's five states
// are proved here.

const QUESTIONS = [
  {
    question: "What should it be good at?",
    options: [
      "Keeping docs in step with code",
      "Writing release notes",
      "API reference",
    ],
  },
  {
    question: "What can it use?",
    pick: "providers",
    options: ["GitHub: read", "GitHub: push", "Slack: post"],
  },
  {
    question: "How hard should it think?",
    options: ["Quick", "Standard", "Deep"],
  },
];

const DOCS = {
  kind: "bot",
  source: "new",
  name: "Docs",
  instructions:
    "# Docs\n\nKeeps docs in step with code changes.\n- Read the change.",
  skills: ["write-docs"],
  tools: [{ provider: "GitHub", tools: ["read", "push"] }],
  style: "normal",
};

describe("the board's states", () => {
  it("what-for: the first question, its three options as cards", () => {
    render(<BotQuestions questions={QUESTIONS} onAnswer={() => {}} />);
    expect(screen.getByText("What should it be good at?")).toBeInTheDocument();
    for (const o of QUESTIONS[0].options)
      expect(screen.getByText(o)).toBeInTheDocument();
    // Not asked yet: the later questions.
    expect(screen.queryByText("What can it use?")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Show what the lead sent" }),
    ).toBeInTheDocument();
  });

  it("picked-what: the pick is the answer, then What can it use? with ticks and Continue", () => {
    render(<BotQuestions questions={QUESTIONS} onAnswer={() => {}} />);
    fireEvent.click(screen.getByText("Keeping docs in step with code"));
    expect(screen.getByTestId("bot-question-answer")).toHaveTextContent(
      "Keeping docs in step with code",
    );
    expect(screen.getByTestId("bot-question-pick")).toHaveTextContent(
      "What can it use?",
    );
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("how-deep: Continue answers with the ticked ones; then the last question, and all answers go to the Planner together", () => {
    const onAnswer = jest.fn();
    render(<BotQuestions questions={QUESTIONS} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByText("Keeping docs in step with code"));
    // GitHub: read is ticked to start; tick push too.
    fireEvent.click(screen.getByLabelText("GitHub: push"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      screen.getAllByTestId("bot-question-answer").map((x) => x.textContent),
    ).toEqual(["Keeping docs in step with code", "GitHub: read, GitHub: push"]);
    expect(screen.getByText("How hard should it think?")).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Standard"));
    expect(onAnswer).toHaveBeenCalledWith(
      [
        "What should it be good at? — Keeping docs in step with code",
        "What can it use? — GitHub: read, GitHub: push",
        "How hard should it think? — Standard",
      ].join("\n"),
      "Keeping docs in step with code · GitHub: read, GitHub: push · Standard",
    );
  });

  it("spec: the plan's new bot as a bot draft card, Create Docs and Open full settings", () => {
    const create = jest.fn();
    const full = jest.fn();
    render(<BotDraftCard piece={DOCS} onCreate={create} onOpenFull={full} />);
    const card = screen.getByTestId("bot-draft");
    expect(card).toHaveTextContent("Docs");
    expect(card).toHaveTextContent("bot draft");
    expect(card).toHaveTextContent("Keeps docs in step with code changes.");
    expect(card).toHaveTextContent("write-docs");
    expect(card).toHaveTextContent("GitHub: read, push");
    expect(card).toHaveTextContent("Medium thinking, normal answers");
    fireEvent.click(screen.getByRole("button", { name: "Create Docs" }));
    fireEvent.click(screen.getByRole("button", { name: "Open full settings" }));
    expect(create).toHaveBeenCalled();
    expect(full).toHaveBeenCalled();
  });

  it("created: Created and Open settings", () => {
    const open = jest.fn();
    render(<BotDraftCard piece={DOCS} created onOpenSettings={open} />);
    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Docs" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    expect(open).toHaveBeenCalled();
  });
});

describe("what the lead sent, and starting over", () => {
  it("Show what the lead sent shows the card's question as sent", () => {
    render(<BotQuestions questions={QUESTIONS} onAnswer={() => {}} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Show what the lead sent" }),
    );
    const sent = JSON.parse(
      screen.getByTestId("bot-question-sent").textContent,
    );
    expect(sent).toEqual({
      type: "choice",
      question: "What should it be good at?",
      options: QUESTIONS[0].options.map((label) => ({ label })),
    });
  });
  it("Start over, when the conversation can", () => {
    const over = jest.fn();
    render(
      <BotQuestions
        questions={QUESTIONS}
        onAnswer={() => {}}
        onStartOver={over}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(over).toHaveBeenCalled();
  });
});

describe("pure parts", () => {
  it("isBotMaking: the door said bot, or the plan is only new bots", () => {
    expect(isBotMaking({ kind: "bot" }, null)).toBe(true);
    expect(isBotMaking(null, { pieces: [DOCS] })).toBe(true);
    expect(
      isBotMaking(null, { pieces: [DOCS, { kind: "widget", source: "new" }] }),
    ).toBe(false);
    expect(isBotMaking({ kind: "widget" }, { questions: QUESTIONS })).toBe(
      false,
    );
    expect(
      newBots({ pieces: [DOCS, { kind: "bot", source: "yours" }] }),
    ).toEqual([DOCS]);
  });
  it("cardOptions leave out 'I'll type it'", () => {
    expect(
      cardOptions({ question: "Q", options: ["A", "I'll type it myself"] }),
    ).toEqual(["A"]);
  });
  it("questionFlow", () => {
    expect(questionFlow(QUESTIONS, {}).current).toBe(0);
    const f = questionFlow(QUESTIONS, { 0: "a", 1: "b" });
    expect(f.current).toBe(2);
    expect(f.answered.map((x) => x.answer)).toEqual(["a", "b"]);
    expect(questionFlow(QUESTIONS, { 0: "a", 1: "b", 2: "c" }).done).toBe(true);
  });
  it("draftRows", () => {
    expect(draftRows({ name: "X", instructions: "" })).toEqual([
      ["SOUL.md", "—"],
      ["Skills", "None"],
      ["Tools", "None"],
      ["Model", "Your Bots default"],
    ]);
    expect(draftRows({ ...DOCS, style: "thorough" })[3]).toEqual([
      "Model",
      "High thinking, normal answers",
    ]);
  });
  it("builtBotId", () => {
    expect(builtBotId({ bots: [{ id: "b1" }] })).toBe("b1");
    expect(builtBotId({ bots: { 0: { id: "b2" } } })).toBe("b2");
    expect(builtBotId({})).toBeNull();
  });
});

describe("botChatCards (chatSteps)", () => {
  const base = {
    making: { kind: "bot" },
    planActions: { onAnswer: jest.fn(), onStartOver: null },
    buildIt: jest.fn(),
  };
  it("a plan with questions: the question cards", () => {
    const c = botChatCards({
      ...base,
      wp: { plan: { questions: QUESTIONS, pieces: [] }, build: null },
    });
    expect(c.botCards).toBe(true);
    render(c.botCard({ busy: false }));
    expect(screen.getByTestId("bot-questions")).toBeInTheDocument();
  });
  it("a plan that is the bot: the draft card, Create builds it", () => {
    const c = botChatCards({
      ...base,
      wp: { plan: { pieces: [DOCS] }, build: null },
    });
    render(c.botCard({ busy: false }));
    fireEvent.click(screen.getByRole("button", { name: "Create Docs" }));
    expect(base.buildIt).toHaveBeenCalled();
  });
  it("built: the Created card; nothing while busy or for other plans", () => {
    const c = botChatCards({
      ...base,
      wp: { plan: { pieces: [DOCS] }, build: {} },
    });
    expect(c.botCard({ busy: false })).toBeNull();
    render(c.createdCard({ status: "done", bots: [{ id: "b9" }] }));
    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(c.createdCard({ status: "running" })).toBeNull();
    const widget = botChatCards({
      ...base,
      making: null,
      wp: { plan: { pieces: [{ kind: "widget", source: "new" }] } },
    });
    expect(widget.botCards).toBe(false);
  });
});
