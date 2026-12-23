import React from "react";
import { initialsOf } from "../AppPages/botSummary";
import { BotCharacter } from "./BotCharacter";

/** A bot's mark: its character, or its initials on a quiet neutral round. */
export const BotFace = ({ bot, size = 28, mood = null }) => (
  <BotCharacter bot={bot} size={size} mood={mood}>
    <Initials name={bot && bot.name} size={size} />
  </BotCharacter>
);

export const Initials = ({ name, size = 28 }) => (
  <span
    className="bot-face"
    aria-hidden="true"
    style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
  >
    {initialsOf(name)}
  </span>
);

export default BotFace;
