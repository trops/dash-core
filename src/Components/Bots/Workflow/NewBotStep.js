import React, { useState } from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Caption,
  Card,
  SectionLabel,
} from "@trops/dash-react";
import { DetailHead } from "./WorkflowParts";
import { outsideBots } from "./workflowModel";
import {
  AddBotsWindow,
  BotChoice,
  choiceOf,
} from "../../Dashboard/SettingsPages/AddBotsWindow";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;
const isLead = (b) => !!b && (b.role === "lead" || b.system === "dash-team");

/**
 * NewBotStep — the right panel of a new bot step (+ › A bot does work;
 * DASH-337, screen map marks 31 and 66, the board's NewBotStep):
 *
 *   "Step N" · "New step"
 *   "Which bot? It lands here, as step N."
 *   Find a bot: yours or the registry   (the Add bots window, mode "step")
 *   + Make a new bot                    (the Create window, Making a bot)
 *   ON THIS TEAM   this team's bots (not its lead), each with Use here;
 *                  "No bots on this team yet besides its lead." when none
 *   ↑ ↓ (move the new step)              Remove step
 *
 * @param {number} n           the step's number
 * @param {object[]} teamBots  this team's bots that can take it (no lead,
 *                             not already a step)
 * @param {object[]} [workspaces]
 * @param {string|number} workspaceId
 * @param {() => void} onFind
 * @param {() => void} onMake
 * @param {(botId) => void} onPick
 * @param {() => void} onUp
 * @param {() => void} onDown
 * @param {boolean} canUp
 * @param {boolean} canDown
 * @param {() => void} onRemove
 */
export function NewBotStep({
  n,
  teamBots = [],
  workspaces = [],
  workspaceId = null,
  onFind,
  onMake,
  onPick,
  onUp,
  onDown,
  canUp = false,
  canDown = false,
  onRemove,
}) {
  const choices = teamBots.map((b) => choiceOf(b, workspaces, workspaceId));
  return (
    <>
      <DetailHead kicker={`Step ${n}`} title="New step" />
      <div className="flex flex-col gap-2" data-testid="workflow-new-step">
        <Caption block>Which bot? It lands here, as step {n}.</Caption>
        <div className="flex flex-row flex-wrap items-center gap-2">
          <Button2 size="sm" onClick={onFind}>
            Find a bot: yours or the registry
          </Button2>
          <Button3 size="sm" onClick={onMake}>
            + Make a new bot
          </Button3>
        </div>
        <SectionLabel>On this team</SectionLabel>
        {choices.length ? (
          <div className="flex flex-col gap-2">
            {choices.map((c) => (
              <BotChoice
                key={c.key}
                bot={c}
                control={
                  <Button2
                    size="sm"
                    title="Use here"
                    ariaLabel={`Use ${c.name} here`}
                    onClick={() => onPick(c.id)}
                  />
                }
              />
            ))}
          </div>
        ) : (
          <Card variant="outline" padding="p-3">
            <Caption block>No bots on this team yet besides its lead.</Caption>
          </Card>
        )}
      </div>
      <div
        className="flex items-center gap-2 pt-3"
        style={{ borderTop: "1px solid var(--hairline)" }}
      >
        <ButtonIcon3
          icon="arrow-up"
          variant="outline"
          size="sm"
          ariaLabel="Move up"
          disabled={!canUp}
          onClick={onUp}
        />
        <ButtonIcon3
          icon="arrow-down"
          variant="outline"
          size="sm"
          ariaLabel="Move down"
          disabled={!canDown}
          onClick={onDown}
        />
        <div className="flex-1" />
        <Button3
          title="Remove step"
          size="sm"
          danger="text"
          onClick={onRemove}
        />
      </div>
    </>
  );
}

/**
 * The Workflow's new bot step: its panel and its Find a bot window.
 * `pending` is { at } (where the step goes in `steps`); `placeBot(bot,
 * at)` puts a bot there; `addBot(opts)` opens Create (useTeamActions).
 * A bot of yours from another team (or none) joins this team first; a
 * registry bot is got through its review in Create, then placed.
 * @returns {{ panel: node|null, finder: node|null }}
 */
export function useNewBotStep({
  workspace,
  workspaces,
  bots,
  line,
  steps,
  pending,
  setPending,
  onRemove,
  placeBot,
  addBot,
}) {
  const [finding, setFinding] = useState(false);
  if (!pending) return { panel: null, finder: null };
  const workspaceId = workspace ? workspace.id : null;
  const at = Math.min(pending.at, steps.length);
  const n = at + 1;
  const teamBots = outsideBots(bots, line).filter((b) => !isLead(b));
  const make = () => {
    setFinding(false);
    addBot({ onMade: (bot) => placeBot(bot, at), step: n });
  };
  const use = async (c) => {
    setFinding(false);
    if (c.registry) {
      addBot({
        registryRef: c.ref,
        onMade: (bot) => placeBot(bot, at),
        step: n,
      });
      return;
    }
    const b = botsApi();
    if (!b || !b.save) return;
    const ws = String(workspaceId);
    await b.save({ id: c.id, workspaceId: ws });
    const fresh = b.get
      ? await Promise.resolve(b.get(c.id)).catch(() => null)
      : null;
    await placeBot(
      { ...(fresh || { id: c.id, name: c.name }), workspaceId: ws },
      at,
    );
  };
  const panel = (
    <NewBotStep
      n={n}
      teamBots={teamBots}
      workspaces={workspaces}
      workspaceId={workspaceId}
      onFind={() => setFinding(true)}
      onMake={make}
      onPick={(id) => {
        const bot = bots.find((x) => x.id === id);
        if (bot) placeBot(bot, at);
      }}
      canUp={at > 0}
      canDown={at < steps.length}
      onUp={() => setPending({ at: at - 1 })}
      onDown={() => setPending({ at: at + 1 })}
      onRemove={onRemove}
    />
  );
  const finder = finding ? (
    <AddBotsWindow
      open
      mode="step"
      step={n}
      workspace={workspace}
      workspaces={workspaces}
      onClose={() => setFinding(false)}
      onMake={make}
      onUse={use}
    />
  ) : null;
  return { panel, finder };
}

export default NewBotStep;
