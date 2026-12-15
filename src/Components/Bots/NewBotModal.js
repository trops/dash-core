import React, { useContext, useEffect, useRef, useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  ChatAvatar,
  Checkbox,
  ConfirmationModal,
  Modal,
  PageHead,
  SettingsModal,
  Sidebar,
  useStatusTokens,
} from "@trops/dash-react";
import { BotDetail } from "../Settings/details/BotDetail";
import { ADD_BOT_STEPS } from "./SettingsPages/pages";
import { copyExtras } from "./botCopy";
import { dropBotForm, keepBotForm } from "./botFormDrafts";
import { AppContext } from "../../Context/App/AppContext";
import { ComponentManager } from "../../ComponentManager";

const EMPTY = [];
// The same window as Bot settings (BotPageModal, DASH-287).
const WINDOW_WIDTH = "w-[min(1160px,calc(100vw-32px))]";
const WINDOW_HEIGHT = "h-[min(844px,calc(100vh-56px))]";
const NO_STATUS = {
  changes: 0,
  canSave: false,
  saving: false,
  error: null,
  name: "",
  needsJob: true,
};

const getWidgetConfig = (name) =>
  (name && ComponentManager.config(name)) || null;

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/**
 * NewBotModal — Add bot (DASH-288, dash-react's `Screens/Add bot` story):
 * the Bot settings window's frame with a new bot's steps in its menu — Name
 * and SOUL.md (with templates that fill both in), Skills, Tools and
 * permissions, Commands, Model — the same pages an existing bot has
 * (SettingsPages), one bot form (BotDetail) kept across them. The menu
 * moves between the steps (the board has no Back / Next, DASH-313). "Create bot" saves it through
 * `mainApi.bots.save` once it has a name and a job (and, as before, once a
 * test of it finishes: bot-test-run).
 *
 * Every way to make a blank bot or a copy ends here (DashboardStage hears
 * `dash:new-bot`): Create's ways (MakeWays: blank, a copy; the registry and
 * a file stay there), the Bots view's + Add bot, Manage › Bots and a form
 * kept in Recent. A bot for a dashboard joins its team and can show its
 * results there.
 *
 * Closing it with something entered asks first; what was typed is kept in
 * Recent either way (TST-003).
 *
 * @param {{ initial?: object, note?: string, draftId?: string,
 *   workspaceId?: string|null }|null} request  a copy's values (botCopy)
 *   and what came along, or {} for a blank bot
 * @param {() => void} onClose
 * @param {(bot) => void} [onSaved]  the created bot
 * @param {object[]} [workspaces]  dashboards (its team's name, events)
 * @param {{ title, status?, onBack, cancelRef? }} [withinCreate]  the whole
 *   form inside the Create window (lead-workspace release 8, mark 74):
 *   Create's title ("Making a bot", where it goes) with ← Back, no window
 *   of its own. Create bot hands the bot to `onSaved` (Create's made
 *   screen) instead of closing. `cancelRef.current()` is its ✕ (asks first
 *   when something was entered).
 */
