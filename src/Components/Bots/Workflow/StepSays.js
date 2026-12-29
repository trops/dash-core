import React, { useEffect, useState } from "react";
import { InputText } from "@trops/dash-react";
import { saysPatch } from "../helperJobs";

/**
 * What a step does, in one plain sentence (bot-teams TEAM-018 AC37): shown
 * under its name on the line and changed here, at the top of its panel.
 * Saved when you leave the box or press Enter.
 */
export function StepSays({ bot, onChange }) {
  const saved = bot.says || "";
  const [text, setText] = useState(saved);
  useEffect(() => setText(saved), [saved, bot.id]);
  const save = () => {
    const v = text.trim();
    if (v !== saved) onChange(saysPatch(bot, v));
  };
  return (
    <InputText
      ariaLabel="What this step does, in one sentence"
      placeholder="What this step does, in one sentence"
      value={text}
      onChange={setText}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && save()}
    />
  );
}

export default StepSays;
