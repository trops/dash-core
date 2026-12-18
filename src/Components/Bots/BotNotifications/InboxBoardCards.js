import React, { useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  Paragraph2,
  StatusBadge,
} from "@trops/dash-react";
import { useGoal } from "../../../hooks/useGoals";
import { goalNeedsYou } from "../../Jobs/NeedsYouCards";

/**
 * The lead panel's Inbox cards as the screen map draws them (DASH-330,
 * dash-react ScreenMap Frame.js InboxView): a card with its title, the
 * kind's badge at the right, one line, and its buttons.
 *
 *   folder    "<team> · Job #N wants to start" · Same folder (W3): Wait
 *             for it / Start anyway (bots.waitForFolder / startAnyway)
 *   plan      "<bot> · Job #N · <dashboard>" · Plan: a plan's "You approve"
 *             stop. Approve (its goal's task done) / Open plan (the Jobs
 *             screen at that step)
 *   question  "<bot> · <dashboard>" · Question: a bot's question. Answer
 *             here / Go to <dashboard>
 *
 * Any other need keeps the Inbox's own card (NeedsYouSection).
 */

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}
function goalsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.goals
    : null;
}

/** A plan's stop: a "You approve" after a bot that plans. */
export const isPlanStop = (need, botName) =>
  !!need &&
  (need.kind === "approve" || need.kind === "review") &&
  /plan/i.test(String(botName || ""));

/** The board's card frame: title, badge, line, buttons. */
export const BoardCard = ({
  title,
  badge,
  text,
  outline = false,
  children,
}) => (
  <Card
    {...(outline
      ? { variant: "outline" }
      : { className: "dr-chat-answer", padding: "px-3 py-3" })}
    title={title}
    actions={
      <StatusBadge dot={false} state="warning">
        {badge}
      </StatusBadge>
    }
    testId="inbox-board-card"
  >
    <Paragraph2 padding={false} text={text} />
    <div className="flex flex-row flex-wrap items-center gap-2 mt-2">
      {children}
    </div>
  </Card>
);

/** W3: a job waiting for a folder another team's job works in. */
export const FolderCard = ({ n, onDone }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (fn) => {
    const api = botsApi();
    if (!api || typeof api[fn] !== "function") return;
    setBusy(true);
    setError("");
    try {
      const r = await api[fn](n.jobId);
      if (r && r.error) setError(r.error);
      else if (onDone) onDone(n);
    } catch (e) {
      setError((e && e.message) || "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <BoardCard title={n.title} badge="Same folder" text={n.text}>
      <Button size="sm" disabled={busy} onClick={() => act("waitForFolder")}>
        Wait for it
      </Button>
      <Button2 size="sm" disabled={busy} onClick={() => act("startAnyway")}>
        Start anyway
      </Button2>
      {error ? <span className="text-xs dr-role-faint">{error}</span> : null}
    </BoardCard>
  );
};

/**
 * A job waiting on you: the board's Plan or Question card when its step's
 * checks wait for that (its goal), else `fallback` (the Inbox's own card).
 */
export const JobNeedCard = ({
  n,
  dashboardName = "",
  onOpen,
  onGoTo,
  onAnswer,
  fallback = null,
}) => {
  const { goal, refresh } = useGoal(n.goalId || null);
  const need = goalNeedsYou(goal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const botName = n.botName || (need && need.bot && need.bot.name) || "";
  const number = n.job && n.job.number ? `Job #${n.job.number}` : "";
  const openStep = () =>
    onOpen &&
    onOpen({ jobId: n.jobId, stepId: n.stepId, workspaceId: n.dashboard });
  if (isPlanStop(need, botName)) {
    const approve = async () => {
      const api = goalsApi();
      if (!api || typeof api.taskAction !== "function") return;
      setBusy(true);
      setError("");
      try {
        const r = await api.taskAction(need.task.id, "done");
        if (r && r.error) setError(r.error);
      } catch (e) {
        setError((e && e.message) || "That didn't work.");
      } finally {
        setBusy(false);
        refresh();
      }
    };
    return (
      <BoardCard
        title={[botName, number, dashboardName].filter(Boolean).join(" · ")}
        badge="Plan"
        text={n.planText || n.text}
      >
        <Button size="sm" disabled={busy} onClick={approve}>
          Approve
        </Button>
        <Button2 size="sm" onClick={openStep}>
          Open plan
        </Button2>
        {error ? <span className="text-xs dr-role-faint">{error}</span> : null}
      </BoardCard>
    );
  }
  if (need && need.kind === "ask") {
    return (
      <BoardCard
        outline
        title={[botName, dashboardName].filter(Boolean).join(" · ")}
        badge="Question"
        text={String(need.now.asks || "")}
      >
        <Button2
          size="sm"
          onClick={() => onAnswer && onAnswer({ n, need, refresh })}
        >
          Answer here
        </Button2>
        {n.dashboard && onGoTo ? (
          <Button3 size="sm" onClick={() => onGoTo(n.dashboard)}>
            {`Go to ${dashboardName || "its dashboard"}`}
          </Button3>
        ) : null}
      </BoardCard>
    );
  }
  return fallback;
};
