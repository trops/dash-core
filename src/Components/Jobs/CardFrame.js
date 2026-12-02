/**
 * CardFrame.js: the frame the "waits for you" cards share (a warning box
 * and its heading).
 */
import React from "react";
import { useStatusTokens } from "@trops/dash-react";

/** The card's frame: a warning box. */
export const Box = ({ testId, children }) => {
  const status = useStatusTokens();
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
