import React from "react";
import {
  Button2,
  Button3,
  Card,
  ChatAvatar,
  EmptyState,
  FontAwesomeIcon,
  SelectableCard,
  StatusBadge,
} from "@trops/dash-react";
import { BotCharacter } from "../../Bots/BotCharacter";
import { initialsOf } from "../../Bots/TeamStrip";

/**
 * TeamBotsCard — Dashboard settings › Team's Bots card (DASH-334, mark 52):
 * the team's bots as profile tiles, each opening its bot's window; the
 * lead's tile turns the lead off (DASH-337, D8c).
 */

/** A bot's face with its setup dot (56); a paused bot's is grey. */
const TileAvatar = ({ bot, needs, paused = false }) => {
  const why = needs
    ? `Needs something: ${needs}`
    : paused
      ? "Paused"
      : "Has what it needs";
  const state = needs ? "warning" : paused ? "neutral" : "success";
  return (
    <span className="relative inline-flex align-top">
      <BotCharacter bot={bot} size={48}>
        <ChatAvatar className="h-12 w-12 rounded-full text-sm">
          {bot.initials || initialsOf(bot)}
        </ChatAvatar>
      </BotCharacter>
      <span
        role="img"
        aria-label={why}
        title={why}
        data-testid="bot-setup-dot"
        data-state={state}
        className="absolute"
        style={{ right: -4, bottom: -4 }}
      >
        <StatusBadge compact state={state} />
      </span>
    </span>
  );
};

/** The team's bots as profile tiles; a tile opens the bot's window. */
export const BotsCard = ({
  bots,
  loading,
  roles,
  needsOf,
  statusOf,
  onOpen,
  onOpenBotsView,
  onAddBots,
  onTurnOffLead = null,
  // The Dash team's Team page (DASH-340, C5): its own header action (Pause
  // team) in place of Open workflow / + Add to team, and a control under
  // each tile (its Pause).
  headerActions = null,
  under = null,
}) => (
  <Card
    variant="outline"
    title="Bots"
    padding="px-4 py-3"
    testId="team-bots"
    actions={
      headerActions || (
        <div className="flex flex-row items-center gap-3">
          <Button3
            title="Open workflow"
            size="sm"
            disabled={!onOpenBotsView}
            onClick={() => onOpenBotsView && onOpenBotsView()}
          />
          <Button2 title="+ Add to team" size="sm" onClick={onAddBots} />
        </div>
      )
    }
  >
    {bots.length ? (
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}
      >
        {bots.map((b) => {
          const needs = needsOf(b.id);
          // What the Bots page said: a bot that isn't idle says so
          // (Running, Paused, Needs approval…).
          const now = statusOf(b.id);
          const tile = (
            <SelectableCard
              key={b.id}
              icon={
                <TileAvatar bot={b} needs={needs} paused={now === "Paused"} />
              }
              label={b.name || "Untitled bot"}
              description={[
                roles[b.id] || null,
                now && now !== "Idle" ? now : null,
                needs ? "Needs something" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              onSelect={() => onOpen(b.id)}
            />
          );
          if (under) {
            return (
              <div
                key={b.id}
                // The tile fills its column like the others (John,
                // 2026-12-20); what's under it sits centered.
                className="flex flex-col gap-1"
                data-testid="team-bot-tile"
              >
                <div className="flex-1 min-h-0 grid">{tile}</div>
                <div className="self-center">{under(b)}</div>
              </div>
            );
          }
          // The lead's tile turns the lead off (John 2026-12-16, D8c: "Team
          // page, lead's tile"); the lead isn't a workflow step.
          if (b.role !== "lead" || !onTurnOffLead) return tile;
          return (
            <div
              key={b.id}
              // Turn off lead sits inside the tile, so the lead's is the
              // others' size (John, 2026-12-20, 2026-12-25).
              className="relative grid"
              data-testid="team-lead-tile"
            >
              {React.cloneElement(tile, { className: "pb-11" })}
              <Button3
                className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap"
                title="Turn off lead"
                size="sm"
                onClick={() => onTurnOffLead(b)}
              />
            </div>
          );
        })}
      </div>
    ) : loading ? null : (
      <EmptyState
        icon={<FontAwesomeIcon icon="robot" className="h-8 w-8 opacity-50" />}
        title="No bots on this dashboard yet"
        description="+ Add to team adds one of your bots, or makes a new one."
      />
    )}
  </Card>
);
