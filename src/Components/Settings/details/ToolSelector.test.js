import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToolSelector } from "./ToolSelector";

it("lists the tools A to Z and ticks the one clicked", () => {
  const onChange = jest.fn();
  const tools = ["search", "getPage", "Fetch", "editPage", "getIssue"];
  render(
    <ToolSelector
      tools={tools.map((name) => ({ name }))}
      selectedTools={["search"]}
      onSelectionChange={onChange}
    />,
  );
  expect(
    screen.getAllByText(/^(search|getPage|Fetch|editPage|getIssue)$/),
  ).toHaveLength(5);
  const text = document.body.textContent;
  const at = ["editPage", "Fetch", "getIssue", "getPage", "search"].map((n) =>
    text.indexOf(n),
  );
  expect(at).toEqual([...at].sort((a, b) => a - b));
  fireEvent.click(screen.getByText("getIssue"));
  expect(onChange).toHaveBeenCalledWith(["search", "getIssue"]);
});
