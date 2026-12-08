import React, { useContext, useMemo, useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  ButtonIcon2,
  ChatMessage,
  FontAwesomeIcon,
  InputText,
  Switch,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import {
  answerLines,
  questionDefault,
  createdFor,
  normalizeType,
  providerPickAnswer,
  providerPickRows,
  removePiece,
} from "../Create/planChecklist";
import {
  ChooseProviderDialog,
  ProviderPick,
  ReadsFrom,
} from "../Create/ProviderPick";
import { useKnownProviders } from "../../hooks/useKnownProviders";
import {
  ConnectDialog,
  InstallReviewDialog,
} from "../Create/PlanChecklistDialogs";
import { PlanChecklistRows, isTypeItOption } from "../Create/PlanParts";
import {
  canBuild,
  isSettingsChange,
  changeStanding,
  isThemeChangeOnly,
  isSkillOnly,
  isThemeOnly,
  newTheme,
  themeChange,
  planLine,
  planName,
  planRows,
  planSubLine,
  whoAsks,
  yesLabel,
  beforeWhy,
  beforeYesLine,
} from "./workspacePlan";
import { planTarget } from "../../utils/teamPlan";
import { planChanges, widgetChangeDetail, widgetChanges } from "./planChanges";
import { useDashboard } from "./useDashboard";
import { ThemePreview } from "../AppPages/ThemePreview";
import { ThemeModel } from "../../Models/ThemeModel";
import { generateCustomTheme } from "../../utils/themeGenerator";
import {
  hasEditorChanges,
  themeByName,
  themeOrigin,
} from "../../utils/themeStanding";
import { themeUseLine, useThemeUse } from "./useThemeUse";
import { useRegistryUsername } from "../../hooks/useRegistryUsername";
import { StepReview } from "./WidgetWizard/StepReview";
import { StepQuestion, WizardAnswer } from "./WidgetWizard/WizardAnswer";
import {
  chosenParts,
  widgetLabel,
  wizardIndex,
} from "./WidgetWizard/widgetSpec";
import { cellPlace } from "./workspaceStart";
import { reuseIndex } from "./WidgetWizard/reuseSpec";

// An answer chip's words: they wrap instead of running out of a narrow
// column (the 400px Planner rail). ButtonIcon keeps its text on one line,
// so the words get their own line breaking (DASH-292).
const AnswerText = ({ text }) => (
  <span className="whitespace-normal break-words text-left">{text}</span>
);

/**
 * The plan in a workspace conversation (lead-workspace release 3a, frames 1,
 * 6): a card in the chat that opens it on the right, the reply choices
 * under the lead's answer, Before it builds, and the plan itself.
 */

/**
 * An output as a card (frame 1): an icon tile, its title and line, and what
 * kind of output it is. In the chat and in the right column's Outputs.
 */
export const OutputCard = ({
  icon = "table-cells-large",
  title,
  sub = "",
  kind = "",
  onClick,
  bordered = true,
  // What a click does, in words beside the arrow ("Open preview").
  go = "",
  testId,
}) => {
  const { muted, strong, hairline, selectedBg, fieldBg, accent } =
    useConfigTokens();
  return (
    <button
      type="button"
      onClick={onClick}
      // It lights up under the pointer (dr-clickable), so it reads as
      // something to click; unbordered, its edge only shows then.
      className={`w-full flex flex-row items-center gap-3 rounded-xl px-4 py-3 text-left border ${bordered ? hairline : "border-transparent"} ${selectedBg} dr-role-surface dr-clickable`}
      data-testid={testId}
    >
      <span
        className={`flex-shrink-0 flex items-center justify-center h-10 w-10 rounded-lg ${fieldBg} dr-role-well ${muted}`}
        aria-hidden="true"
      >
        <FontAwesomeIcon icon={icon} className="h-4 w-4" />
      </span>
      {/* The kind sits over the title, so a narrow column still gives
          the title and its line the full width — they wrap, never squeeze. */}
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        {kind ? <span className={`text-xs ${muted}`}>{kind}</span> : null}
        <span className={`text-sm font-semibold break-words ${strong}`}>
          {title}
        </span>
        {sub ? (
          <span className={`text-xs break-words ${muted}`}>{sub}</span>
        ) : null}
      </span>
      {onClick && go ? (
        <span
          className={`flex-shrink-0 flex flex-row items-center gap-1.5 text-xs font-semibold ${accent} dr-role-accent`}
        >
          {go}
          <FontAwesomeIcon icon="chevron-right" className="h-3 w-3" />
        </span>
      ) : onClick ? (
        <FontAwesomeIcon
          icon="chevron-right"
          className={`flex-shrink-0 h-3 w-3 ${muted}`}
        />
      ) : null}
    </button>
  );
};

/**
 * The plan as a card in the conversation: opens it on the right. An earlier
 * plan (one the Planner has since changed) says so, and still opens.
 */
export const PlanCard = ({
  plan,
  earlier = false,
  onOpen,
  // The wizard's widget: its name and line instead (frame 4).
  title: givenTitle = null,
  sub: givenSub = null,
}) => {
  // Whose a changed theme is (theme change round): the card says remix.
  const { rawThemes } = useContext(ThemeContext) || {};
  const username = useRegistryUsername();
  const line = planLine(plan, { rawThemes, username });
  const change = isThemeChangeOnly(plan)
    ? changeStanding(plan, rawThemes, username)
    : null;
  return (
    <div
      className="self-start w-full max-w-md"
      data-testid="workspace-plan-card"
    >
      <OutputCard
        icon={
          isThemeOnly(plan) || isThemeChangeOnly(plan)
            ? "palette"
            : isSkillOnly(plan)
              ? "wand-magic-sparkles"
              : undefined
        }
        // A change to a dashboard the user has says so (frame 30); a new
        // theme, that it's a theme (theme round, frame 45); a theme change,
        // its changes or its remix (frames 49-50).
        title={
          givenTitle ||
          (isSkillOnly(plan)
            ? `${planName(plan)} — skill`
            : planTarget(plan) || plan.widgetChange
              ? `${planName(plan)} — changes`
              : isThemeOnly(plan)
                ? `${planName(plan)} — theme`
                : isThemeChangeOnly(plan)
                  ? change && change.origin
                    ? `${themeChange(plan).name} (remix) — theme`
                    : `${themeChange(plan).name} — changes`
                  : planName(plan))
        }
        sub={givenSub || (earlier ? `${line} · changed since` : line)}
        bordered={false}
        onClick={onOpen}
      />
    </div>
  );
};

/**
 * Under the plan: what each widget reads from, by name (widget step by
 * step, release 1) — Change (or Choose) pins the plan to the user's pick.
 */
const PlanReadsFrom = ({
  plan,
  onEdit = null,
  picked = [],
  onPicked = null,
  onReplan = null,
}) => {
  const { strong } = useConfigTokens();
  const [choosing, setChoosing] = useState(null);
  const widgets = ((plan && plan.pieces) || [])
    .map((p, index) => ({ p, index }))
    .filter(
      ({ p }) =>
        p &&
        p.kind === "widget" &&
        Array.isArray(p.providers) &&
        p.providers.length,
    );
  if (!widgets.length) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="workspace-reads-from">
      {widgets.map(({ p, index }) => (
        <div key={index} className="flex flex-col gap-1">
          <span className={`text-sm font-semibold ${strong}`}>{p.name}</span>
          <ReadsFrom
            piece={p}
            picked={picked}
            onChange={onEdit ? () => setChoosing(index) : null}
          />
        </div>
      ))}
      {choosing !== null && onEdit ? (
        <ChooseProviderDialog
          plan={plan}
          index={choosing}
          onEdit={onEdit}
          onReplan={onReplan}
          picked={picked}
          onPicked={onPicked}
          onClose={() => setChoosing(null)}
        />
      ) : null}
    </div>
  );
};

