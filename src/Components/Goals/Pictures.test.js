import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Pictures } from "./Pictures";
import { SequenceEvent } from "./SequenceRow";
import { jobTimeline } from "./jobTimeline";
import { widgetJob } from "../../hooks/useDashboardJobs";
import { pictureKey } from "../../hooks/usePictures";

const pic = (label, file, more = {}) => ({ label, file, ...more });
const goal = {
  id: "goal_coder1",
  flow: {
    kind: "bot-checks",
    botId: "b",
    onFail: "retry",
    steps: [
      { id: "step_work", kind: "bot", name: "Coder", botId: "b" },
      { id: "c1", kind: "check", name: "Before and after pictures taken" },
      { id: "c2", kind: "bot", name: "Looks like the drawing" },
    ],
  },
  tasks: [
    {
      status: "claimed",
      stepId: "step_work",
      round: 2,
      history: [
        { stepId: "step_work", status: "passed", round: 1, at: 1 },
        {
          stepId: "c1",
          status: "passed",
          round: 1,
          pictures: [pic("Before", "pic_a"), pic("After", "pic_b")],
          at: 2,
        },
        {
          stepId: "c2",
          status: "failed",
          botName: "Tester",
          summary: "The screen only has Cancel.",
          round: 1,
          to: "new",
          pictures: [
            pic("Drawing", "pic_d", { goalId: "goal_designer" }),
            pic("After", "pic_b", { goalId: "goal_coder1" }),
          ],
          at: 3,
        },
      ],
    },
  ],
};

beforeEach(() => {
  window.mainApi = {
    goals: {
      picture: jest.fn((g, f) =>
        Promise.resolve(f === "pic_gone" ? null : `data:image/png;base64,${f}`),
      ),
    },
  };
});

test("a failed check shows what it judged, from the step it's kept on", async () => {
  const row = jobTimeline(goal).find((r) => r.type === "failed");
  render(<SequenceEvent row={row} botName="Coder" now={new Date()} />);
  expect((await screen.findByAltText("Drawing")).src).toBe(
    "data:image/png;base64,pic_d",
  );
  expect(window.mainApi.goals.picture).toHaveBeenCalledWith(
    "goal_designer",
    "pic_d",
  );
  screen.getByText("Sent back to Coder with that.");
});

test("a click opens them all large, the cross closes", async () => {
  render(
    <Pictures
      title="DASH-295 · Before and after"
      pictures={[
        { goalId: "goal_x", ...pic("Before", "pic_1") },
        { goalId: "goal_x", ...pic("After", "pic_2", { note: "It opens." }) },
      ]}
    />,
  );
  await screen.findByAltText("After");
  fireEvent.click(screen.getByLabelText("Open Before large"));
  await screen.findByText("DASH-295 · Before and after");
  expect(screen.getAllByAltText("After")).toHaveLength(2);
  fireEvent.click(screen.getByLabelText("Close"));
  await waitFor(() => expect(screen.getAllByAltText("After")).toHaveLength(1));
});

test("one that isn't kept any more says so", async () => {
  render(
    <Pictures pictures={[{ goalId: "goal_x", ...pic("Now", "pic_gone") }]} />,
  );
  await screen.findByText("This picture isn't kept any more.");
});

test("a widget gets a check's and an earlier try's pictures", () => {
  const job = { id: "j", steps: [{ id: "s", botName: "Coder", goalId: "g" }] };
  const urls = {
    [pictureKey({ goalId: "goal_designer", file: "pic_d" })]: "data:d",
  };
  const [step] = widgetJob(job, { g: goal }, [], urls).steps;
  expect(step.checks.sentBack[0].pictures).toEqual([
    { label: "Drawing", note: "", src: "data:d" },
    { label: "After", note: "", src: null },
  ]);
});
