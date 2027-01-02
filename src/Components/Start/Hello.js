import React from "react";
import { CharacterPicture, useCharacter } from "../Bots/BotCharacter";
import { useDashLead } from "../PlannerRail/useDashLead";

/** Dash Lead saying hello, alive, at the top of the first and home screens. */
export const Hello = ({ children }) => {
  const lead = useCharacter(useDashLead());
  return (
    <div className="ds-hello">
      <CharacterPicture
        type={lead ? lead.type : "flower"}
        color={lead ? lead.color : "green"}
        size={72}
        mood="hello"
      />
      <div>
        <h1 className="ds-title">Hi, I&apos;m Dash Lead</h1>
        <p>{children}</p>
      </div>
    </div>
  );
};
