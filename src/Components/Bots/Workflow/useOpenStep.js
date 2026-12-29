import React, { useState } from "react";
import { StepFlow } from "./StepFlow";
import { checkSel, parseCheckSel } from "./useCheckStep";
import { isJobStep } from "../teamUtils";
import { useStepOnTop } from "./useStepOnTop";

/**
 * The step open on the line (bot-teams TEAM-018 AC28, AC29): its flow, the
 * part of its panel a line of it goes to, ‹ › to the steps around it, and
 * the line scrolled to it.
 *
 * @returns {{ flowOf(bot, i), pick(botId), panel, list, spacer }}
 *   `panel`: BotStepPanel's props for all this
 */
export function useOpenStep({ workspace, line, steps, sel, setSel, selBotId }) {
  const [part, setPart] = useState(null); // { botId, at }
  const check = parseCheckSel(sel);
  const at = check
    ? `check:${check.index}`
    : part && sel === `bot:${part.botId}`
      ? part.at
      : null;
  const nameAt = (i) => (line[i] ? line[i].name || "Bot" : null);
  // A helper's step has nothing inside to open (AC36).
  const flowOf = (b, i) =>
    isJobStep(b) ? null : (
      <StepFlow
        bot={b}
        steps={steps}
        workspace={workspace}
        nextBot={nameAt(i + 1)}
        at={at}
        onOpen={(to) => {
          const c = /^check:(\d+)$/.exec(to);
          setPart({ botId: b.id, at: to });
          setSel(c ? checkSel(b.id, Number(c[1])) : `bot:${b.id}`);
        }}
      />
    );
  // Its head closes it, whichever of its checks is open.
  const pick = (id) => {
    setPart(null);
    setSel(id === selBotId ? null : `bot:${id}`);
  };
  const here = line.findIndex((b) => b.id === selBotId);
  const panel = {
    of: line.length,
    workspace,
    nextBot: nameAt(here + 1),
    prevBot: nameAt(here - 1),
    at,
    onGo: (d) => {
      setPart(null);
      setSel(`bot:${line[here + d].id}`);
    },
  };
  return { flowOf, pick, panel, ...useStepOnTop(selBotId) };
}

export default useOpenStep;
