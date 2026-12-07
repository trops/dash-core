import React from "react";
import { Button2, Card, ListRow, useDashTokens } from "@trops/dash-react";
import { eventText, runsAfter, thenTriggers } from "../teamDiagram";
import { SendsWorkTo } from "../SendsWorkTo";
import { Field, bold } from "./parts";

/**
 * What "Used in" lists for a bot (DASH-287, from the team diagram's data:
 * BotFlowSummary's runs after / then triggers): its dashboard, the bots
 * it runs after, and the bots that run after it.
 */
export function usedIn(bot, bots = [], workspaces = []) {
  if (!bot) return { ws: null, after: [], then: [] };
  const onTeam =
    bot.workspaceId !== null &&
    bot.workspaceId !== undefined &&
    bot.workspaceId !== "";
  const ws = onTeam
    ? workspaces.find((w) => String(w.id) === String(bot.workspaceId)) || {
        id: bot.workspaceId,
        name: "Its dashboard",
      }
    : null;
  if (!onTeam || bot.role === "lead") return { ws, after: [], then: [] };
  const team = bots.filter(
    (b) => b && String(b.workspaceId) === String(bot.workspaceId),
  );
  const nameOf = (id) => {
    const b = bots.find((x) => x.id === id);
    return b ? b.name : null;
  };
  return {
    ws,
    after: runsAfter(bot, team, nameOf),
    then: thenTriggers(bot.id, team),
  };
}

function Box({ rows, empty, testId }) {
  const t = useDashTokens();
  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-hidden"
      testId={testId}
    >
      {rows.length === 0 ? (
        <div className={`px-3 py-2.5 text-sm ${t.muted}`}>{empty}</div>
      ) : null}
      {rows.map((r, i) => (
        <div key={r.key} className={i ? `border-t ${t.hairline}` : ""}>
          {r.node}
        </div>
      ))}
    </Card>
  );
}

/** Used in: its dashboard team, what runs it, what it hands its work to. */
export const UsedInPage = ({
  bot,
  bots = [],
  workspaces = [],
  onOpenInBotsView = null,
  onChanged = null,
}) => {
  const t = useDashTokens();
  const { ws, after, then } = usedIn(bot, bots, workspaces);
  const isLead = bot.role === "lead";
  const name = bot.name || "This bot";
  const line = (key, title, sub) => ({
    key,
    node: (
      <ListRow
        size="lg"
        className="rounded-none"
        title={
          <>
            {bold(title)}
            {sub ? (
              <span className={`font-normal ${t.muted}`}> · {sub}</span>
            ) : null}
          </>
        }
      />
    ),
  });
  return (
    <div className="flex flex-col gap-4" data-testid="bot-used-in">
      <Field label="Dashboard">
        <Box
          testId="used-in-dashboard"
          empty={`${name} is on no dashboard: you talk to it directly, and it runs on its schedule or when you ask.`}
          rows={
            ws
              ? [
                  {
                    key: "ws",
                    node: (
                      <ListRow
                        size="lg"
                        className="rounded-none"
                        title={
                          <>
                            {bold(ws.name)}
                            <span className={`font-normal ${t.muted}`}>
                              {isLead ? " · its team lead" : " · on its team"}
                            </span>
                          </>
                        }
                        control={
                          onOpenInBotsView ? (
                            <Button2
                              size="sm"
                              title="Open"
                              ariaLabel={`Open ${ws.name}'s Bots view`}
                              className="mr-2"
                              onClick={() => onOpenInBotsView(ws, bot.id)}
                            />
                          ) : null
                        }
                      />
                    ),
                  },
                ]
              : []
          }
        />
      </Field>
      {ws && isLead ? (
        <span className={`text-sm ${t.muted}`}>
          The lead answers questions and drafts bots; other bots don&apos;t
          trigger it.
        </span>
      ) : null}
      {ws && !isLead ? (
        <>
          <Field label="Runs after">
            <Box
              testId="used-in-after"
              empty="Nothing: it runs on its schedule or when you ask."
              rows={after.map((a, i) =>
                line(
                  `a${i}`,
                  `${a.name}${a.offTeam ? " (other dashboard)" : ""}`,
                  eventText(a.event),
                ),
              )}
            />
          </Field>
          <Field label="Then triggers">
            <Box
              testId="used-in-then"
              empty="Nothing yet: no bot runs after this one."
              rows={then.map((x, i) =>
                line(`t${i}`, x.name, eventText(x.event)),
              )}
            />
          </Field>
          <Field
            label="Sends its work to"
            hint="Each change here saves right away, apart from Save."
          >
            <div className={t.text}>
              <SendsWorkTo bot={bot} bots={bots} onChanged={onChanged} />
            </div>
          </Field>
        </>
      ) : null}
    </div>
  );
};

export default UsedInPage;