/**
 * The Planner asks which of the user's providers to use (widget step by
 * step, release 1): ticked by the user, never for them. One question sends
 * at once; with others, it's kept with their answers (onPick).
 */
const ProviderQuestion = ({
  q,
  onSend,
  onPick = null,
  picked = null,
  onPicked = null,
}) => {
  // providers.json + what the app loaded: never empty by mistake.
  const known = useKnownProviders();
  const { muted } = useConfigTokens();
  const rows = providerPickRows(known, q.options, {
    forBots: !!q.forBots,
    reasons: q.reasons || null,
  });
  if (picked && onPick) {
    // Picked, with the other questions still to answer: what was picked,
    // and Change to pick again.
    return (
      <span className="flex flex-row items-center gap-3">
        <span
          className={`text-sm ${muted}`}
          data-testid="provider-question-picked"
        >
          {picked}
        </span>
        <Button3 size="sm" title="Change" onClick={() => onPick(null)} />
      </span>
    );
  }
  return (
    <ProviderPick
      rows={rows}
      onePerKind={!q.forBots}
      onUse={(chosen) => {
        const text = providerPickAnswer(q.question, chosen, q.options);
        if (onPicked) onPicked(chosen.map((c) => c.name));
        if (onPick) onPick(text.slice(q.question.length + 3));
        else onSend(text, chosen.map((c) => c.name).join(", "));
      }}
    />
  );
};

/**
 * Under the lead's answer: the Planner's questions as taps, or — a plan
 * ready to go — Yes, build it / Change something.
 *
 * @param {(text) => void} onSend   sends a reply to the lead
 * @param {() => void} onBuild      Yes, build it (null while it starts)
 * @param {() => void} onChange     Change something (the reply box)
 * @param {boolean} sent            sent to the retired Create window (3a)
 * @param {(text) => void} [onAnswer]  an answer, straight to the Planner
 * @param {() => void} [onDecide]   Decide for me and finish the plan
 * @param {() => void} [onFix]      the gaps, straight to the Planner
 */
/**
 * What a question has now: the user's pick, else its default (shown
 * picked, and counted as answered).
 */
const pickedFor = (questions, picks, i) =>
  picks[i] != null && String(picks[i]).trim()
    ? picks[i]
    : questionDefault(questions[i]);

