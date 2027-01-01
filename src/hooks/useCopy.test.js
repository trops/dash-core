import fs from "fs";
import path from "path";
import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useCopy } from "./useCopy";

const Copy = ({ text }) => {
  const [title, copy] = useCopy("Copy link");
  return <button onClick={() => copy(text)}>{title}</button>;
};
const press = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button"));
  });

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  delete window.mainApi;
  delete document.execCommand;
});

test("copies with the app's clipboard and says Copied for 2 seconds", async () => {
  const writeText = jest.fn(async () => true);
  window.mainApi = { clipboard: { writeText } };
  render(<Copy text="https://127.0.0.1:3141/mcp" />);
  await press();
  expect(writeText).toHaveBeenCalledWith("https://127.0.0.1:3141/mcp");
  expect(screen.getByRole("button")).toHaveTextContent("Copied");
  act(() => jest.advanceTimersByTime(2000));
  expect(screen.getByRole("button")).toHaveTextContent("Copy link");
});

test("says so when it couldn't copy", async () => {
  window.mainApi = { clipboard: { writeText: async () => false } };
  document.execCommand = () => false;
  render(<Copy text="x" />);
  await press();
  expect(screen.getByRole("button")).toHaveTextContent("Couldn't copy");
});

// The app refuses navigator.clipboard, so a button that uses it copies
// nothing and says nothing (John, 2027-01-01).
test("nothing but copyText uses the browser's clipboard", () => {
  const src = path.join(__dirname, "..");
  const uses = fs
    .readdirSync(src, { recursive: true })
    .map(String)
    .filter((f) => /\.js$/.test(f) && !/\.(test|stories)\.js$/.test(f))
    .filter((f) =>
      // `navigator.clipboard.` is a use; a comment may name it.
      /navigator\.clipboard\s*[.?]\.?\s*\w/.test(
        fs.readFileSync(path.join(src, f), "utf8"),
      ),
    );
  expect(uses).toEqual([path.join("utils", "copyText.js")]);
});
