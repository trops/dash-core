import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Pictures } from "./Pictures";
import { SequenceEvent } from "./SequenceRow";
import { jobTimeline } from "./jobTimeline";
import { widgetJob } from "../../hooks/useDashboardJobs";
import { JobPicturesContext, pictureKey } from "../../hooks/usePictures";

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

const two = [
  { goalId: "goal_x", ...pic("Before", "pic_1", { note: "Nothing." }) },
  { goalId: "goal_x", ...pic("After", "pic_2", { note: "It opens." }) },
];
const big = () => within(screen.getByTestId("pictures-large"));

test("a click opens that one large; names, arrows and keys switch", async () => {
  render(<Pictures title="DASH-295 · Before and after" pictures={two} />);
  await screen.findByAltText("After");
  fireEvent.click(screen.getByLabelText("Open Before large"));
  await screen.findByText("DASH-295 · Before and after");
  await waitFor(() => big().getByAltText("Before"));
  expect(big().queryByAltText("After")).toBeNull();
  big().getByText("1 of 2");
  expect(big().getByLabelText("Previous picture").disabled).toBe(true);
  fireEvent.click(big().getByLabelText("Next picture"));
  await waitFor(() => big().getByAltText("After"));
  big().getByText("It opens.");
  fireEvent.keyDown(window, { key: "ArrowRight" });
  big().getByText("2 of 2");
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  await waitFor(() => big().getByAltText("Before"));
  fireEvent.click(big().getByRole("radio", { name: "After" }));
  await waitFor(() => big().getByAltText("After"));
  fireEvent.click(big().getByRole("radio", { name: "Side by side" }));
  big().getByAltText("Before");
  big().getByAltText("After");
  big().getByRole("radio", { name: "Side by side", checked: true });
  fireEvent.click(screen.getByLabelText("Close"));
  await waitFor(() =>
    expect(screen.queryByTestId("pictures-large")).toBeNull(),
  );
});

test("one picture alone has nothing to switch", async () => {
  render(<Pictures title="Coder" pictures={[two[1]]} />);
  fireEvent.click(await screen.findByLabelText("Open After large"));
  await waitFor(() => big().getByAltText("After"));
  big().getByText("It opens.");
  expect(big().queryByRole("radio")).toBeNull();
  expect(big().queryByLabelText("Next picture")).toBeNull();
});

const took = (id, ...pictures) => ({
  id,
  tasks: [{ history: [{ stepId: "step_work", status: "passed", pictures }] }],
});
const kept = {
  // The Designer keeps its own shot of the same screen.
  g0: took("g0", pic("Now", "p_now0")),
  g1: took("g1", pic("Now", "p_now"), pic("Drawing", "p_draw")),
  g2: took("g2", pic("Before", "p_b1"), pic("After", "p_a1")),
  // The Tester looked at pictures kept on other steps.
  g3: took("g3", pic("After", "p_a1", { goalId: "g2" })),
  g4: took("g4", pic("Before", "p_b2"), pic("After", "p_a2")),
};
const shotJob = {
  id: "j",
  item: { id: "DASH-295" },
  steps: Object.keys(kept).map((goalId) => ({ id: goalId, goalId })),
};

test("on a job, the window has all its pictures, each try named", async () => {
  window.mainApi.goals.get = (id) => Promise.resolve(kept[id]);
  render(
    <JobPicturesContext.Provider value={shotJob}>
      <Pictures
        title="DASH-295 · Version control"
        pictures={[
          { goalId: "g2", ...pic("Before", "p_b1") },
          { goalId: "g2", ...pic("After", "p_a1") },
        ]}
      />
    </JobPicturesContext.Provider>,
  );
  fireEvent.click(await screen.findByLabelText("Open After large"));
  await screen.findByText("DASH-295 · Pictures");
  const names = within(big().getByRole("radiogroup", { name: "Picture" }));
  expect(names.getAllByRole("radio").map((r) => r.textContent)).toEqual([
    "Now",
    "Drawing",
    "After · try 1",
    "After · try 2",
  ]);
  big().getByText("3 of 4");
  fireEvent.click(screen.getByLabelText("Close"));
  // Before is the same screen as Now.
  fireEvent.click(screen.getByLabelText("Open Before large"));
  await waitFor(() => big().getByText("1 of 4"));
});

test("one at a time in a widget: the newest, and the job's in the window", async () => {
  const src = (label, note = "") => ({ label, note, src: `data:${label}` });
  render(
    <Pictures
      size="one"
      title="DASH-295 · Before and after"
      pictures={[
        src("Before"),
        { ...src("After", "It opens."), label: "After · try 1" },
      ]}
      job={{
        item: { id: "DASH-295" },
        pictures: [src("Now"), src("Drawing"), src("After", "It opens.")],
      }}
    />,
  );
  screen.getByAltText("After · try 1");
  expect(screen.queryByAltText("Before")).toBeNull();
  fireEvent.click(screen.getByLabelText("Previous picture"));
  screen.getByAltText("Before");
  screen.getByText("1 of 2");
  fireEvent.click(screen.getByRole("radio", { name: "After · try 1" }));
  fireEvent.click(screen.getByLabelText("Open After · try 1 large"));
  await screen.findByText("DASH-295 · Pictures");
  big().getByText("3 of 3");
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
