import React from "react";
import { BotFace } from "../Bots/BotFace";
import { useDashLead } from "../PlannerRail/useDashLead";

/** The avatar beside a reply, by who answered: the same as everywhere else. */
export function useReplyFace(lead) {
  const dashLead = useDashLead();
  return (name) => {
    let id = null;
    if (lead && name === lead.leadName) id = lead.botId;
    else if (dashLead && name === dashLead.name) id = dashLead.id;
    return <BotFace bot={{ id, name }} size={32} />;
  };
}
