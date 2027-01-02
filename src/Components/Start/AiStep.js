import React, { useContext, useEffect, useRef, useState } from "react";
import { Button, Button2, Card, FontAwesomeIcon } from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { ApiKeyField } from "../Settings/sections/AiApiKeyField";
import { JOB_ROWS, cheaperDefaults } from "../Settings/sections/aiSettingsText";
import { AiWindow } from "../Settings/aiProviders/AiWindow";
import { OwnModelWindow } from "../Settings/aiProviders/OwnModelWindow";
import { useModelList } from "../Settings/useModelList";

const saveAi = (patch) => window.mainApi.bots.setSettings({ ai: patch });

/** What's wrong with Claude Code here, and what to do about it. */
const CLAUDE_HELP = {
  missing: {
    what: "Claude Code isn't installed on this computer.",
    fix: "Install it, then run this in a terminal to sign in:",
  },
  "signed-out": {
    what: "Claude Code is installed, but it isn't signed in with a Claude account.",
    fix: "Run this in a terminal to sign in:",
  },
};

const Choice = ({ name, about, done, action, busy = false, onClick }) => (
  <Card padding="p-0">
    <div className="ds-ai">
      <div>
        <div className="ds-name">{name}</div>
        <div className="ds-muted">{about}</div>
      </div>
      {done ? (
        <span className="ds-ok" role="status">
          <FontAwesomeIcon icon="check" className="h-3 w-3" />
          Connected
        </span>
      ) : (
        <Button2
          title={busy ? "Checking…" : action}
          ariaLabel={`${action}: ${name}`}
          disabled={busy}
          onClick={onClick}
        />
      )}
    </div>
  </Card>
);

/**
 * AiStep — step 2: an AI model, connected without leaving the screen, with
 * Settings › AI models' own windows. A key or a server becomes what Dash
 * runs on when nothing else is connected, so the bots can work.
 *
 * @param {object} ai  useAiReady({ signIn: true })
 * @param {React.ReactNode} head  the heading, on the same line as Add a
 *   provider, which is how a second one is added
 * @param {React.ReactNode} [children]  a line under the heading
 */
export const AiStep = ({ ai, head, children }) => {
  const appContext = useContext(AppContext) || {};
  const { models } = useModelList();
  const [open, setOpen] = useState(null);
  const [checking, setChecking] = useState(false);
  const { claude, key, own, server } = ai;
  const subscribed = claude === "ready";

  const connectClaude = async () => {
    setChecking(true);
    const state = await ai.recheck();
    setChecking(false);
    setOpen(state === "ready" ? null : "claude");
  };

  // What was there when the window opened: only something new is switched to.
  const had = useRef({});
  const show = (which) => {
    had.current = { key: !!key, server: !!server };
    setOpen(which);
  };
  useEffect(() => {
    if (open !== "key" || !key || had.current.key) return;
    had.current.key = true;
    setOpen(null);
    if (subscribed || server) return;
    (async () => {
      const now = await window.mainApi.bots.getSettings();
      await saveAi({
        backend: "api",
        defaults: cheaperDefaults(models, now.aiResolved),
      });
    })().catch((e) => console.warn("[AiStep] key not switched to:", e));
  }, [open, key, server, subscribed, models]);
  useEffect(() => {
    if (open !== "server" || !server || had.current.server) return;
    had.current.server = true;
    if (subscribed || key) return;
    (async () => {
      // One job at a time: a model may be refused for one and fit the rest.
      for (const { job } of JOB_ROWS) {
        try {
          await saveAi({ defaults: { [job]: server } });
        } catch (e) {
          console.warn(`[AiStep] ${job} can't use it:`, e);
        }
      }
    })();
  }, [open, key, server, subscribed]);

  const help = CLAUDE_HELP[claude];
  return (
    <>
      <div className="ds-line-head">
        {head}
        <div className="ds-acts">
          <Button2 title="Add a provider" onClick={() => show("server")} />
        </div>
      </div>
      {children}
      <div className="ds-three ds-ais">
        <Choice
          name="Claude subscription"
          about="Your Claude Code login"
          action="Connect"
          done={subscribed}
          busy={checking}
          onClick={connectClaude}
        />
        <Choice
          name="Anthropic API key"
          about="Pay for what you use"
          action="Add key"
          done={!!key}
          onClick={() => show("key")}
        />
        <Choice
          name="Another provider"
          about="Or a server of your own"
          action="Add"
          done={own.servers.length > 0}
          onClick={() => show("server")}
        />
      </div>
      {open === "claude" && help ? (
        <AiWindow
          title="Connect your Claude subscription"
          testId="start-claude"
          onClose={() => setOpen(null)}
          footer={
            <Button
              title={checking ? "Checking…" : "Check again"}
              disabled={checking}
              onClick={connectClaude}
            />
          }
        >
          <p className="text-sm">{help.what}</p>
          <p className="text-sm">{help.fix}</p>
          <code className="text-sm font-mono">claude auth login</code>
        </AiWindow>
      ) : null}
      {open === "key" ? (
        <AiWindow
          title="Add an Anthropic API key"
          testId="start-key"
          onClose={() => setOpen(null)}
          footer={<Button2 title="Cancel" onClick={() => setOpen(null)} />}
        >
          <ApiKeyField anthropic={key} appContext={appContext} />
        </AiWindow>
      ) : null}
      {open === "server" ? (
        <OwnModelWindow
          server={null}
          actions={own}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
};
