/**
 * GutterSizePicker — the old compact size picker, kept for DASH-331 (John,
 * 2026-12-18), with its old names.
 */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { GutterSizePicker } from "./GutterSizePicker";
import { COL_SIZE_OPTIONS, ROW_SIZE_OPTIONS } from "./gutterSizes";

describe("GutterSizePicker", () => {
  test("a row's button shows its size and opens S / G / 1x / 2x / 3x", () => {
    const onPick = jest.fn();
    render(
      <GutterSizePicker
        kind="row"
        options={ROW_SIZE_OPTIONS}
        value="fixed-1"
        onPick={onPick}
      />,
    );
    const b = screen.getByTitle("Row sizing (click to change)");
    expect(b.textContent).toBe("1x");
    fireEvent.click(b);
    expect(
      screen.getAllByRole("button", { pressed: false }).map((x) => x.title),
    ).toEqual(expect.arrayContaining(["S", "G", "2x", "3x"]));
    fireEvent.click(screen.getByRole("button", { name: "2x" }));
    expect(onPick).toHaveBeenCalledWith("fixed-2");
    expect(screen.queryByRole("button", { name: "3x" })).toBeNull();
  });

  test("a column's button and its fractions", () => {
    const onPick = jest.fn();
    render(
      <GutterSizePicker
        kind="col"
        options={COL_SIZE_OPTIONS}
        value="grow"
        onPick={onPick}
      />,
    );
    fireEvent.click(screen.getByTitle("Column sizing (click to change)"));
    fireEvent.click(screen.getByRole("button", { name: "1/3" }));
    expect(onPick).toHaveBeenCalledWith("1/3");
  });

  test("Escape closes it", () => {
    render(
      <GutterSizePicker
        kind="row"
        options={ROW_SIZE_OPTIONS}
        value="grow"
        onPick={() => {}}
      />,
    );
    fireEvent.click(screen.getByTitle("Row sizing (click to change)"));
    expect(screen.getByRole("group", { name: "Row size" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Row size" })).toBeNull();
  });
});
