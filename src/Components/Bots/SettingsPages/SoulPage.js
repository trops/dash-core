import React from "react";
import {
  AlertBanner,
  Button2,
  InputText,
  TextArea,
  useDashTokens,
} from "@trops/dash-react";
import { BuiltinInstructions } from "../../Settings/details/BuiltinInstructions";
import { TestResult } from "../TestResult";
import { Field } from "./parts";

export const SOUL_BOX = { height: "220px", resize: "vertical" };
const LEAD_BOX = { height: "128px", resize: "vertical" };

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
      <Field label="Name">
        <InputText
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
          {soul}
          <BuiltinInstructions botId={(bot && bot.id) || null} kind="bot" />
        </>
      )}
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
