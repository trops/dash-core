import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AskLeadButton } from "./AskLeadButton";
import { ASK_LEAD_EVENT } from "./aboutJob";

const withLeads = (leads) => {
  window.mainApi = { bots: { listLeads: jest.fn(async () => leads) } };
};
const button = () => screen.getByRole("button", { name: "Ask the lead" });

it("a job an event started (no lead of its own) asks its dashboard's lead", async () => {
  withLeads([{ dashboardId: "1", botId: "lead1" }]);
  const asked = [];
  const on = (e) => asked.push(e.detail.jobId);
  window.addEventListener(ASK_LEAD_EVENT, on);
  render(<AskLeadButton job={{ id: "j26", workspaceId: 1, leadId: null }} />);
  await waitFor(() => expect(button()).toBeEnabled());
  fireEvent.click(button());
  window.removeEventListener(ASK_LEAD_EVENT, on);
  expect(asked).toEqual(["j26"]);
});

it("off where the dashboard has no lead", async () => {
  withLeads([{ dashboardId: "2", botId: "lead2" }]);
  render(<AskLeadButton job={{ id: "j", workspaceId: "1" }} />);
  await waitFor(() => expect(window.mainApi.bots.listLeads).toHaveBeenCalled());
  expect(button()).toBeDisabled();
});