export const PlanChoices = ({
  plan,
  check,
  sent = false,
  onSend,
  onBuild,
  onChange,
  onAnswer = null,
  onDecide = null,
  onFix = null,
  onPicked = null,
  // Review & build: its own words on yes, held until every part is set.
  yesTitle = null,
  yesDisabled = false,
}) => {
  // Answers go to the Planner itself when the host can send them there.
  const answer = (text, shown) =>
    onAnswer ? onAnswer(text, shown) : onSend(text);
  const { muted, strong, hairline } = useConfigTokens();
  const { rawThemes } = useContext(ThemeContext) || {};
  const username = useRegistryUsername();
  // Several questions: picks per question, sent together.
  const [picks, setPicks] = useState({});
  const [own, setOwn] = useState("");
  const questions = (plan && plan.questions) || [];
  if (questions.length) {
    const answered = answerLines(questions, picks).length;
    // Which provider is the user's to pick: the Planner doesn't decide it.
    const picksProvider = questions.some((q) => q && q.pick === "providers");
    const sayOwn = () =>
      own.trim() && answer(answerLines(questions, picks, own).join("\n"));
    const one = questions.length === 1;
    // A question from the Planner, as the wizard's are (approved "Wizard
    // steps read like a chat"): its words in a bubble, your answers in one
    // card under it.
    return (
      <div data-testid="workspace-plan-questions">
        <ChatMessage
          role="reply"
          label="Planner"
          meta="Dash team"
          footer={
            <WizardAnswer>
              {questions.map((q, i) => {
                const given = (
                  Array.isArray(q.options) ? q.options : []
                ).filter(Boolean);
                // One question to type, with a default: tap it to use it.
                const options =
                  given.length || questions.length > 1 || !questionDefault(q)
                    ? given
                    : [questionDefault(q)];
                return (
                  <div
                    key={i}
                    className={`flex flex-col gap-2 ${i ? `pt-4 border-t ${hairline}` : ""}`}
                    data-testid="workspace-plan-question"
                  >
                    {one ? null : (
                      <span className={`text-sm font-semibold ${strong}`}>
                        {q.question}
                      </span>
                    )}
                    {q.pick === "providers" ? (
                      <ProviderQuestion
                        q={q}
                        onPicked={onPicked}
                        onSend={answer}
                        picked={questions.length > 1 ? picks[i] || null : null}
                        onPick={
                          questions.length > 1
                            ? (text) => setPicks((p) => ({ ...p, [i]: text }))
                            : null
                        }
                      />
                    ) : options.length ? (
                      <div className="flex flex-row flex-wrap gap-2">
                        {options.map((o) => (
                          <ButtonIcon2
                            key={o}
                            // A long answer wraps inside the rail (DASH-292).
                            text={<AnswerText text={o} />}
                            className="max-w-full"
                            ariaPressed={pickedFor(questions, picks, i) === o}
                            selected={pickedFor(questions, picks, i) === o}
                            onClick={() => {
                              // "I'll type it" isn't an answer: the reply box.
                              if (isTypeItOption(o)) {
                                onChange();
                                return;
                              }
                              if (questions.length === 1) {
                                answer(`${q.question} — ${o}`, o);
                                return;
                              }
                              setPicks((p) => ({ ...p, [i]: o }));
                            }}
                          />
                        ))}
                      </div>
                    ) : questions.length > 1 ? (
                      // A typed answer, with the others (never lost when sent).
                      <InputText
                        label="Your answer"
                        // Its suggested answer, filled in (yours replaces it).
                        value={picks[i] ?? questionDefault(q)}
                        onChange={(v) =>
                          setPicks((p) => ({
                            ...p,
                            [i]: typeof v === "string" ? v : "",
                          }))
                        }
                      />
                    ) : null}
                  </div>
                );
              })}
              {questions.length > 1 ? (
                <div className="flex flex-row items-center gap-3">
                  <Button
                    title="Send answers"
                    disabled={answered < questions.length}
                    onClick={() =>
                      answer(answerLines(questions, picks).join("\n"))
                    }
                  />
                  <span className={`text-sm ${muted}`}>
                    {answered} of {questions.length} answered
                    {answered < questions.length
                      ? " — answer each to send"
                      : ""}
                  </span>
                </div>
              ) : null}
              {questions.length > 1 ? (
                // Words of your own go with the answers above, never instead.
                <div className="flex flex-row items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <InputText
                      label="Or say it your way"
                      value={own}
                      onChange={(v) => setOwn(typeof v === "string" ? v : "")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          sayOwn();
                        }
                      }}
                    />
                  </div>
                  <Button2
                    title="Send"
                    disabled={!own.trim()}
                    onClick={sayOwn}
                  />
                </div>
              ) : null}
              <div className="flex flex-row flex-wrap items-center gap-2">
                {questions.length > 1 ? null : (
                  <span className={`text-xs ${muted}`}>
                    Or type your own answer below.
                  </span>
                )}
                {onDecide && !picksProvider ? (
                  <Button3
                    size="sm"
                    title="Decide for me and finish the plan"
                    onClick={onDecide}
                  />
                ) : null}
              </div>
            </WizardAnswer>
          }
        >
          {one ? (
            <StepQuestion question={questions[0].question} />
          ) : (
            <StepQuestion
              question={`${questions.length} things before I plan it`}
              why="Pick an answer for each, then Send answers — or say it your way."
            />
          )}
        </ChatMessage>
      </div>
    );
  }
  const errors = (check && check.errors) || [];
  if (errors.length) {
    return (
      <div className="flex flex-col gap-2" data-testid="workspace-plan-broken">
        <span className={`text-sm ${muted}`}>
          The plan has a few gaps, so it can&apos;t be built yet.
        </span>
        <div>
          <Button2
            title="Ask the Planner to fix it"
            onClick={() =>
              onFix
                ? onFix()
                : // The problems go to the lead, not into your message.
                  onSend(
                    "Please have the Planner fill the gaps in the plan.",
                    `(What's missing, for the Planner:\n${errors
                      .map((e) => `- ${e}`)
                      .join("\n")})`,
                  )
            }
          />
        </div>
      </div>
    );
  }
  if (sent) {
    return (
      <span className={`text-sm ${muted}`} data-testid="workspace-plan-sent">
        Sent to be built by an older version of Dash — ask here to build it
        again.
      </span>
    );
  }
  return (
    <div
      className="flex flex-row flex-wrap items-center gap-2"
      data-testid="workspace-plan-choices"
    >
      {onBuild ? (
        <>
          <Button
            title={yesTitle || yesLabel(plan, { rawThemes, username })}
            disabled={yesDisabled}
            onClick={onBuild}
          />
          <Button2 title="Change something" onClick={onChange} />
        </>
      ) : (
        <span className={`text-sm ${muted}`}>Starting the build…</span>
      )}
    </div>
  );
};

/**
 * The plan card's next step (plan → build, frames 1-8): whatever the plan's
 * state, a way on — never a dead end. Questions are answered right here
 * (taps or your own words) and go straight to the Planner; Decide for me
 * has the Planner pick; an answer with no new plan offers Decide for me,
 * Ask again and Start the plan over. Once it builds, the build's choices
 * are in the chat (BuildInChat).
 *
 * @param {string} next  planNext's result
 * @param {object|null} plan
 * @param {object|null} check  validatePlan's result
 * @param {(text) => void} onAnswer   an answer, to the Planner
 * @param {() => void} onDecide       Decide for me and finish the plan
 * @param {() => void} onAskAgain     the last request, again
 * @param {() => void} onStartOver    plan it from the start
 * @param {() => void} onFix          the gaps, to the Planner
 * @param {() => void} onBuild        Yes, make it (null while it starts)
 * @param {() => void} onChange       Change something (the reply box)
 * @param {() => void} onStopPlanner  Stop, while the Planner answers
 * @param {() => void} onOpenCreate   the request, in Create (a lead's chat)
 * @param {() => void} onRetryLost    what the lost plan was for, again
 */
