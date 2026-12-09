/**
 * BotQuestionCards — the lead's question cards for a new bot (DASH-313, the
 * approved "Add · New bot with the lead" board): each question the Planner
 * asks is a card with its options to tap; a pick turns into your answer,
 * on the right, and the next card shows. A question that picks providers is
 * a card of ticks with Continue. When the plan is a new bot, it shows as a
 * "bot draft" card (SOUL.md, Skills, Tools, Model) with Create <name> and
 * Open full settings; once built, Created and Open settings.
 *
 * The cards draw what the engine already sends: the plan's `questions`
 * ([{ question, options?, pick? }], electron/bots/teamPlan.js) and its new
 * bot piece ({ kind: "bot", source: "new", name, instructions, tools,
 * skills?, style?, model? }). Answers go back the way PlanChoices sends
 * them ("question — answer" lines). Nothing here runs a model.
 */
import React, { useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  Checkbox,
  DataList,
  SelectableCard,
  StatusBadge,
  Tag3,
  useDashTokens,
} from "@trops/dash-react";
import {
  answerLines,
  isTypeItOption,
  questionDefault,
} from "../Create/planChecklist";

const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

/** The new bots a plan makes. Pure. */
export function newBots(plan) {
  return list(plan && plan.pieces).filter(
    (p) => p.kind === "bot" && p.source === "new",
  );
}

/**
 * Is this conversation making a bot? Its door said so (Add bot's "Let
 * Planner walk me through it": making.kind "bot"), or its plan is only new
 * bots. Pure.
 */
export function isBotMaking(making, plan) {
  if (making && making.kind === "bot") return true;
  const pieces = list(plan && plan.pieces);
  return pieces.length > 0 && newBots(plan).length === pieces.length;
}

/** The question's options, as the cards show them (no "I'll type it"). */
export function cardOptions(q) {
  const given = list(q && q.options).filter((o) => !isTypeItOption(o));
  if (given.length) return given;
  const d = questionDefault(q);
  return d ? [d] : [];
}

/**
 * Where the cards are: the questions answered so far (with their answers)
 * and the one being asked. Pure.
 * @param {object[]} questions
 * @param {object} picks  { [index]: answer text }
 */
export function questionFlow(questions, picks = {}) {
  const qs = list(questions).filter((q) => q.question);
  const at = qs.findIndex((q, i) => !(picks[i] != null && picks[i] !== ""));
  return {
    questions: qs,
    answered: qs
      .map((q, i) => ({ q, i, answer: picks[i] }))
      .filter((x) => x.answer != null && x.answer !== ""),
    current: at,
    done: qs.length > 0 && at === -1,
  };
}

/** The bot draft card's rows: SOUL.md, Skills, Tools, Model. Pure. */
export function draftRows(piece) {
  const p = piece || {};
  const soul = String(p.instructions || "")
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .filter(Boolean);
  // "# Docs" is its name: the line under it says what it does.
  const what =
    soul.length > 1 && soul[0] === String(p.name || "").trim()
      ? soul[1]
      : soul[0];
  const tools = list(p.tools)
    .map((t) =>
      t.provider
        ? `${t.provider}${list(t.tools).length ? `: ${list(t.tools).join(", ")}` : ""}`
        : null,
    )
    .filter(Boolean);
  const STYLES = { brief: "Quick", normal: "Standard", thorough: "Deep" };
  return [
    ["SOUL.md", what || "—"],
    ["Skills", list(p.skills).join(", ") || "None"],
    ["Tools", tools.join(" · ") || "None"],
    ["Model", (p.style && STYLES[p.style]) || p.model || "Standard"],
  ];
}

/** The id of the bot a finished build saved, or null. Pure. */
export function builtBotId(state) {
  const bots = state && state.bots;
  const all = Array.isArray(bots)
    ? bots
    : bots && typeof bots === "object"
      ? Object.values(bots)
      : [];
  const hit = all.find((b) => b && b.id);
  return hit ? String(hit.id) : null;
}

/** Your answer, on the right (the board's pill). */
export const AnswerPill = ({ text }) => (
  <span className="self-end" data-testid="bot-question-answer">
    <Tag3 text={text} />
  </span>
);

