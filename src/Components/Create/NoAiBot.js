import React from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  ChatComposer,
  ChatMessage,
  FontAwesomeIcon,
  InputText,
  SelectableCard,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { AddStep } from "../Bots/steps/AddStep";
import {
  Field,
  Fields,
  LINE,
  OtherChoices,
  StepEditor,
} from "../Bots/steps/StepEditor";
import { TestAgain, TestJob } from "../Bots/steps/TestJob";
import { WorksWith } from "../Bots/steps/WorksWith";
import { actionOf, kindOf, titleOf } from "../Bots/steps/stepModel";
import { CreateScreen } from "./CreateScreens";
import { BOT_KINDS } from "./createModel";
import { useReplyFace } from "./useReplyFace";

const STARTERS = [
  "Move a ticket to a status I pick",
  "Post the result in a Slack channel",
  "Add an event to my calendar",
  "Save the answer as a file in a folder",
];

/** What kind of bot: two cards, then how to make it (TEAM-018 AC38). */
export const BotKind = ({ goesOn, value, onChange }) => {
  const { strong } = useConfigTokens();
  return (
    <>
      {goesOn}
      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gridAutoRows: "1fr",
        }}
        data-testid="bot-kind"
      >
        {BOT_KINDS.map((k) => (
          <SelectableCard
            key={k.kind}
            align="start"
            className="h-full"
            selected={value === k.kind}
            icon={<FontAwesomeIcon icon={k.icon} className="h-5 w-5" />}
            label={k.title}
            description={k.sub}
            onSelect={() => onChange(k.kind)}
          />
        ))}
      </div>
      <span className={`text-lg font-semibold pt-2 ${strong}`}>
        How do you want to make it?
      </span>
    </>
  );
};

const You = ({ asked }) =>
  asked.map((m, i) => (
    <ChatMessage key={i} role="you">
      {m}
    </ChatMessage>
  ));

const Problem = ({ children }) => {
  const status = useStatusTokens();
  return children ? (
    <span
      className={`text-sm whitespace-pre-wrap ${status.error.text}`}
      role="alert"
    >
      {children}
    </span>
  ) : null;
};

/** Name, what it works with and its first job. */
const Top = ({ state, children }) => {
  const { bot, setJob, setName, setServer } = state;
  return (
    <Fields>
      <Field label="Name">
        <InputText ariaLabel="Name" value={bot.name} onChange={setName} />
      </Field>
      <Field label="Works with">
        <WorksWith
          value={bot.server}
          botName={bot.name.trim()}
          onChange={setServer}
        />
      </Field>
      <Field label="Its first job">
        <InputText
          ariaLabel="Its first job"
          value={bot.job.name}
          onChange={(name) => setJob({ ...bot.job, name })}
        />
      </Field>
      {children}
    </Fields>
  );
};

/** Its steps in words, each with what kind it is. */
const StepLines = ({ job, actions }) => {
  const { muted, strong } = useConfigTokens();
  return job.steps.map((s, i) => {
    const action = actionOf(s, actions);
    return (
      <div
        key={s.name}
        className={`flex items-center gap-2 py-2 text-sm ${strong}`}
        style={i ? LINE : null}
      >
        <span className="shrink-0 w-4">{i + 1}.</span>
        <span className="flex-1 min-w-0">{titleOf(s, action)}</span>
        <span className={`text-xs shrink-0 ${muted}`}>
          {kindOf(s, action).words}
        </span>
      </div>
    );
  });
};

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * NoAiBot — making a bot that runs without AI (bot-teams TEAM-018 AC38):
 * describe it, read what it will do, change its steps, test it, save it.
 *
 * @param {object} state  useNoAiBot's
 * @param {() => void} onBack  to the ways
 * @param {(words) => void} onUseAi  a bot that uses AI, from the same words
 */
