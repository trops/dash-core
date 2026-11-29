/**
 * BuildLogRows — a whole row is its toggle (DASH-178; John: not only the
 * tiny chevron): click anywhere on its line (mark, label, side line),
 * Enter or Space; a link or button inside it stays its own.
 */
import React, { useState } from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { BuildLogRow } from "./BuildLogRows";

const ROW = {
  id: "s1",
  label: "Ticket Bot",
  state: "done",
  who: "Ticket Bot",
  side: "6s",
  sub: "Took DASH-142",
  activity: [],
  tries: [],
};

const Row = ({ onLink = () => {} }) => {
  const [open, setOpen] = useState(false);
  return (
    <BuildLogRow
      row={ROW}
      first
      isOpen={open}
      onToggle={() => setOpen(!open)}
      testId="row"
    >
      <button type="button" onClick={onLink}>
        Open conversation
      </button>
    </BuildLogRow>
  );
};

describe("a Build log row as its toggle (DASH-178)", () => {
  it("clicking its label, side line or mark opens and folds it", () => {
    render(<Row />);
    const head = screen.getByTestId("build-log-row-head");
    expect(head).toHaveAttribute("role", "button");
    expect(head).toHaveAttribute("tabindex", "0");
    expect(head).toHaveAttribute("aria-expanded", "false");
    expect(head.className).toMatch(/cursor-pointer/);
    fireEvent.click(screen.getByText("Ticket Bot"));
    expect(head).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Open conversation")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("build-log-row-side"));
    expect(head).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(within(head).getByTestId("step-mark"));
    expect(head).toHaveAttribute("aria-expanded", "true");
  });

  it("Enter and Space toggle it", () => {
    render(<Row />);
    const head = screen.getByTestId("build-log-row-head");
    fireEvent.keyDown(head, { key: "Enter" });
    expect(head).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(head, { key: " " });
    expect(head).toHaveAttribute("aria-expanded", "false");
  });

  it("a button in its open body is its own: the row stays open", () => {
    const onLink = jest.fn();
    render(<Row onLink={onLink} />);
    const head = screen.getByTestId("build-log-row-head");
    fireEvent.click(screen.getByText("Ticket Bot"));
    fireEvent.click(screen.getByText("Open conversation"));
    expect(onLink).toHaveBeenCalled();
    expect(head).toHaveAttribute("aria-expanded", "true");
  });

  it("a row with nothing to open isn't a toggle", () => {
    render(<BuildLogRow row={ROW} first onToggle={() => {}} />);
    const head = screen.getByTestId("build-log-row-head");
    expect(head).not.toHaveAttribute("role");
    expect(head.className).not.toMatch(/cursor-pointer/);
  });
});
