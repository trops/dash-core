import React from "react";
import { render } from "@testing-library/react";
import { showListener } from "../../utils/showListener";
import { useShowListener } from "./useShowListener";

const EVENT = "x.Next[11].ticketOpened";
const pages = [
  { id: "work", order: 2, layout: [{ listeners: { onA: [EVENT] } }] },
  { id: "home", order: 0, layout: [{ listeners: {} }, {}] },
  { id: "tickets", order: 1, layout: [{ listeners: { onB: [EVENT] } }] },
];
const Stage = (p) => {
  useShowListener({ workspaceId: 7, pages: () => pages, ...p });
  return null;
};

test("goes to the first page that listens, and stays when this one does", () => {
  const go = jest.fn();
  const { rerender } = render(<Stage pageId="home" go={go} />);
  showListener("7", EVENT);
  expect(go.mock.calls).toEqual([["tickets"]]);
  rerender(<Stage pageId="work" go={go} />);
  showListener(7, EVENT);
  showListener(7, "x.Next[11].other");
  expect(go).toHaveBeenCalledTimes(1);
});

test("never for another dashboard, nor while editing", () => {
  const go = jest.fn();
  const { rerender } = render(<Stage pageId="home" go={go} />);
  showListener(8, EVENT);
  rerender(<Stage pageId="home" go={go} editing />);
  showListener(7, EVENT);
  expect(go).not.toHaveBeenCalled();
});