export const NoAiBot = ({ state, goesOn, onBack, onSave, onUseAi }) => {
  const { muted } = useConfigTokens();
  const faceOf = useReplyFace(null);
  const { screen, bot, busy, error, text, setText, known, test, go } = state;
  const { job } = bot;
  const send = () => text.trim() && state.write(text.trim());
  const save = (
    <Button
      size="sm"
      title="Save bot"
      disabled={busy || !!state.problem}
      onClick={onSave}
    />
  );
  const testIt = (
    <Button2
      size="sm"
      title="Test it"
      disabled={busy || !job.steps.length || !!state.problem}
      onClick={() => go("test")}
    />
  );
  // Why it can't be saved yet, beside the buttons.
  const why =
    state.problem && !busy ? (
      <span className={`text-sm ${muted}`}>{state.problem}</span>
    ) : null;
  const writing = busy ? (
    <span className={`text-sm ${muted}`} role="status">
      {job.steps.length
        ? "The Dash Lead is rewriting it…"
        : "The Dash Lead is writing the steps…"}
    </span>
  ) : null;

  if (screen === "describe") {
    const { reply } = state;
    return (
      <CreateScreen
        title="What should the bot do?"
        onBack={() => (job.steps.length ? go("steps") : onBack())}
        goesOn={goesOn}
        testId="no-ai-describe"
        edge={
          <ChatComposer
            ariaLabel="Describe the bot"
            value={text}
            onChange={setText}
            onSend={send}
            placeholder="Say it in your own words"
            sendLabel="Write the steps"
            hint={null}
          />
        }
      >
        <span className={`text-sm ${muted}`}>
          Say it as you&apos;d tell a person doing it by hand. AI writes it as
          fixed steps, and you read them before anything is saved. If it needs
          AI every time, Dash tells you.
        </span>
        {state.asked.length ? null : (
          <div className="flex flex-row flex-wrap gap-2">
            {STARTERS.map((x) => (
              <Button2
                key={x}
                size="sm"
                title={x}
                disabled={busy}
                onClick={() => setText(x)}
              />
            ))}
          </div>
        )}
        <You asked={state.asked} />
        {reply ? (
          <ChatMessage
            role="reply"
            label="Dash Lead"
            avatar={faceOf("Dash Lead")}
          >
            <div className="flex flex-col gap-3">
              <span>
                {reply.needsAi
                  ? `This needs AI each time it runs: ${reply.needsAi}`
                  : reply.question}
              </span>
              <div className="flex flex-row flex-wrap gap-2">
                {reply.needsAi ? (
                  <Button2
                    size="sm"
                    title="Make it with AI"
                    onClick={() => onUseAi(state.words)}
                  />
                ) : null}
                <Button3
                  size="sm"
                  title="Start over"
                  onClick={state.sayAgain}
                />
              </div>
            </div>
          </ChatMessage>
        ) : null}
        {writing}
        <Problem>{error}</Problem>
      </CreateScreen>
    );
  }

  if (screen === "read") {
    return (
      <CreateScreen
        title=""
        onBack={state.sayAgain}
        goesOn={goesOn}
        testId="no-ai-read"
        edge={
          <ChatComposer
            ariaLabel="Tell Dash Lead what to change"
            value={text}
            onChange={setText}
            onSend={send}
            placeholder="Change something, e.g. make it 30 minutes"
            sendLabel="Rewrite"
            hint={null}
          />
        }
        footer={
          <>
            {why}
            <Button3
              size="sm"
              title="Edit the steps"
              disabled={busy}
              onClick={() => go("steps")}
            />
            {testIt}
            {save}
          </>
        }
      >
        <You asked={state.asked} />
        <ChatMessage
          role="reply"
          label="Dash Lead"
          avatar={faceOf("Dash Lead")}
        >
          {state.says ||
            "This never needs to think, so it runs without AI. Read what it will do, then test it or save it."}
        </ChatMessage>
        <Card
          variant="outline"
          title="Here's what it will do"
          padding="px-4 py-3"
        >
          <Top state={state}>
            <Field label="Steps">
              <StepLines job={job} actions={known.actions} />
            </Field>
            {(job.params || []).length ? (
              <Field label="You choose">
                {job.params.map((p) => (
                  <div key={p.key} className="py-2">
                    {`Which ${lower(p.label || p.key)}, each time you put this job in a workflow`}
                  </div>
                ))}
              </Field>
            ) : null}
          </Top>
        </Card>
        {writing}
        <Problem>{error}</Problem>
      </CreateScreen>
    );
  }

  if (screen === "add") {
    return (
      <CreateScreen
        title="Add a step"
        onBack={() => go("steps")}
        testId="no-ai-add"
      >
        <AddStep
          connection={bot.server}
          actions={known.actions[bot.server] || null}
          error={known.errors[bot.server] || null}
          onRetry={() => known.retry(bot.server)}
          onAdd={state.addStep}
        />
      </CreateScreen>
    );
  }

  if (screen === "test") {
    return (
      <CreateScreen
        title="Test it"
        onBack={() => go(state.from === "read" ? "read" : "steps")}
        testId="no-ai-test"
        footer={
          <>
            <TestAgain test={test} />
            {save}
          </>
        }
      >
        <TestJob job={job} actions={known.actions} test={test} />
        <Problem>{error}</Problem>
      </CreateScreen>
    );
  }

  return (
    <CreateScreen
      title="What should it do, step by step?"
      onBack={() => (state.asked.length ? go("read") : onBack())}
      onAskAi={() => go("describe")}
      askAiTitle="Describe it instead"
      goesOn={goesOn}
      testId="no-ai-steps"
      footer={
        <>
          {why}
          {testIt}
          {save}
        </>
      }
    >
      <Top state={state}>
        <OtherChoices job={job} onJob={state.setJob} />
      </Top>
      <StepEditor
        job={job}
        onJob={state.setJob}
        actions={known.actions}
        loading={known.loading}
        settings={state.settings}
        found={test.found}
        open={state.open}
        onOpen={state.setOpen}
        onAdd={() => go("add")}
      />
      <Problem>{error}</Problem>
    </CreateScreen>
  );
};

export default NoAiBot;
