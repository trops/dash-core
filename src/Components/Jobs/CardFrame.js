/**
 * CardFrame.js: the frame the "waits for you" cards share (a warning box
 * and its heading).
 */
import React, { createContext, useContext } from "react";
import { useStatusTokens } from "@trops/dash-react";

/**
 * True inside a flat section (Settings › Jobs' Needs you, DASH-302): the
 * cards draw without their box, so there's no card in a card.
 */
export const FlatCards = createContext(false);

/** The card's frame: a warning box (none when flat). */
export const Box = ({ testId, children }) => {
  const status = useStatusTokens();
  const flat = useContext(FlatCards);
  if (flat) {
    return (
      <div data-testid={testId} className="flex flex-col gap-3">
        {children}
      </div>
    );
  }
  return (
    <div
      data-testid={testId}
      className={`flex flex-col gap-3 p-4 rounded-lg border ${status.warning.accentBorder} ${status.warning.bg}`}
    >
      {children}
    </div>
  );
};

export const Head = ({ children }) => {
  const status = useStatusTokens();
  return (
    <span className={`text-sm font-semibold ${status.warning.strongText}`}>
      {children}
    </span>
  );
};
