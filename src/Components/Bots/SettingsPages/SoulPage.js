import React, { useEffect, useRef, useState } from "react";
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
  templateFill,
  templateOf,
} from "../botTemplates";

export const SOUL_BOX = { height: "220px", resize: "vertical" };
const LEAD_BOX = { height: "128px", resize: "vertical" };

/**
 * Add bot's templates (DASH-288): three cards; none picked is a blank bot.
 * Picking one fills in the name, SOUL.md, skills, services, built-in tools
 * and commands (only skills and providers this Dash has; the rest are
 * named under the cards). Picking the chosen one again goes back to blank.
 * Over a name or SOUL.md the user wrote it asks before replacing it.
 */
function TemplatePicker({ form }) {
  const t = useDashTokens();
  const {
    name,
    setName,
    instructions,
    setInstructions,
    newBot,
    skillsState,
    availableServers,
    setSelectedServers,
    setBuiltinTools,
    setAllowedCommands,
  } = form;
  const [asking, setAsking] = useState(undefined);
  const [library, setLibrary] = useState([]);
  const gridRef = useRef(null);
  useEffect(() => {
    let live = true;
    const api = window.mainApi && window.mainApi.skills;
    if (!api || !api.list) return undefined;
    Promise.resolve(api.list())
      .then((list) => {
        if (live)
          setLibrary(
            (list || [])
              .filter((s) => !(s.problems || []).length)
              .map((s) => s.name),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const apply = (key) => {
    const fill = templateFill(key, {
      skills: library,
      servers: availableServers || [],
    });
    setName(fill.name);
    setInstructions(fill.soul);
    skillsState.setSkills(fill.skills);
    skillsState.setAlways([]);
    setSelectedServers(fill.servers);
    setBuiltinTools(fill.builtinTools);
    setAllowedCommands(fill.commands.join("\n"));
    newBot.setTemplate(key, fill.missing);
    // The chosen card stays in view (DASH-288 review).
    setTimeout(() => {
      const el =
        gridRef.current &&
        gridRef.current.querySelector('[aria-pressed="true"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }, 0);
  };
  const pick = (key) => {
    const next = key === newBot.template ? null : key;
    if (editedSinceTemplate(newBot.template, name, instructions))
      setAsking(next);
    else apply(next);
  };
  const asked = asking === undefined ? null : templateOf(asking);
  const missing = newBot.missing || [];
  return (
    <Field
      label="Or start from a template"
      hint="Fills in the SOUL.md, skills and tools. You can change any of it."
      testId="bot-templates"
    >
      <div className="grid grid-cols-3 gap-2.5" ref={gridRef}>
        {BOT_TEMPLATES.map((tpl) => (
          <SelectableCard
            key={tpl.key}
            label={tpl.label}
            description={tpl.line}
            align="start"
            selected={newBot.template === tpl.key}
            onSelect={() => pick(tpl.key)}
          />
        ))}
      </div>
      {missing.length ? (
        <span className={`text-sm ${t.muted}`} data-testid="template-missing">
          {`Not in your Dash, so left out: ${missing.join(", ")}.`}
        </span>
      ) : null}
      {asking !== undefined ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setAsking(undefined)}
          title={
            newBot.copy && !newBot.template
              ? "Replace the copied text?"
              : "Replace what you wrote?"
          }
          message={
            asked
              ? `${asked.label} replaces the name and SOUL.md with its own.`
              : "A blank bot clears the name and SOUL.md."
          }
          confirmLabel="Replace"
          onConfirm={() => {
            const key = asking;
            setAsking(undefined);
            apply(key);
          }}
          onCancel={() => setAsking(undefined)}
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
          : newBot
            ? "Who it is and how it works, in general terms. Leave out repos and tickets: each dashboard's brief and the task supply those."
            : "Who this bot is and how it works."
      }
      // Add bot: four rows that grow (the story and mockup), so the first
      // step fits; Bot settings: the mockup's fixed box (DASH-287 review).
      rows={hasBuiltin ? 5 : newBot ? 4 : 10}
      autoGrow={!!newBot}
      inputClassName="font-mono text-sm"
      style={hasBuiltin ? LEAD_BOX : newBot ? undefined : SOUL_BOX}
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
          placeholder={newBot ? "e.g. Docs" : "e.g. PR Digest"}
          ariaLabel="Name"
          height={newBot ? "h-10" : "h-9"}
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
          {/* Add bot leaves the always-on rules to Bot settings, so its
              first step fits (DASH-288 review). */}
          {newBot ? null : (
            <BuiltinInstructions botId={(bot && bot.id) || null} kind="bot" />
          )}
        </>
      )}
      {newBot && newBot.dashboardName ? (
        <Checkbox
          label={`Show its results on ${newBot.dashboardName}`}
          checked={newBot.showOnDashboard}
          onChange={(on) => newBot.setShowOnDashboard(!!on)}
        />
      ) : null}
      {/* Add bot tests from its footer (DASH-288 review); its answer shows
          here once a test has run. */}
      {newBot ? (
        botTest.phase !== "idle" ? (
          <Field label="Its test" testId="bot-test">
            <div ref={testRef} className={t.text}>
              <TestResult
                test={botTest}
                botName={name.trim()}
                isCreating={isCreating}
                onStop={botTest.stop}
                onTestAgain={handleTest}
              />
            </div>
          </Field>
        ) : null
      ) : hasBuiltin ? null : (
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