/** A card of the lead's: its question in bold, then what's in it. */
const LeadCard = ({ title, chip = null, accent = false, children, testId }) => {
  const t = useDashTokens();
  return (
    <Card
      variant="outline"
      padding="px-3.5 py-3"
      rounded="rounded-xl"
      className={`self-start w-full max-w-xl ${accent ? "dr-role-accent-soft" : ""}`}
      testId={testId}
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-row items-center justify-between gap-2">
          <span className={`text-sm font-semibold ${t.text}`}>{title}</span>
          {chip}
        </div>
        {children}
      </div>
    </Card>
  );
};

/** One question: its options as cards, three to a row. */
export const BotQuestionCard = ({ q, onPick, spec = false }) => {
  const options = cardOptions(q);
  return (
    <LeadCard title={q.question} testId="bot-question">
      {options.length ? (
        <div className="grid grid-cols-3 gap-2">
          {options.map((o) => (
            <SelectableCard
              key={o}
              label={o}
              align="start"
              selected={false}
              onSelect={() => onPick(o)}
            />
          ))}
        </div>
      ) : null}
      {spec ? <LeadSent q={q} /> : null}
    </LeadCard>
  );
};

/** A question that picks providers: ticks, then Continue. */
export const BotPickCard = ({ q, onPick, spec = false }) => {
  const options = list(q.options);
  const [on, setOn] = useState(() => options.slice(0, 1));
  return (
    <LeadCard title={q.question} testId="bot-question-pick">
      <div className="flex flex-col gap-1.5">
        {options.map((o) => (
          <Checkbox
            key={o}
            label={o}
            checked={on.includes(o)}
            onChange={(v) =>
              setOn((cur) =>
                v
                  ? [...cur.filter((x) => x !== o), o]
                  : cur.filter((x) => x !== o),
              )
            }
          />
        ))}
      </div>
      <div>
        <Button
          size="sm"
          title="Continue"
          disabled={!on.length}
          onClick={() =>
            onPick(options.filter((o) => on.includes(o)).join(", "))
          }
        />
      </div>
      {spec ? <LeadSent q={q} /> : null}
    </LeadCard>
  );
};

/** What the lead sent for a card (the board's "Show what the lead sent"). */
const LeadSent = ({ q }) => {
  const t = useDashTokens();
  const sent = {
    type: q.pick ? q.pick : list(q.options).length ? "choice" : "text",
    question: q.question,
    ...(list(q.options).length
      ? { options: list(q.options).map((label) => ({ label })) }
      : {}),
  };
  return (
    <pre
      className={`m-0 overflow-auto rounded-lg border px-2.5 py-2 font-mono text-xs ${t.hairline} ${t.muted}`}
      data-testid="bot-question-sent"
    >
      {JSON.stringify(sent, null, 2)}
    </pre>
  );
};

/**
 * The questions as the board asks them: one card at a time, each answer a
 * pill under its card. Once every question is answered, the answers go to
 * the Planner together (`onAnswer(text, shown)`), as PlanChoices sends them.
 */
export const BotQuestions = ({ questions, onAnswer, onStartOver = null }) => {
  const [picks, setPicks] = useState({});
  const [spec, setSpec] = useState(false);
  const flow = questionFlow(questions, picks);
  const pick = (i, answer) => {
    const next = { ...picks, [i]: answer };
    setPicks(next);
    const after = questionFlow(questions, next);
    if (after.done) {
      onAnswer(
        answerLines(after.questions, next).join("\n"),
        after.questions.map((_, j) => next[j]).join(" · "),
      );
    }
  };
  const q = flow.current >= 0 ? flow.questions[flow.current] : null;
  return (
    <div className="flex flex-col gap-2.5" data-testid="bot-questions">
      <div className="self-end">
        <Button3
          size="sm"
          title={spec ? "Hide what the lead sent" : "Show what the lead sent"}
          onClick={() => setSpec(!spec)}
        />
      </div>
      {flow.answered.map(({ q: a, i, answer }) => (
        <React.Fragment key={i}>
          <LeadCard title={a.question} testId="bot-question-done" />
          <AnswerPill text={answer} />
        </React.Fragment>
      ))}
      {q ? (
        q.pick === "providers" ? (
          <BotPickCard
            key={flow.current}
            q={q}
            spec={spec}
            onPick={(a) => pick(flow.current, a)}
          />
        ) : (
          <BotQuestionCard
            key={flow.current}
            q={q}
            spec={spec}
            onPick={(a) => pick(flow.current, a)}
          />
        )
      ) : null}
      {onStartOver ? (
        <div>
          <Button3 size="sm" title="Start over" onClick={onStartOver} />
        </div>
      ) : null}
    </div>
  );
};

