/**
 * The layout editor's gutters (DASH-331, the Layout editor board's marks 20
 * and 21): the compact size pickers the owner kept, what each choice
 * stores, and the gutters with no frame around the grid.
 */
import fs from "fs";
import path from "path";
import {
  COL_SIZE_OPTIONS,
  ROW_SIZE_OPTIONS,
  colSizeValue,
  colTrack,
  rowSizeChange,
  rowSizeValue,
  sizeLabel,
} from "./gutterSizes";

const grid = fs.readFileSync(
  path.join(__dirname, "LayoutGridContainer.js"),
  "utf8",
);

describe("the compact pickers' choices (kept, John 2026-12-18)", () => {
  test("rows: S, G, 1x, 2x, 3x", () => {
    expect(ROW_SIZE_OPTIONS.map((o) => o.label)).toEqual([
      "S",
      "G",
      "1x",
      "2x",
      "3x",
    ]);
  });

  test("columns: G, S and the fractions", () => {
    expect(COL_SIZE_OPTIONS.map((o) => o.label)).toEqual([
      "G",
      "S",
      "1/4",
      "1/3",
      "1/2",
      "2/3",
    ]);
  });

  test("the button shows the current choice", () => {
    expect(sizeLabel(ROW_SIZE_OPTIONS, "fixed-2", "fixed-1")).toEqual({
      label: "2x",
      changed: true,
    });
    expect(sizeLabel(COL_SIZE_OPTIONS, "grow", "grow")).toEqual({
      label: "G",
      changed: false,
    });
  });
});

describe("a row's size: what it shows and what it stores", () => {
  test("reads the stored mode and multiple", () => {
    expect(rowSizeValue({}, 1)).toBe("fixed-1");
    expect(rowSizeValue({ rowModes: { 1: "shrink" } }, 1)).toBe("shrink");
    expect(rowSizeValue({ rowModes: { 2: "grow" } }, 2)).toBe("grow");
    expect(rowSizeValue({ rowHeights: { 1: 2 } }, 1)).toBe("fixed-2");
    expect(rowSizeValue({ rowHeights: { 1: 3 } }, 1)).toBe("fixed-3");
  });

  test("stores what the old sizing buttons stored", () => {
    expect(rowSizeChange("shrink")).toEqual(["shrink", undefined]);
    expect(rowSizeChange("grow")).toEqual(["grow", undefined]);
    expect(rowSizeChange("fixed-1")).toEqual(["fixed", 1]);
    expect(rowSizeChange("fixed-2")).toEqual(["fixed", 2]);
    expect(rowSizeChange("fixed-3")).toEqual(["fixed", 3]);
  });
});

describe("a column's size", () => {
  test("reads the stored mode; none is Grow", () => {
    expect(colSizeValue({}, 1)).toBe("grow");
    expect(colSizeValue({ colModes: { 1: "1/3" } }, 1)).toBe("1/3");
    expect(colSizeValue({ colModes: { 1: "nonsense" } }, 1)).toBe("grow");
  });

  test("its track: a share of the width, a fraction, or its content", () => {
    expect(colTrack("grow")).toBe("minmax(0, 1fr)");
    expect(colTrack("shrink")).toBe("auto");
    expect(colTrack("1/3")).toBe("33.333%");
    expect(colTrack(undefined)).toBe("minmax(0, 1fr)");
  });
});

describe("the gutters in the grid (marks 20 and 21)", () => {
  test("icon buttons and the compact picker, named as before", () => {
    for (const name of [
      "Add row above row ${row}",
      "Add row below row ${row}",
      "Delete row ${row}",
      "Add column before column ${col}",
      "Add column after column ${col}",
      "Delete column ${col}",
    ]) {
      expect(grid).toContain("ariaLabel={`" + name + "`}");
    }
    expect(grid).toMatch(
      /<ButtonIcon3[\s\S]{0,80}icon="trash"[\s\S]{0,60}danger/,
    );
    expect((grid.match(/<GutterSizePicker\b/g) || []).length).toBe(2);
    expect(grid).not.toMatch(/<SelectInput\b/);
  });

  test("no R1 / C1 letter labels (mark 20)", () => {
    expect(grid).not.toMatch(/R\{row\}|C\{col\}/);
  });

  test("no rounded frame around the grid while editing", () => {
    expect(grid).toMatch(
      /className=\{editing \? "overflow-x-clip min-h-24 z-10" : ""\}/,
    );
  });
});
