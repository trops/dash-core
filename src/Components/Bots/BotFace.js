import React from "react";
import { initialsOf } from "../AppPages/botSummary";

/** A bot's mark: its initials on a quiet neutral round. */
export const BotFace = ({ bot, size = 28 }) => (
  <span
    className="bot-face"
    aria-hidden="true"
    style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
  >
    {initialsOf(bot && bot.name)}
  </span>
);

export default BotFace;
