/** Pictures in a lead's conversation (lead workspace LW-PIC). */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { usePictureInput } from "./pictureInput";
import { YouMessage } from "../Create/YouMessage";
import { askTeamLead } from "../../utils/leadAsk";
import { reopenedQuestion, leadQuestion } from "../Create/askThread";

const png = (name = "shot.png") => new File(["x"], name, { type: "image/png" });
let sent;
const Box = ({ on = true }) => {
  const pics = usePictureInput(on);
  return (
    <div data-testid="box" {...pics.dropProps}>
      {pics.overlay}
      {pics.strip}
      {pics.button}
      <button
        type="button"
        disabled={!pics.ready}
        onClick={() => {
          sent = pics.take();
        }}
      >
        Send
      </button>
    </div>
  );
};

beforeEach(() => {
  sent = null;
  let n = 0;
  window.mainApi = {
    bots: {
      keepPicture: jest.fn(async () => ({ file: `pic_${(n += 1)}aaaaaa` })),
      picture: jest.fn(async () => "data:image/png;base64,xx"),
    },
  };
  // jsdom doesn't load pictures: say it's small.
  global.Image = class {
    constructor() {
      this.naturalWidth = 100;
      this.naturalHeight = 100;
    }
    set src(_v) {
      setTimeout(() => this.onload(), 0);
    }
  };
});
afterEach(() => {
  delete window.mainApi;
});

const drag = (files) => ({ dataTransfer: { types: ["Files"], files } });

test("dropping one shows where, adds it small, and it's sent", async () => {
  render(<Box />);
  const box = screen.getByTestId("box");
  fireEvent.dragOver(box, drag([]));
  expect(screen.getByText("Drop a picture here")).toBeInTheDocument();
  fireEvent.drop(box, drag([png()]));
  expect(screen.queryByText("Drop a picture here")).toBeNull();
  expect(await screen.findByAltText("shot.png")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Send"));
  expect(sent).toEqual([{ file: "pic_1aaaaaa", label: "shot.png" }]);
  expect(screen.queryByAltText("shot.png")).toBeNull();
});

test("the + adds one, ✕ takes it off", async () => {
  render(<Box />);
  fireEvent.change(screen.getByLabelText("Choose pictures"), {
    target: { files: [png()] },
  });
  await screen.findByAltText("shot.png");
  fireEvent.click(screen.getByLabelText("Remove shot.png"));
  expect(screen.queryByAltText("shot.png")).toBeNull();
  expect(screen.getByText("Send")).toBeDisabled();
});

test("another kind of file, or a sixth picture, says why", async () => {
  render(<Box />);
  const pick = screen.getByLabelText("Choose pictures");
  fireEvent.change(pick, {
    target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("PNG, JPEG, GIF");
  fireEvent.change(pick, {
    target: { files: [1, 2, 3, 4, 5, 6].map((n) => png(`${n}.png`)) },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Up to 5");
  await waitFor(() =>
    expect(window.mainApi.bots.keepPicture).toHaveBeenCalledTimes(5),
  );
});

test("no + when it's with someone who can't take pictures", () => {
  render(<Box on={false} />);
  expect(screen.queryByLabelText("Choose pictures")).toBeNull();
});

test("the sent message shows its pictures, read back by name", async () => {
  render(
    <YouMessage
      message={{
        text: "Which can start?",
        pictures: [{ file: "pic_9bbbbbb", label: "shot.png" }],
      }}
    />,
  );
  expect(await screen.findByAltText("shot.png")).toBeInTheDocument();
  expect(window.mainApi.bots.picture).toHaveBeenCalledWith("pic_9bbbbbb");
  expect(screen.getByText("Which can start?")).toBeInTheDocument();
});

test("the lead is asked with them; a reopened conversation says one was there", async () => {
  const askWithPictures = jest.fn(async () => ({
    status: "completed",
    output: "Yes.",
  }));
  window.mainApi.bots = { askLead: jest.fn(), askWithPictures };
  await askTeamLead({ botId: "l1", leadName: "Lead" }, "This?", {
    pictures: [{ file: "pic_1", label: "a" }],
    conversationId: "plan_1",
  });
  expect(askWithPictures).toHaveBeenCalledWith("l1", "This?", ["pic_1"], {
    continueConversation: false,
    conversationId: "plan_1",
  });
  expect(window.mainApi.bots.askLead).not.toHaveBeenCalled();
  expect(
    reopenedQuestion(
      [{ who: "you", text: "This?", pictures: [{ file: "pic_1" }] }],
      "And now?",
      6,
      leadQuestion,
    ),
  ).toContain("Me: This? (with a picture, not sent again)");
});
