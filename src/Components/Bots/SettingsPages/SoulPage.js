import React, { useState } from "react";
import {
  AlertBanner,
  Button2,
  Checkbox,
  ConfirmationModal,
  Field,
  InputText,
  SelectableCard,
  TextArea,
  useDashTokens,
} from "@trops/dash-react";
import { BuiltinInstructions } from "../../Settings/details/BuiltinInstructions";
import { TestResult } from "../TestResult";
import {
  BOT_TEMPLATES,
  editedSinceTemplate,
  templateOf,
} from "../botTemplates";

export const SOUL_BOX = { height: "220px", resize: "vertical" };
const LEAD_BOX = { height: "128px", resize: "vertical" };

/**
 * Add bot's templates (DASH-288): picking one fills in the name and SOUL.md.
 * Over something the user wrote (not what a template put there) it asks
 * before replacing it.
 */
function TemplatePicker({ form }) {
  const { name, setName, instructions, setInstructions, newBot } = form;
  const [asking, setAsking] = useState(null);
  const apply = (key) => {
    const t = templateOf(key);
    if (!t) return;
    setName(t.name);
    setInstructions(t.soul);
    newBot.setTemplate(key);
  };
  const pick = (key) => {
    if (key === newBot.template) return;
    if (editedSinceTemplate(newBot.template, name, instructions))
      setAsking(key);
    else apply(key);
  };
  const asked = templateOf(asking);
  return (
    <Field
      label="Or start from a template"
      hint="Fills in the name and SOUL.md. You can change any of it."
      testId="bot-templates"
    >
      <div className="grid grid-cols-3 gap-2.5">
        {BOT_TEMPLATES.map((t) => (
          <SelectableCard
            key={t.key}
            label={t.label}
            description={t.line}
            align="start"
            selected={newBot.template === t.key}
            onSelect={() => pick(t.key)}
          />
        ))}
      </div>
      {asked ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setAsking(null)}
          title="Replace what you wrote?"
          message={
            asked.key === "blank"
              ? "Blank clears the name and SOUL.md you wrote."
              : `${asked.label} replaces the name and SOUL.md you wrote with its own.`
          }
          confirmLabel="Replace"
          onConfirm={() => {
            setAsking(null);
            apply(asked.key);
          }}
          onCancel={() => setAsking(null)}
        />
      ) : null}
    </Field>
  );
}

/**
 * SOUL.md: its name and its instructions (a lead's or a Dash team role's
 * own, added after the built-in ones), and a test run of the form as it
 * stands.
 */
export const SoulPage = ({ form }) => {
  const t = useDashTokens();
  const {
    bot,
    name,
    setName,
    instructions,
    setInstructions,
    hasBuiltin,
    isTeamRole,
    program,
    botTest,
    testPrompt,
    setTestPrompt,
    handleTest,
    canTest,
    testRef,
    schedulePrompt,
    isCreating,
    newBot,
  } = form;
  const soul = (
    <TextArea
      ariaLabel={hasBuiltin ? "Your instructions" : "SOUL.md"}
      value={instructions}
      onChange={setInstructions}
      placeholder={
        hasBuiltin
          ? "Add duties, preferences or tone. Built-in instructions always apply."
          : "Who this bot is and how it works."
      }
      rows={hasBuiltin ? 5 : 10}
      inputClassName="font-mono text-sm"
      // The mockup's box: about 220px, scrolling inside (DASH-287 review).
      style={hasBuiltin ? LEAD_BOX : SOUL_BOX}
      data-testid="bot-instructions"
    />
  );
  return (
    <>
      <Field
        label="Name"
        hint={
          newBot
            ? "Everything else already has a sensible default: change it now or later."
            : null
        }
        hintBelow
      >
        <InputText
          autoFocus={!!newBot}
          value={name}
          onChange={setName}
          placeholder="e.g. PR Digest"
          ariaLabel="Name"
          height="h-9"
          inputClassName="text-sm"
        />
      </Field>
      {hasBuiltin ? (
        <>
          <BuiltinInstructions
            botId={bot && bot.id}
            kind={isTeamRole ? "role" : "lead"}
          />
          <Field
            label="Your instructions"
            hint={
              isTeamRole
                ? "Added after the built-in ones: duties, preferences or tone. The built-in ones decide what this role can do and the format of its answers, which Dash reads."
                : "Added after the built-in ones: duties, preferences or tone. The built-in ones decide what this bot can do."
            }
          >
            {soul}
          </Field>
        </>
      ) : program ? (
        <AlertBanner quiet showIcon={false} animate={false} variant="info">
          {`${name.trim() || "This bot"} runs a program, not an AI: choose it on the Model page.`}
        </AlertBanner>
      ) : (
        <>
          {newBot ? <Field label="SOUL.md">{soul}</Field> : soul}
          {/* Add bot: the templates right under what they fill in. */}
          {newBot ? <TemplatePicker form={form} /> : null}
          <BuiltinInstructions botId={(bot && bot.id) || null} kind="bot" />
        </>
      )}
      {newBot && newBot.dashboardName ? (
        <Checkbox
          label={`Show its results on ${newBot.dashboardName}`}
          checked={newBot.showOnDashboard}
          onChange={(on) => newBot.setShowOnDashboard(!!on)}
        />
      ) : null}
      {hasBuiltin ? null : (
        <Field
          label="Test it"
          hint="Runs it once as the form stands, before you save. Nothing it changes is kept."
          testId="bot-test"
        >
          <div className="flex items-center gap-2">
            <InputText
              className="flex-1"
              height="h-9"
              inputClassName="text-sm"
              ariaLabel="Test it with"
              value={testPrompt}
              onChange={setTestPrompt}
              placeholder={
                schedulePrompt.trim()
                  ? `What it's asked on its schedule: ${schedulePrompt.trim()}`
                  : "What to ask it (optional)"
              }
            />
            <Button2
              size="sm"
              title={
                botTest.phase === "testing"
                  ? "Testing…"
                  : botTest.phase === "idle"
                    ? "Test"
                    : "Test again"
              }
              disabled={!canTest}
              onClick={handleTest}
            />
          </div>
          {botTest.phase !== "idle" ? (
            <div ref={testRef} className={t.text}>
              <TestResult
                test={botTest}
                botName={name.trim()}
                isCreating={isCreating}
                onStop={botTest.stop}
                onTestAgain={handleTest}
              />
            </div>
          ) : null}
        </Field>
      )}
    </>
  );
};

export default SoulPage;