/**
 * The new bot, drafted: its name and "bot draft", what it is, and Create
 * <name> / Open full settings — or, built, Created and Open settings.
 *
 * @param {object} piece  the plan's new bot
 * @param {() => void} [onCreate]  Yes: build it (null while it starts)
 * @param {() => void} [onOpenFull]  the Add bot window with this draft
 * @param {boolean} [created]
 * @param {() => void} [onOpenSettings]  the bot it made, in Bot settings
 */
export const BotDraftCard = ({
  piece,
  onCreate = null,
  onOpenFull = null,
  created = false,
  onOpenSettings = null,
}) => {
  const name = String((piece && piece.name) || "New bot");
  return (
    <LeadCard
      title={name}
      accent
      chip={<Tag3 text="bot draft" />}
      testId="bot-draft"
    >
      <DataList className="w-full">
        {draftRows(piece).map(([label, value]) => (
          <DataList.Item
            key={label}
            label={label}
            value={value}
            align="start"
            labelWidth="w-28"
            padding="py-0.5"
            divider={false}
          />
        ))}
      </DataList>
      {created ? (
        <div className="flex flex-row items-center gap-2">
          <StatusBadge dot={false} state="success" label="Created" />
          {onOpenSettings ? (
            <Button2 size="sm" title="Open settings" onClick={onOpenSettings} />
          ) : null}
        </div>
      ) : (
        <div className="flex flex-row flex-wrap items-center gap-2">
          <Button
            title={`Create ${name}`}
            disabled={!onCreate}
            onClick={() => onCreate && onCreate()}
          />
          {onOpenFull ? (
            <Button3 title="Open full settings" onClick={onOpenFull} />
          ) : null}
        </div>
      )}
    </LeadCard>
  );
};

/**
 * The Add bot window with a drafted bot in it ("Open full settings"): its
 * name, SOUL.md and services, on the dashboard the conversation is for.
 */
export function openDraftInAddBot(piece, workspaceId = null) {
  if (typeof window === "undefined" || !piece) return;
  const servers = list(piece.tools)
    .map((t) => t.provider)
    .filter(Boolean);
  window.dispatchEvent(
    new CustomEvent("dash:new-bot", {
      detail: {
        workspaceId,
        initial: {
          name: String(piece.name || ""),
          instructions: String(piece.instructions || ""),
          ...(servers.length ? { mcpServers: servers } : {}),
        },
        note: "The lead's draft: change anything, then create it.",
      },
    }),
  );
}

/**
 * What the Lead conversation draws for a new bot (chatSteps): whether its
 * cards are on, the card under the lead's answer (the questions, else the
 * bot draft) and, once a build is done, the Created card.
 */
export function botChatCards({
  wp,
  making,
  wizardOn = false,
  reuseOn = false,
  next = null,
  contact = null,
  planActions = {},
  starting = false,
  walking = false,
  buildIt = null,
}) {
  const botCards =
    !!wp && !!wp.plan && !wizardOn && !reuseOn && isBotMaking(making, wp.plan);
  const draft = botCards ? newBots(wp.plan)[0] || null : null;
  const workspaceId =
    (contact && contact.recipient && contact.recipient.dashboardId) ||
    (making && making.target && making.target.id) ||
    null;
  const botCard = (api) => {
    if (!botCards || wp.build || (api && api.busy) || next === "lost")
      return null;
    if ((wp.plan.questions || []).length) {
      return (
        <BotQuestions
          key={`q:${(wp.step && wp.step.id) || ""}`}
          questions={wp.plan.questions}
          onAnswer={planActions.onAnswer}
          onStartOver={planActions.onStartOver || null}
        />
      );
    }
    return draft ? (
      <BotDraftCard
        piece={draft}
        onCreate={starting || walking ? null : buildIt}
        onOpenFull={() => openDraftInAddBot(draft, workspaceId)}
      />
    ) : null;
  };
  const createdCard = (state) => {
    if (!botCards || !draft || !state || state.status !== "done") return null;
    const id = builtBotId(state);
    return (
      <BotDraftCard
        piece={draft}
        created
        onOpenSettings={
          id
            ? () =>
                window.dispatchEvent(
                  new CustomEvent("dash:open-bot", { detail: { botId: id } }),
                )
            : null
        }
      />
    );
  };
  return { botCards, botCard, createdCard };
}

export default BotQuestions;