export const NewBotModal = ({
  request,
  onClose,
  onSaved = null,
  workspaces = EMPTY,
  withinCreate = null,
}) => {
  const app = useContext(AppContext) || {};
  const statusTokens = useStatusTokens();
  const [step, setStep] = useState("soul");
  const [form, setForm] = useState(NO_STATUS);
  // The template picked (null: a blank bot) and what it wanted that this
  // Dash doesn't have.
  const [template, setTemplateKey] = useState(null);
  const [missing, setMissing] = useState([]);
  const setTemplate = (key, left = []) => {
    setTemplateKey(key);
    setMissing(left);
  };
  const [showOnDashboard, setShowOnDashboard] = useState(true);
  const [asksClose, setAsksClose] = useState(null);
  const formRef = useRef(null);
  const bodyRef = useRef(null);
  // The cursor starts in Name (the window's own focus goes to its ✕).
  useEffect(() => {
    if (!request) return undefined;
    const id = setTimeout(() => {
      const el =
        bodyRef.current &&
        bodyRef.current.querySelector('input[aria-label="Name"]');
      if (el) el.focus();
    }, 50);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!request) return null;

  const copy = !!request.initial && !request.draftId;
  const workspaceId =
    request.workspaceId === undefined || request.workspaceId === ""
      ? null
      : request.workspaceId;
  const ws =
    workspaceId === null
      ? null
      : workspaces.find((w) => w && String(w.id) === String(workspaceId)) ||
        null;

  // `then`: what closing does — the window's close, or (in Create) ← Back.
  const close = (then = null) => {
    setAsksClose(null);
    if (typeof then === "function") then();
    else onClose();
  };
  // Something entered (a name, a template, a page's setting): ask first.
  const leave = (then) => {
    if (form.changes > 0) setAsksClose({ then });
    else close(then);
  };
  const cancel = () => leave(null);
  if (withinCreate && withinCreate.cancelRef)
    withinCreate.cancelRef.current = cancel;

  const save = async (definition) => {
    const bots = botsApi();
    if (!bots || !bots.save) throw new Error("Saving bots isn't available.");
    const saved = await bots.save(definition);
    // Created: a form kept in Recent for it goes (TST-003).
    dropBotForm(request.draftId);
    // Its results on its dashboard (TEAM-012), as the Bots view's form did.
    if (ws && showOnDashboard && saved && saved.id && bots.addBotWidget) {
      await Promise.resolve(
        bots.addBotWidget(ws.id, { kind: "results", botId: saved.id }),
      ).catch(() => {});
    }
    // Closed once the form has marked it created (else its unmount would
    // keep it in Recent). In Create, the made screen follows instead.
    setTimeout(() => {
      if (!withinCreate) onClose();
      if (saved && saved.id && onSaved) onSaved(saved);
    }, 0);
    return saved;
  };

  const copyTeam =
    copy && request.initial.workspaceId != null
      ? workspaces.find(
          (w) => w && String(w.id) === String(request.initial.workspaceId),
        )
      : null;
  const extras = copy
    ? copyExtras(request.initial, copyTeam ? copyTeam.name : "")
    : [];
  const [, title, what, when] =
    ADD_BOT_STEPS.find(([k]) => k === step) || ADD_BOT_STEPS[0];
  // Test is offered on every step, never required (bot-test-run TST-001
  // AC6, John 2026-12-15).
  const testing = form.testPhase === "testing";
  const note = form.error ? (
    <span className={statusTokens.error.text} role="alert">
      {form.error}
    </span>
  ) : form.needsJob ? (
    "Give it a name and a job to create it. Everything else can wait."
  ) : testing ? (
    <span data-testid="bot-test-note">
      {form.testActivity ? `Testing… ${form.testActivity}` : "Testing…"}
    </span>
  ) : form.testPhase === "failed" ? (
    <span className={statusTokens.error.text} data-testid="bot-test-note">
      {`The test didn't finish${form.testError ? `: ${form.testError}` : "."}`}
    </span>
  ) : form.testPhase === "stopped" ? (
    <span data-testid="bot-test-note">Test stopped.</span>
  ) : form.testNote ? (
    <span data-testid="bot-test-note">{form.testNote}</span>
  ) : form.testedNow ? (
    <span data-testid="bot-test-note">
      Tested: it ran. Ready to create; its answer is on Name and SOUL.md.
    </span>
  ) : (
    "Ready to create. The rest uses defaults; change any of it now or later."
  );

  const body = (
    <div className="flex flex-col h-full w-full" data-testid="new-bot-modal">
      <SettingsModal inline>
        {withinCreate ? (
          // Create's title bar (the board's blank bot): ← Back to the
          // ways, "Making a bot", where it goes, ✕.
          <SettingsModal.Title
            padding="px-5 py-4"
            closeIconSize="h-[13px] w-[13px]"
            avatar={
              <Button3
                size="sm"
                title="← Back"
                onClick={() => leave(withinCreate.onBack)}
              />
            }
            title={withinCreate.title}
            status={
              withinCreate.status ? (
                <span data-testid="new-bot-status">{withinCreate.status}</span>
              ) : undefined
            }
            onClose={cancel}
          />
        ) : (
          <SettingsModal.Title
            padding="px-5 py-4"
            closeIconSize="h-[13px] w-[13px]"
            avatar={
              <ChatAvatar variant="empty" size="lg">
                +
              </ChatAvatar>
            }
            title={form.name || "New bot"}
            status={
              <span data-testid="new-bot-status">
                {copy ? "New bot, a copy" : "New bot"}
              </span>
            }
            onClose={cancel}
          />
        )}
        <Sidebar width="w-[260px]">
          <Sidebar.Content className="px-3">
            <Sidebar.Group label="The bot">
              <div className="flex flex-col gap-0.5">
                {ADD_BOT_STEPS.map(([key, label]) => (
                  <Sidebar.Item
                    key={key}
                    active={key === step}
                    attention={
                      key === "soul" && (form.needsJob || form.needsTest)
                    }
                    onClick={() => setStep(key)}
                  >
                    {label}
                  </Sidebar.Item>
                ))}
              </div>
            </Sidebar.Group>
          </Sidebar.Content>
        </Sidebar>
        <SettingsModal.Body padding="px-6 py-5">
          <div
            ref={bodyRef}
            className="flex flex-col gap-3"
            data-testid={`new-bot-step-${step}`}
          >
            {request.note ? (
              <div data-testid="bot-copy-note">
                <AlertBanner
                  variant="info"
                  size="compact"
                  message={
                    extras.length
                      ? `${request.note} Also came along, not shown in these steps: ${extras.join(", ")}. You can change these in its settings after you create it.`
                      : request.note
                  }
                />
              </div>
            ) : null}
            <PageHead key={step} title={title} what={what} when={when} />
            {/* One form across the steps: nothing typed is lost moving
                  between them. */}
            <BotDetail
              bot={null}
              isCreating
              page={step}
              formRef={formRef}
              onStatus={setForm}
              initial={request.initial || null}
              defaultWorkspaceId={workspaceId}
              providers={app.providers || {}}
              workspaces={workspaces}
              getWidgetConfig={getWidgetConfig}
              onSave={save}
              newBot={{
                template,
                setTemplate,
                missing,
                copy,
              }}
              // Closed before it's created: kept in Recent (TST-003).
              onLeave={(definition) =>
                keepBotForm({
                  definition,
                  workspaceId: ws ? ws.id : definition.workspaceId,
                  draftId: request.draftId || null,
                })
              }
            />
          </div>
        </SettingsModal.Body>
        <SettingsModal.Footer note={note}>
          {/* The board's footer (screen map marks 63, 70): Show results
                on the dashboard, Test (Test again once it has run), Close
                and Create bot. Test is offered, not required (John,
                2026-12-15). Let Planner walk me through it is
                gone (John, 2026-12-14): Ask AI is a way in Create. */}
          {ws ? (
            <Checkbox
              label={`Show its results on ${ws.name || "its dashboard"}`}
              checked={showOnDashboard}
              onChange={(on) => setShowOnDashboard(!!on)}
            />
          ) : null}
          <Button2
            title={
              testing
                ? "Testing…"
                : form.testPhase === "idle" || !form.testPhase
                  ? "Test"
                  : "Test again"
            }
            disabled={!form.canTest}
            onClick={() => formRef.current && formRef.current.test()}
          />
          <Button2 title="Close" onClick={cancel} />
          <Button
            title={form.saving ? "Creating…" : "Create bot"}
            disabled={!form.canSave}
            onClick={() => formRef.current && formRef.current.save()}
          />
        </SettingsModal.Footer>
      </SettingsModal>
      {/* Mounted only while asking: a dialog's layer is placed when it
            mounts, and one mounted with the window would sit beneath it. */}
      {asksClose ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setAsksClose(null)}
          title="Close without creating it?"
          message="What you entered is kept in Recent, so you can pick it up later."
          confirmLabel="Close"
          onConfirm={() => close(asksClose.then)}
          onCancel={() => setAsksClose(null)}
        />
      ) : null}
    </div>
  );
  // In Create the form is the window's body; otherwise its own window.
  if (withinCreate) return body;
  return (
    <Modal
      isOpen
      setIsOpen={(open) => {
        if (!open) cancel();
      }}
      width={WINDOW_WIDTH}
      height={WINDOW_HEIGHT}
    >
      {body}
    </Modal>
  );
};

export default NewBotModal;
