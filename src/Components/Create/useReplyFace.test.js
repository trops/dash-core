import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { useReplyFace } from "./useReplyFace";

const lead = { botId: "l1", leadName: "Probe Lead" };
const Replies = () => {
  const faceOf = useReplyFace(lead);
  return ["Probe Lead", "Dash Lead", "Planner"].map((name) => (
    <div key={name}>{faceOf(name)}</div>
  ));
};

test("a reply has its bot's avatar; one without has initials", async () => {
  window.mainApi = {
    bots: {
      list: jest.fn(async () => [{ id: "l1", avatar: "cat" }]),
      listDashTeam: jest.fn(async () => [
        { id: "dl", name: "Dash Lead", role: "dashlead", avatar: "mech" },
      ]),
      onListChanged: jest.fn(() => () => {}),
    },
  };
  render(<Replies />);
  await waitFor(() =>
    expect(screen.getAllByTestId("bot-character")).toHaveLength(2),
  );
  expect(screen.getByText("Pl")).toBeTruthy();
  delete window.mainApi;
});