export const PlanNext = ({
  next,
  plan = null,
  check = null,
  onAnswer = () => {},
  onDecide = () => {},
  onAskAgain = null,
  onStartOver = null,
  onFix = () => {},
  onBuild = null,
  onChange = () => {},
  onStopPlanner = null,
  onOpenCreate = null,
  onRetryLost = null,
  leadName = "The Dash Lead",
  onPicked = null,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  const { rawThemes } = useContext(ThemeContext) || {};
  const username = useRegistryUsername();
  const [picks, setPicks] = useState({});
  const [own, setOwn] = useState("");
  if (!next) return null;
  const questions = (
    plan && Array.isArray(plan.questions) ? plan.questions : []
  ).filter((q) => q && q.question);
  const say = (text, shown) => {
    const t = String(text || "").trim();
    if (!t) return;
    setOwn("");
    setPicks({});
    onAnswer(t, shown);
  };
  const decide = (primary) =>
    primary ? (
      <Button title="Decide for me and finish the plan" onClick={onDecide} />
    ) : (
      <Button2 title="Decide for me and finish the plan" onClick={onDecide} />
    );
  let body = null;
  if (next === "waiting") {
    body = (
      <div className="flex flex-col gap-2">
        <span className={`text-sm ${strong}`}>
          The Planner is finishing the plan…
        </span>
        {onStopPlanner ? (
          <div>
            <Button3 size="sm" title="Stop" onClick={onStopPlanner} />
          </div>
        ) : null}
      </div>
    );
  } else if (next === "answering") {
    body = (
      <span className={`text-sm ${muted}`}>
        {leadName} is answering — the plan may change.
      </span>
    );
  } else if (next === "sent") {
    body = (
      <span className={`text-sm ${muted}`}>
        Sent to be built by an older version of Dash — ask here to build it
        again.
      </span>
    );
  } else if (next === "question") {
    const answered = answerLines(questions, picks).length;
    // Which provider is the user's to pick: the Planner doesn't decide it.
    const picksProvider = questions.some((q) => q && q.pick === "providers");
    // Typed words go with the answers already given, never instead of them.
    const sayOwn = () =>
      own.trim() && say(answerLines(questions, picks, own).join("\n"));
    body = (
      <div className="flex flex-col gap-3">
        {questions.map((q, i) => {
          const given = (Array.isArray(q.options) ? q.options : []).filter(
            (o) => o && !isTypeItOption(o),
          );
          // One question to type, with a default: tap it to use it.
          const options =
            given.length || questions.length > 1 || !questionDefault(q)
              ? given
              : [questionDefault(q)];
          return (
            <div key={i} className="flex flex-col gap-2">
              <span className={`text-sm font-semibold ${strong}`}>
                {q.question}
              </span>
              {q.pick === "providers" ? (
                <ProviderQuestion
                  q={q}
                  onPicked={onPicked}
                  onSend={say}
                  picked={questions.length > 1 ? picks[i] || null : null}
                  onPick={
                    questions.length > 1
                      ? (text) => setPicks((p) => ({ ...p, [i]: text }))
                      : null
                  }
                />
              ) : options.length ? (
                <div className="flex flex-row flex-wrap gap-2">
                  {options.map((o) => (
                    <ButtonIcon2
                      key={o}
                      // A long answer wraps inside the rail (DASH-292).
                      text={<AnswerText text={o} />}
                      className="max-w-full"
                      ariaPressed={pickedFor(questions, picks, i) === o}
                      selected={pickedFor(questions, picks, i) === o}
                      onClick={() =>
                        questions.length === 1
                          ? say(`${q.question} — ${o}`, o)
                          : setPicks((p) => ({ ...p, [i]: o }))
                      }
                    />
                  ))}
                </div>
              ) : questions.length > 1 ? (
                // A typed answer, with the others (never lost when sent).
                <InputText
                  label="Your answer"
                  // Its suggested answer, filled in (yours replaces it).
                  value={picks[i] ?? questionDefault(q)}
                  onChange={(v) =>
                    setPicks((p) => ({
                      ...p,
                      [i]: typeof v === "string" ? v : "",
                    }))
                  }
                />
              ) : null}
            </div>
          );
        })}
        {questions.length > 1 ? (
          <div className="flex flex-row items-center gap-3">
            <Button2
              title="Send answers"
              disabled={answered < questions.length}
              onClick={() => say(answerLines(questions, picks).join("\n"))}
            />
            <span className={`text-xs ${muted}`}>
              {answered} of {questions.length} answered
              {answered < questions.length ? " — answer each to send" : ""}
            </span>
          </div>
        ) : null}
        <div className="flex flex-row items-end gap-2">
          <div className="flex-1 min-w-0">
            <InputText
              label="Or say it your way"
              value={own}
              onChange={(v) => setOwn(typeof v === "string" ? v : "")}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  sayOwn();
                }
              }}
            />
          </div>
          <Button2 title="Send" disabled={!own.trim()} onClick={sayOwn} />
        </div>
        {picksProvider ? null : (
          <div className={`flex flex-col gap-1 border-t pt-3 ${hairline}`}>
            <div>{decide(false)}</div>
            <span className={`text-xs ${muted}`}>
              The Planner picks for you and sends a plan you can say yes to.
            </span>
          </div>
        )}
      </div>
    );
  } else if (next === "nothing") {
    body = (
      <div className="flex flex-col gap-3">
        <span className={`text-sm ${strong}`}>
          {questions.length
            ? `The Planner didn't send a new plan. It still asks: “${questions[0].question}”`
            : plan
              ? "The Planner didn't send a new plan."
              : "The Planner didn't send a plan."}
        </span>
        <div className="flex flex-row flex-wrap gap-2">
          {plan && canBuild({ plan, check }) && onBuild ? (
            <Button
              title={yesLabel(plan, { rawThemes, username })}
              onClick={onBuild}
            />
          ) : plan ? (
            decide(true)
          ) : null}
          {onAskAgain ? (
            <Button2 title="Ask again" onClick={onAskAgain} />
          ) : null}
          {onStartOver ? (
            <Button2 title="Start the plan over" onClick={onStartOver} />
          ) : null}
        </div>
      </div>
    );
  } else if (next === "lost") {
    // The Planner's plan came through incomplete (DASH-36): said plainly,
    // with a way on — Ask again, or the request in Create.
    const again = onRetryLost || onAskAgain || onStartOver;
    body = (
      <div className="flex flex-col gap-3" data-testid="plan-lost">
        <AlertBanner
          variant="warning"
          title="The Planner's plan couldn't be shown"
          message="Its answer came through incomplete, so there's nothing to build from yet. Nothing was built."
        />
        <div className="flex flex-row flex-wrap gap-2">
          {again ? <Button title="Ask again" onClick={again} /> : null}
          {onOpenCreate ? (
            <Button2 title="Open in Create" onClick={onOpenCreate} />
          ) : null}
        </div>
      </div>
    );
  } else if (next === "gaps") {
    const errors = (check && check.errors) || [];
    body = (
      <div className="flex flex-col gap-3">
        <span className={`text-sm ${strong}`}>
          The plan has {errors.length === 1 ? "a gap" : "a few gaps"}, so it
          can&apos;t be built yet.
        </span>
        <div className="flex flex-row flex-wrap gap-2">
          <Button title="Ask the Planner to fix it" onClick={onFix} />
          {onStartOver ? (
            <Button2 title="Start the plan over" onClick={onStartOver} />
          ) : null}
        </div>
      </div>
    );
  } else if (next === "ready") {
    body = (
      <div className="flex flex-col gap-3">
        <span className={`text-sm ${strong}`}>
          {planSubLine(plan, [], { rawThemes, username }) ||
            "Nothing is made until you say yes."}
        </span>
        <div className="flex flex-row flex-wrap gap-2">
          {onBuild ? (
            <Button
              title={yesLabel(plan, { rawThemes, username })}
              onClick={onBuild}
            />
          ) : (
            <span className={`text-sm ${muted}`}>Starting…</span>
          )}
          <Button2 title="Change something" onClick={onChange} />
        </div>
      </div>
    );
  } else if (next === "empty") {
    body = (
      <div className="flex flex-col gap-3">
        <span className={`text-sm ${strong}`}>
          The plan doesn&apos;t make anything yet.
        </span>
        <div className="flex flex-row flex-wrap gap-2">
          {onStartOver ? (
            <Button title="Start the plan over" onClick={onStartOver} />
          ) : null}
          <Button2 title="Change something" onClick={onChange} />
        </div>
      </div>
    );
  }
  if (!body) return null;
  return (
    <div
      className="flex flex-col gap-2"
      data-testid="workspace-plan-next"
      data-next={next}
    >
      <span className={`text-xs ${muted}`}>Next</span>
      {body}
    </div>
  );
};

