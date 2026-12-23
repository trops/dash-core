/** A bot's character wherever it shows, and the picker (NAV-014). */
import React, { useState } from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { AVATARS } from "../../../electron/bots/leadAvatars";
import { CHARACTERS } from "./BotCharacter";
import { BotFace } from "./BotFace";
import { BotAvatar } from "./BotAvatar";
import { AvatarField } from "./SettingsPages/AvatarField";

let bots;
let changed;
beforeEach(() => {
  bots = [{ id: "l1", avatar: "cat" }, { id: "b1" }];
  window.mainApi = {
    bots: {
      list: jest.fn(async () => bots),
      listDashTeam: jest.fn(async () => [{ id: "dl", avatar: "mech" }]),
      onListChanged: jest.fn((fn) => {
        changed = fn;
      }),
    },
  };
});
afterEach(() => delete window.mainApi);

test("the characters a lead can get are the ones to pick from", () => {
  expect(AVATARS).toEqual(CHARACTERS);
});

test("known by its id alone; a new pick shows everywhere at once", async () => {
  await act(async () => {
    render(
      <>
        <BotFace bot={{ id: "l1", name: "Planner" }} />
        <BotAvatar bot={{ id: "l1", name: "Planner" }} />
        <BotFace bot={{ id: "b1", name: "Meeting Reminder" }} />
        <BotFace bot={{ id: "dl", name: "Dash Lead" }} />
      </>,
    );
  });
  const shown = () =>
    screen
      .getAllByTestId("bot-character")
      .map((el) => el.getAttribute("data-character"));
  expect(shown()).toEqual(["cat", "cat", "mech"]);
  expect(screen.getByText("MR")).toBeInTheDocument();
  bots = [{ id: "l1", avatar: "star" }, { id: "b1" }];
  await act(async () => changed({}));
  expect(shown()).toEqual(["star", "star", "mech"]);
  bots = [{ id: "l1", avatar: "initials" }];
  await act(async () => changed({}));
  expect(shown()).toEqual(["mech"]);
  expect(screen.getByText("Pl")).toBeInTheDocument();
});

test("still, unless it's given a mood", async () => {
  bots = [{ id: "l2", avatar: "cat" }];
  await act(async () => {
    render(
      <>
        <BotFace bot={{ id: "l2", name: "Pat", avatar: "cat" }} />
        <BotFace bot={{ id: "l2", name: "Pat", avatar: "cat" }} mood="needs" />
      </>,
    );
  });
  expect(
    screen
      .getAllByTestId("bot-character")
      .map((el) => el.getAttribute("data-mood")),
  ).toEqual([null, "needs"]);
});

test("the picker: 18 characters and the initials, one chosen", () => {
  const Form = () => {
    const [value, setValue] = useState(null);
    const [color, setColor] = useState(null);
    return (
      <AvatarField
        name="Planner"
        value={value}
        color={color}
        onChange={setValue}
        onColor={setColor}
      />
    );
  };
  render(<Form />);
  const shapes = screen.getByRole("radiogroup", { name: "Avatar" });
  expect(within(shapes).getAllByRole("radio")).toHaveLength(19);
  // Initials have no colour.
  expect(screen.getByRole("radio", { name: "Red" })).toBeDisabled();
  expect(screen.getByRole("radio", { name: "Initials" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Ghost" }));
  expect(screen.getByRole("radio", { name: "Ghost" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Initials" })).not.toBeChecked();
  expect(screen.getByRole("radio", { name: "Its own color" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Red" }));
  expect(screen.getByRole("radio", { name: "Red" })).toBeChecked();
  expect(screen.getAllByTestId("bot-character")[0]).toHaveAttribute(
    "data-color",
    "red",
  );
});
