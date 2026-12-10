/**
 * SpendPage — the bot's Spending cap (DASH-324): No cap, or an amount a Day,
 * Week or Month, saved at once and shown as "$5 a day". The store is a fake
 * bots API that keeps what was saved and reports it back as Spending does.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import {
  SpendPage,
  capHint,
  capOf,
  capText,
  parseAmount,
  amountText,
} from "./SpendPage";

jest.mock("../BotSpending", () => ({ useRecentRuns: () => [] }));

const bot = { id: "b1", name: "Triage" };

/** A bots API keeping caps as the engine does: { amount, period }. */
function fakeBots(initial = null, extra = {}) {
  let saved = initial;
  const api = {
    saved: () => saved,
    setBudget: jest.fn(async (scope, id, cap) => {
      saved = cap;
    }),
    resumeBudget: jest.fn(async () => true),
    spendingSummary: jest.fn(async () => {
      const cap =
        saved === null
          ? null
          : typeof saved === "number"
            ? { amount: saved, period: "month" }
            : saved;
      return {
        month: "2026-12",
        bots: [
          {
            id: "b1",
            name: "Triage",
            usd: 1,
            budget: cap ? cap.amount : null,
            period: cap ? cap.period : null,
            periodUsd: 1,
            ...extra,
          },
        ],
      };
    }),
  };
  window.mainApi = { bots: api };
  return api;
}

afterEach(() => {
  delete window.mainApi;
});

const capButton = () => screen.getAllByRole("button")[1];

describe("SpendPage — the cap's pure parts", () => {
  it("parseAmount takes dollars with cents; nothing else", () => {
    expect(parseAmount("5")).toBe(5);
    expect(parseAmount("2.50")).toBe(2.5);
    expect(parseAmount("$7.5")).toBe(7.5);
    expect(parseAmount(" .75 ")).toBe(0.75);
    expect(parseAmount("2.499")).toBe(2.5);
    for (const bad of ["", "0", "-1", "abc", "5 dollars", "1e3", null]) {
      expect(parseAmount(bad)).toBeNull();
    }
  });

  it("capText says it as the page shows it", () => {
    expect(capText({ amount: 5, period: "day" })).toBe("$5 a day");
    expect(capText({ amount: 30, period: "week" })).toBe("$30 a week");
    expect(capText({ amount: 2.5, period: "month" })).toBe("$2.50 a month");
    expect(capText(null)).toBe("No cap");
    expect(amountText(2.5)).toBe("2.50");
  });

  it("capOf reads a row saved before (no period) as a month", () => {
    expect(capOf({ budget: 20 })).toEqual({ amount: 20, period: "month" });
    expect(capOf({ budget: 5, period: "day" })).toEqual({
      amount: 5,
      period: "day",
    });
    expect(capOf({ budget: null })).toBeNull();
  });

  it("capHint names the period", () => {
    expect(capHint("Triage", null)).toBe("Triage can spend without a limit.");
    expect(capHint("Triage", { budget: 4, period: "day", periodUsd: 1 })).toBe(
      "At the cap, Triage pauses and its jobs wait in your Inbox. About 25% used today.",
    );
    expect(
      capHint("Triage", { budget: 10, period: "week", periodUsd: 5, usd: 9 }),
    ).toMatch(/About 50% used this week\.$/);
  });
});

describe("SpendPage — saving and showing each period", () => {
  it("No cap, then A cap: saves $5 a month and shows the amount and period", async () => {
    const api = fakeBots(null);
    render(<SpendPage bot={bot} />);
    expect(await screen.findByText("Last 7 days")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "No cap" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    expect(screen.queryByLabelText("Cap amount")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "A cap" }));
    await waitFor(() =>
      expect(api.setBudget).toHaveBeenCalledWith("bot", "b1", {
        amount: 5,
        period: "month",
      }),
    );
    await screen.findByRole("button", { name: "$5 a month" });
    expect(screen.getByLabelText("Cap amount")).toHaveValue("5");
    expect(screen.getByLabelText("Cap period")).toHaveValue("month");
  });

  it.each([
    ["day", "5", "$5 a day", "today"],
    ["week", "30", "$30 a week", "this week"],
    ["month", "12.50", "$12.50 a month", "this month"],
  ])("saves an amount a %s and shows it", async (period, typed, shown, now) => {
    const api = fakeBots({ amount: 5, period: "month" });
    render(<SpendPage bot={bot} />);
    const amount = await screen.findByLabelText("Cap amount");
    fireEvent.change(amount, { target: { value: typed } });
    fireEvent.keyDown(amount, { key: "Enter" });
    fireEvent.blur(amount);
    if (period !== "month") {
      fireEvent.change(screen.getByLabelText("Cap period"), {
        target: { value: period },
      });
    }
    await waitFor(() =>
      expect(api.saved()).toEqual({
        amount: Number(typed),
        period,
      }),
    );
    await screen.findByRole("button", { name: shown });
    expect(capButton()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Cap period")).toHaveValue(period);
    expect(
      screen.getByText(new RegExp(`% used ${now}\\.$`)),
    ).toBeInTheDocument();
  });

  it("shows a cap saved before as a month: $20 a month", async () => {
    fakeBots(20);
    render(<SpendPage bot={bot} />);
    await screen.findByRole("button", { name: "$20 a month" });
    expect(screen.getByLabelText("Cap amount")).toHaveValue("20");
    expect(screen.getByLabelText("Cap period")).toHaveValue("month");
  });

  it("an amount that isn't one says so and isn't saved", async () => {
    const api = fakeBots({ amount: 5, period: "day" });
    render(<SpendPage bot={bot} />);
    const amount = await screen.findByLabelText("Cap amount");
    fireEvent.change(amount, { target: { value: "abc" } });
    fireEvent.blur(amount);
    expect(
      screen.getByText("Enter an amount in dollars, like 5 or 2.50."),
    ).toBeInTheDocument();
    expect(api.setBudget).not.toHaveBeenCalled();
  });

  it("No cap clears it", async () => {
    const api = fakeBots({ amount: 5, period: "week" });
    render(<SpendPage bot={bot} />);
    await screen.findByRole("button", { name: "$5 a week" });
    fireEvent.click(screen.getByRole("button", { name: "No cap" }));
    await waitFor(() =>
      expect(api.setBudget).toHaveBeenCalledWith("bot", "b1", null),
    );
    await screen.findByRole("button", { name: "A cap" });
  });

  it("over a day cap: Keep running today", async () => {
    const api = fakeBots({ amount: 2, period: "day" }, { over: true });
    render(<SpendPage bot={bot} />);
    const keep = await screen.findByRole("button", {
      name: "Keep running today",
    });
    expect(
      screen.getByText(
        "Over its cap: Triage won't run until you raise it or keep it running today.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(keep);
    await waitFor(() => expect(api.resumeBudget).toHaveBeenCalledWith("b1"));
  });
});