/**
 * Before it builds (Create's checklist, frame 1): a box with each item on a
 * row — done or not, who asks, what — and its action beside it.
 *
 * @param {object} wp  useWorkspacePlan's result
 * @param {boolean} readOnly  the lead is answering: a new plan may come
 */
export const BeforeItBuilds = ({ wp, readOnly = false, inChat = false }) => {
  const [dialog, setDialog] = useState(null);
  const { strong, muted } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const { plan, checklist, checks, have } = wp;
  if (!plan || !checklist.length) return null;
  const done = checklist.length - wp.open;
  return (
    <>
      <div
        className={`dr-chat-card flex flex-col rounded-xl border overflow-hidden ${statusTokens.warning.accentBorder}`}
        data-testid="workspace-before"
      >
        <span className={`px-4 py-3 text-sm font-semibold ${strong}`}>
          Before it builds · {done} of {checklist.length} done
        </span>
        <PlanChecklistRows
          checklist={checklist}
          checks={checks}
          have={have}
          providers={wp.providers}
          rows
          readOnly={readOnly}
          who={whoAsks}
          onAction={(it) =>
            it.kind === "approve"
              ? wp.setCheck(it, "done")
              : setDialog({ kind: it.kind, item: it })
          }
          onPickProvider={wp.pickProvider}
          why={inChat ? beforeWhy(plan) : null}
        />
        {/* In the plan, above Yes (DASH-21 frame 5): what yes does with
            what's still open. */}
        {inChat && beforeYesLine(wp) ? (
          <span
            className={`px-4 py-3 text-xs ${muted}`}
            data-testid="workspace-before-yes"
          >
            {beforeYesLine(wp)}
          </span>
        ) : null}
      </div>
      {/* Mounted only while open: a dialog inside the workspace's window. */}
      {dialog && dialog.kind === "install" ? (
        <InstallReviewDialog
          item={dialog.item}
          onApprove={() => {
            wp.setCheck(dialog.item, "approved");
            setDialog(null);
          }}
          onSkip={() => {
            const it = dialog.item;
            const piece = (plan.pieces || [])[it.pieceIndex];
            wp.edit(
              removePiece(plan, it.pieceIndex),
              `removed ${piece ? piece.name : it.package}`,
            );
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog && dialog.kind === "choose" ? (
        <ChooseProviderDialog
          plan={plan}
          index={dialog.item.pieceIndex}
          onEdit={wp.edit}
          picked={wp.picked || []}
          onPicked={wp.notePicked || null}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog && dialog.kind === "connect" ? (
        <ConnectDialog
          item={dialog.item}
          onSkip={() => {
            wp.setCheck(dialog.item, "skipped");
            setDialog(null);
          }}
          onClose={async (created) => {
            const it = dialog.item;
            setDialog(null);
            // A provider made in the window is the one this needed.
            const made = createdFor(created, it.providerType);
            if (made) wp.pickProvider(it, made);
            if (wp.refreshProviders) {
              try {
                await wp.refreshProviders();
              } catch (_e) {
                // the item stays open; it can be picked from the list
              }
            }
          }}
        />
      ) : null}
    </>
  );
};

/**
 * The plan, opened on the right (frame 6): what it makes, one row each, and
 * what still needs connecting. Changes are asked for in the chat (Change
 * something). The current plan has Yes, build it, so it can be built
 * whatever the chat ended on; an earlier one (`plan` given) is only shown.
 * Once it builds (release 3b), `buildLine` says where the build stands.
 * A plan for a dashboard the user has (release 3c, frame 30) shows what
 * changes: the dashboard now and after, and a row per change.
 */
/**
 * A change to a widget, read in full (DASH-21 frame 1): the plan's own
 * words — what changes, how the Builder is asked to do it, what stays the
 * same, and (before it's built) what happens next.
 */
const WidgetChangeDetail = ({ detail, built = false }) => {
  const { muted, strong } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const part = (title, body, testId) => (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <span className={`text-sm font-semibold ${strong}`}>{title}</span>
      {body}
    </div>
  );
  const words = (t) => (
    <span className={`text-sm whitespace-pre-wrap break-words ${strong}`}>
      {t}
    </span>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="workspace-plan-detail">
      {detail.changes
        ? part("What changes", words(detail.changes), "plan-detail-changes")
        : null}
      {detail.how
        ? part(
            "How the Builder will do it",
            words(detail.how),
            "plan-detail-how",
          )
        : null}
      {detail.keeps.length
        ? part(
            <>
              Stays the same{" "}
              <span className={`font-normal ${muted}`}>
                · {detail.keeps.length}{" "}
                {detail.keeps.length === 1 ? "thing" : "things"}
              </span>
            </>,
            <ul className="flex flex-col gap-1">
              {detail.keeps.map((k, i) => (
                <li
                  key={i}
                  className={`flex flex-row items-start gap-2 text-sm ${strong}`}
                >
                  <FontAwesomeIcon
                    icon="check"
                    className={`h-3 w-3 mt-1 flex-shrink-0 ${statusTokens.success.icon}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 break-words">{k}</span>
                </li>
              ))}
            </ul>,
            "plan-detail-keeps",
          )
        : null}
      {!built && detail.next
        ? part(
            "What happens next",
            <span className={`text-sm ${muted}`}>{detail.next}</span>,
            "plan-detail-next",
          )
        : null}
    </div>
  );
};

export const PlanOutput = ({
  wp,
  plan: earlier = null,
  readOnly = false,
  onBuild = null,
  buildLine = null,
  leadName = "The Dash Lead",
  // A change to what one widget does (release 6c): in place or a new
  // widget, when it can go either way; signing in to change it in place.
  onWidgetMode = null,
  onSignIn = null,
  // A theme its build changed (theme change round): state.changedTheme.
  changedTheme = null,
  // Change (what a widget reads from) is planned again here.
  onReplan = null,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const plan = earlier || wp.plan;
  const target = plan ? planTarget(plan) : null;
  const dashboard = useDashboard(target ? target.id : null);
  // Saved themes' names: which theme a new one replaces (frame 46).
  const { rawThemes } = useContext(ThemeContext) || {};
  const username = useRegistryUsername();
  // A change to a saved theme (theme change round): whose it is, where
  // it's used.
  const standing = plan ? changeStanding(plan, rawThemes, username) : null;
  // Once it's changed in place, the saved theme is the new one: Now is
  // its colors before the build.
  const changing =
    standing &&
    !standing.origin &&
    changedTheme &&
    !changedTheme.remix &&
    changedTheme.previous
      ? { ...standing, raw: { ...standing.raw, ...changedTheme.previous } }
      : standing;
  const themeUse = useThemeUse(
    changing && !changing.origin ? changing.key : null,
  );
  if (!plan) return null;
  const changeOnly = isThemeChangeOnly(plan);
  // Now and after only before it's built: once it is, the dashboard read
  // now already has what was added.
  // A change to one widget has its own rows, no grids (release 6c).
  const changes =
    target &&
    !buildLine &&
    !plan.widgetChange &&
    !changeOnly &&
    !isSkillOnly(plan)
      ? planChanges(dashboard, plan, {
          themeName: (key) =>
            (rawThemes && rawThemes[key] && rawThemes[key].name) || null,
          standing: (name) => {
            const hit = themeByName(rawThemes, name);
            return hit ? { origin: themeOrigin(hit[1], { username }) } : null;
          },
        })
      : null;
  const draws = !!(changes && changes.added && changes.now.length);
  const checklist = earlier ? [] : wp.checklist;
  // Connected for real — a connect skipped before building still needs it.
  const connected = (it) =>
    !!(wp.have && wp.have.has(normalizeType(it.providerType)));
  const planned = [
    ...planRows(plan, checklist, connected, {
      rawThemes,
      username,
      themeNow: changing ? changing.raw : null,
    }),
    // A change to a saved theme: where it shows, what stays, the credit.
    ...(changeOnly && changing
      ? [
          ...(changing.origin
            ? [
                {
                  main: `Credits ${changing.origin.author || "its author"}'s ${changing.raw.name} when you publish it`,
                  sub: `${changing.raw.name} stays as it is, and its updates still arrive`,
                },
              ]
            : [
                {
                  main: themeUseLine(themeUse)
                    ? `Used by ${themeUseLine(themeUse)}`
                    : "Not used yet",
                  sub: "Everything that uses it changes",
                },
              ]),
          ...(hasEditorChanges(changing.raw)
            ? [
                {
                  main: "Your changes from the theme editor stay",
                  sub: "Only its colors change",
                },
              ]
            : []),
        ]
      : []),
  ];
  // A change to one widget (release 6c, frame 40): what changes on it.
  const wc = widgetChanges(plan);
  // Read in full (DASH-21 frame 1): what changes, how, what stays, next.
  const detail = wc && wc.fits ? widgetChangeDetail(plan) : null;
  // A change: what's added, what stays, then what to connect.
  const rows = wc
    ? [
        // The sections below say what it does; the row only pointed there.
        ...(detail ? wc.rows.filter((r) => r.mark !== "~") : wc.rows).map(
          (r) =>
            r.mark === "!"
              ? { ...r, warn: true }
              : r.mark === "~"
                ? { ...r, change: true }
                : r,
        ),
        ...planned.filter((r) => r.warn),
      ]
    : changes
      ? [
          // A cell plan that doesn't fit: each piece, flagged (release 6c).
          ...changes.rows.map((r) =>
            changes.fits === false ? { ...r, warn: true } : { ...r, add: true },
          ),
          ...(changes.cellOnly && changes.fits !== false
            ? [{ main: "Everything else — unchanged", sub: "" }]
            : !changes.added &&
                (plan.pieces || []).every((p) => p && p.kind === "theme")
              ? // Only its theme changes (theme round, frame 46).
                [{ main: "Its widgets, bots and layout — unchanged", sub: "" }]
              : draws && changes.unchanged.length
                ? [
                    {
                      main: `${changes.unchanged.join(", ")} — unchanged`,
                      sub: "",
                    },
                  ]
                : []),
          ...planned.filter((r) => r.warn),
        ]
      : planned;
  // One new widget in the cell the user picked: the plan is the widget —
  // every part of it, as on Review & build — and where it goes comes after.
  // (A widget the user already has isn't one to build: the plan's own view.)
  const widgetAt =
    plan && plan.cell && !wc && reuseIndex(plan) < 0 ? wizardIndex(plan) : -1;
  const widgetPlan =
    widgetAt < 0
      ? null
      : (!earlier && wp.wizard && wp.wizard.piece) || plan.pieces[widgetAt];
  if (widgetPlan) {
    return (
      <div className="flex flex-col gap-4" data-testid="workspace-plan-output">
        <div className="flex flex-col gap-1">
          <span className={`text-xs ${muted}`}>
            {earlier ? "Planner · an earlier plan" : "Planner · the widget"}
          </span>
          <span className={`text-lg font-semibold ${strong}`}>
            {widgetLabel(widgetPlan)}
          </span>
          <span className={`text-sm ${muted}`}>
            {buildLine
              ? "What was built, part by part"
              : "What it will do, part by part — nothing is built until you say yes"}
          </span>
        </div>
        <StepReview
          plan={plan}
          piece={widgetPlan}
          providers={wp.providers || []}
          picked={wp.picked || []}
          reads={!earlier && wp.wizard ? wp.wizard.reads : null}
          where={cellPlace(plan.cell)}
          edited={earlier ? {} : chosenParts(wp.choices || {})}
          readOnly
        />
        {draws ? (
          <div
            className="flex flex-col gap-2"
            data-testid="workspace-plan-where"
          >
            <span className={`text-sm font-semibold ${strong}`}>
              Where it goes
            </span>
            <span className={`text-xs ${muted}`}>
              {`${cellPlace(plan.cell)} on ${
                target ? target.name : "the dashboard"
              } — nothing else changes`}
            </span>
            <div
              className="grid grid-cols-2 gap-3"
              data-testid="workspace-plan-changes"
            >
              <ChangesGrid label="Now" rows={changes.now} cols={changes.cols} />
              <ChangesGrid
                label="After"
                rows={changes.after}
                cols={changes.cols}
              />
            </div>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid="workspace-plan-output">
      <div className="flex flex-col gap-1">
        <span className={`text-xs ${muted}`}>
          {earlier
            ? "Planner · an earlier plan"
            : wc || changeOnly
              ? "Planner · the change"
              : target
                ? "Planner · the changes"
                : "Planner · the plan"}
        </span>
        <span className={`text-lg font-semibold ${strong}`}>
          {wc
            ? `${wc.name} — changes`
            : changeOnly
              ? changing && changing.origin
                ? (changedTheme && changedTheme.name) ||
                  `${themeChange(plan).name} (remix)`
                : `${themeChange(plan).name} — changes`
              : isSkillOnly(plan)
                ? `${planName(plan)} — skill`
                : target
                  ? `${target.name} — changes`
                  : planName(plan)}
        </span>
        <span className={`text-sm ${muted}`}>
          {wc
            ? wc.fits
              ? "Nothing changes until you say yes"
              : `A change to ${wc.name} is only ${wc.name} — this plan has more`
            : plan.cell
              ? changes && changes.fits === false
                ? "A cell takes one widget — this plan has more"
                : "Only the cell you picked changes"
              : target && !changeOnly
                ? buildLine
                  ? `What changed on ${target.name}`
                  : "Nothing changes until you say yes"
                : buildLine && isThemeOnly(plan)
                  ? "Saved in your themes"
                  : buildLine && changeOnly
                    ? changing && changing.origin
                      ? "The remix is in your themes"
                      : "Changed — everything that uses it shows it"
                    : planSubLine(plan, checklist, { rawThemes, username }) ||
                      "Nothing to make yet"}
        </span>
      </div>
      {draws ? (
        <div
          className="grid grid-cols-2 gap-3"
          data-testid="workspace-plan-changes"
        >
          <ChangesGrid label="Now" rows={changes.now} cols={changes.cols} />
          <ChangesGrid label="After" rows={changes.after} cols={changes.cols} />
        </div>
      ) : null}
      {newTheme(plan) ? <ThemeLooks piece={newTheme(plan)} /> : null}
      {themeChange(plan) ? (
        <ThemeLooks
          piece={themeChange(plan)}
          was={changing ? changing.raw : null}
        />
      ) : null}
      {detail ? (
        <WidgetChangeDetail detail={detail} built={!!buildLine} />
      ) : null}
      {!wc && !changeOnly ? (
        <PlanReadsFrom
          plan={plan}
          onReplan={readOnly || earlier || buildLine ? null : onReplan}
          onEdit={readOnly || earlier || buildLine ? null : wp.edit}
          picked={wp.picked || []}
          onPicked={wp.notePicked || null}
        />
      ) : null}
      {rows.length ? (
        <div
          className={`dr-chat-card flex flex-col rounded-xl border overflow-hidden ${hairline}`}
          data-testid="workspace-plan-rows"
        >
          {rows.map((r, i) => (
            <div
              key={i}
              className={`flex flex-row items-start gap-3 px-4 py-3 text-sm ${i ? `border-t ${hairline}` : ""}`}
              data-testid="workspace-plan-row"
            >
              {r.swatch ? (
                // A theme's color: drawn in that color (theme round).
                <span
                  className={`inline-block flex-shrink-0 h-3 w-3 mt-1 rounded border ${hairline}`}
                  style={{ backgroundColor: r.swatch }}
                  aria-hidden="true"
                />
              ) : r.warn ? (
                <FontAwesomeIcon
                  icon="triangle-exclamation"
                  className={`h-3 w-3 mt-1 ${statusTokens.warning.icon}`}
                  aria-hidden="true"
                />
              ) : r.change ? (
                <span role="img" aria-label="Changed">
                  <FontAwesomeIcon
                    icon="arrows-rotate"
                    className={`h-3 w-3 mt-1 ${statusTokens.info.icon}`}
                  />
                </span>
              ) : r.add ? (
                <span role="img" aria-label="Added">
                  <FontAwesomeIcon
                    icon="plus"
                    className={`h-3 w-3 mt-1 ${statusTokens.success.icon}`}
                  />
                </span>
              ) : (
                <span
                  className={`inline-block flex-shrink-0 h-2.5 w-2.5 mt-1 rounded-full border ${hairline}`}
                  aria-hidden="true"
                />
              )}
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className={strong}>{r.main}</span>
                {r.sub ? (
                  // A skill's text keeps its lines (DASH-270).
                  <span
                    className={`text-xs ${muted}${r.skill ? " whitespace-pre-wrap" : ""}`}
                  >
                    {r.sub}
                  </span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {wc &&
      wc.fits &&
      !earlier &&
      !buildLine &&
      !readOnly &&
      !isSettingsChange(plan) &&
      (onWidgetMode || onSignIn) ? (
        <div
          className="flex flex-col gap-1"
          data-testid="workspace-plan-widget-mode"
        >
          {onWidgetMode ? (
            <>
              <Switch
                label={`Change ${wc.name} everywhere it's used`}
                checked={plan.widgetChange.mode === "update"}
                onChange={(on) => onWidgetMode(on ? "update" : "new")}
              />
              <span className={`text-xs ${muted}`}>
                Off: it's saved as a new widget, and {wc.name} stays as it is.
              </span>
            </>
          ) : (
            <div className="flex flex-row flex-wrap items-center gap-2">
              <span className={`text-xs ${muted}`}>
                Published {wc.name} yourself? Sign in to change it in place.
              </span>
              <Button3 size="sm" title="Sign in" onClick={onSignIn} />
            </div>
          )}
        </div>
      ) : null}
      {earlier ? (
        <span className={`text-sm ${muted}`}>
          The Planner changed this plan since — the latest is under Outputs.
        </span>
      ) : buildLine ? (
        <span className={`text-sm ${muted}`} data-testid="workspace-plan-built">
          {buildLine}
        </span>
      ) : readOnly ? (
        <span className={`text-sm ${muted}`}>
          {leadName} is answering — the plan may change.
        </span>
      ) : wp.sent ? (
        <span className={`text-sm ${muted}`} data-testid="workspace-plan-sent">
          Sent to be built by an older version of Dash — ask here to build it
          again.
        </span>
      ) : onBuild && canBuild({ plan, check: wp.check }) ? (
        <div className="flex flex-col gap-2">
          <span className={`text-xs ${muted}`}>
            Want something different? Say so in the chat.
          </span>
          <div>
            <Button
              title={yesLabel(plan, { rawThemes, username })}
              onClick={onBuild}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
};

/**
 * How a new theme looks (theme round, frames 45-46): Dash's theme generator
 * makes it from the plan's four colors — the same theme Yes, make it saves —
 * shown dark and light, side by side.
 */
export const ThemeLooks = ({ piece, was = null }) => {
  const { muted } = useConfigTokens();
  const c = (piece && piece.colors) || {};
  const theme = useMemo(() => {
    try {
      // A change keeps the theme's editor changes (theme change round).
      if (was) {
        return ThemeModel({
          ...was,
          primary: c.primary,
          secondary: c.secondary,
          tertiary: c.tertiary,
          neutral: c.neutral,
        });
      }
      const raw = generateCustomTheme(
        c.primary,
        c.secondary,
        c.tertiary,
        c.neutral,
      );
      return ThemeModel({ ...raw, name: piece.name });
    } catch (_e) {
      return null;
    }
  }, [c.primary, c.secondary, c.tertiary, c.neutral, piece.name, was]);
  const before = useMemo(() => {
    try {
      return was ? ThemeModel(was) : null;
    } catch (_e) {
      return null;
    }
  }, [was]);
  if (!theme) return null;
  // A change: now and after, each in dark and light (frame 49).
  const looks = before
    ? [
        ["Now · dark", before, "dark"],
        ["After · dark", theme, "dark"],
        ["Now · light", before, "light"],
        ["After · light", theme, "light"],
      ]
    : [
        ["Dark", theme, "dark"],
        ["Light", theme, "light"],
      ];
  return (
    <div className="grid grid-cols-2 gap-3" data-testid="workspace-theme-looks">
      {looks.map(([label, t, variant]) => (
        <div key={label} className="flex flex-col gap-1.5 min-w-0">
          <span className={`text-xs ${muted}`}>{label}</span>
          <ThemePreview theme={t} variant={variant} compact />
        </div>
      ))}
    </div>
  );
};

/**
 * A dashboard's grid, small (frame 30): each cell's widget, an added one in
 * the success colour, an empty one dashed.
 */
const ChangesGrid = ({ label, rows, cols }) => {
  const { muted, strong, hairline } = useConfigTokens();
  const statusTokens = useStatusTokens();
  return (
    <div
      className="flex flex-col gap-1.5"
      role="group"
      aria-label={`${label}: the dashboard's cells`}
      data-testid="workspace-plan-grid"
    >
      <span className={`text-xs ${muted}`} aria-hidden="true">
        {label}
      </span>
      <div
        className={`grid gap-1 rounded-lg border p-1.5 ${hairline}`}
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {rows.flat().map((c) =>
          // A cell another one spans keeps its place, unseen.
          c.kind === "hidden" ? (
            <span key={c.key} aria-hidden="true" />
          ) : (
            <span
              key={c.key}
              data-testid="workspace-plan-tile"
              data-kind={c.kind}
              className={`truncate rounded-md px-1 py-2 text-center text-xs ${
                c.kind === "add"
                  ? `border ${statusTokens.success.accentBorder} ${statusTokens.success.icon}`
                  : c.kind === "keep"
                    ? `border ${hairline} ${strong}`
                    : `border border-dashed ${hairline}`
              }`}
            >
              {c.name || "\u00a0"}
              {c.kind === "add" ? (
                <span className="sr-only"> (added)</span>
              ) : c.kind === "empty" ? (
                <span className="sr-only">empty cell</span>
              ) : null}
            </span>
          ),
        )}
      </div>
    </div>
  );
};
