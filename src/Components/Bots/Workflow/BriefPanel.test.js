import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BriefPanel, briefRow } from "./BriefPanel";

const ASK = "Check my email for important messages.";
const box = () =>
  screen.getByLabelText("What do you want this workflow to do?");
const button = (name) => screen.getByRole("button", { name });

function setup(brief, onSave = jest.fn().mockResolvedValue({})) {
  const setDirty = jest.fn();
  render(
    <BriefPanel
      workspace={{ id: 1, name: "Inbox", brief }}
      onSave={onSave}
      setDirty={setDirty}
    />,
  );
  return { onSave, setDirty };
}

describe("Read the brief (AC34): one box", () => {
  it("the line says its first sentence, or that it's optional", () => {
    expect(briefRow({ goal: `${ASK} Then file them.\nDaily.` })).toEqual({
      title: "Check my email for important messages",
      meta: "The brief. Click to change what you want from this workflow.",
    });
    expect(briefRow({ rules: "Never merge" }).title).toBe("Never merge");
    expect(briefRow(null).title).toBe("Read the brief");
    expect(briefRow(null).meta).toMatch(/^Optional\./);
  });
  it("Save keeps your words; Discard puts them back", async () => {
    const { onSave, setDirty } = setup({ goal: "Old" });
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(button("Save")).toBeDisabled();
    fireEvent.change(box(), { target: { value: "x" } });
    expect(setDirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(button("Discard"));
    expect(box()).toHaveValue("Old");
    expect(setDirty).toHaveBeenLastCalledWith(false);
    fireEvent.change(box(), { target: { value: ASK } });
    fireEvent.click(button("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ goal: ASK }));
  });
  it("an older brief's rules and done checks are in the box, unchanged", () => {
    setup({
      goal: "Ship fixes.",
      rules: "Never merge.",
      checks: [{ id: "ci.green", label: "CI is green", on: true }],
    });
    expect(box()).toHaveValue(
      "Ship fixes.\n\nNever merge.\n\nWhen it's done:\n- CI is green",
    );
    expect(button("Save")).toBeDisabled();
  });
  it("a save that fails says why and keeps the words", async () => {
    setup(null, jest.fn().mockResolvedValue({ error: "Couldn't save." }));
    fireEvent.change(box(), { target: { value: ASK } });
    fireEvent.click(button("Save"));
    expect(await screen.findByText("Couldn't save.")).toBeInTheDocument();
    expect(box()).toHaveValue(ASK);
  });
});
