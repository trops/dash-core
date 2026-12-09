/**
 * BotRunButtons — a bot's primary controls (Stop while running, Run now,
 * Turn on / Pause) as one group. (The team diagram's panel that also showed
 * them was removed with the diagram, DASH-307.)
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";

import { BotRunButtons } from "./BotRunControls";

describe("BotRunButtons", () => {
  it("is one group that never shrinks or wraps apart", () => {
    render(
      <BotRunButtons
        run={{ canRun: true, canPause: true, canStop: false, isPaused: false }}
      />,
    );
    const group = screen.getByTestId("bot-run-controls");
    expect(group).toHaveClass("flex-shrink-0", "flex-nowrap");
  });

  it("nothing to show: nothing", () => {
    const { container } = render(
      <BotRunButtons
        run={{ canRun: false, canPause: false, canStop: false }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
