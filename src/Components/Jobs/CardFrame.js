/**
 * CardFrame.js: the frame the "waits for you" cards share (a warning box
 * and its heading).
 */
import React, { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { useStatusTokens } from "@trops/dash-react";

/**
 * True inside a flat section (Settings › Jobs' Needs you, DASH-302): the
 * cards draw without their box, so there's no card in a card.
 */
export const FlatCards = createContext(false);

/**
 * The Jobs screen's bottom bar (lead-workspace PRD AC10a): { words,
 * buttons }, the two places in it a card draws into; null anywhere else.
 * There, a card's words (a question, a note) sit above the bar's row and
 * its buttons at the row's right, so they're in view however long the job.
 */
export const BarSlots = createContext(null);
export const useBar = () => useContext(BarSlots);

/** What's in the bar above its buttons. */
export const BarWords = ({ testId, children }) => {
  const bar = useBar();
  if (!bar || !bar.words) return null;
  return createPortal(
    <div data-testid={testId} className="flex flex-col gap-2 pb-3 empty:hidden">
      {children}
    </div>,
    bar.words,
  );
};

/** The bar's buttons for this need. */
export const BarButtons = ({ children }) => {
  const bar = useBar();
  if (!bar || !bar.buttons) return null;
  return createPortal(children, bar.buttons);
};

/** A card button's size: small in a card, the bar's own size in the bar. */
export const useCardButtonSize = () => (useBar() ? undefined : "sm");

/**
 * The card's frame: a warning box (none when flat), its buttons
 * (`actions`) last. In the Jobs screen's bar, its words and its buttons.
 */
export const Box = ({ testId, children, actions = null }) => {
  const status = useStatusTokens();
  const flat = useContext(FlatCards);
  const bar = useBar();
  if (bar) {
    return (
      <>
        <BarWords testId={testId}>{children}</BarWords>
        <BarButtons>{actions}</BarButtons>
      </>
    );
  }
  if (flat) {
    return (
      <div data-testid={testId} className="flex flex-col gap-3">
        {children}
        {actions}
      </div>
    );
  }
  return (
    <div
      data-testid={testId}
      className={`flex flex-col gap-3 p-4 rounded-lg border ${status.warning.accentBorder} ${status.warning.bg}`}
    >
      {children}
      {actions}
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
