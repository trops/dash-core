import React, { useState } from "react";
import { PublishBotDialog } from "../PublishBotDialog";
import { useRegistryAuthGate } from "../../../hooks/useRegistryAuthGate";
import { CantPublishModal } from "../../Settings/details/OwnConnections";
import { openCreate } from "../../../utils/openCreate";

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The team's actions the old team view had, kept on the Workflow screen
 * (DASH-307): + Add bot (the Create window, release 8; `addBot({ onMade,
 * step })` hears the bot it makes), Export team, Publish team or
 * a bot (with its registry sign-in and dialog), and a bot widget placed on
 * the dashboard. What they did goes to `setNote` ({ text, details? }).
 * Render `dialogs` once.
 */
export function useTeamActions({ workspace, refresh, setNote }) {
  const workspaceId = workspace ? workspace.id : null;
  const { ensureAuthed, authGate, isAuthGateOpen } = useRegistryAuthGate();
  const [publish, setPublish] = useState(null); // { target, preview, result, error }
  const [publishing, setPublishing] = useState(false);
  // It uses a connection nobody else could run: { problems, what?, verb? }.
  const [stopped, setStopped] = useState(null);

  // `onMade(bot)`: called with the bot once it's made (a step's "make a
  // new one" puts it in the line there, DASH-321). It opens the Create
  // window on Making a bot — for this dashboard (screen map mark 66); the
  // Workflow then says where the bot is (`step`, its number).
  const addBot = (opts) => {
    const onMade =
      opts && typeof opts.onMade === "function" ? opts.onMade : null;
    const step = opts && opts.step ? opts.step : null;
    openCreate({
      // Dashboard settings › Team's Add bots window (DASH-334): "team",
      // and a registry bot's review (`registryRef`).
      ...(opts && opts.registryRef ? { registryRef: opts.registryRef } : {}),
      making: {
        kind: "bot",
        from: (opts && opts.from) || "step",
        target: {
          id: String(workspaceId),
          name: (workspace && workspace.name) || "",
        },
      },
      onMade: async (bot) => {
        if (onMade) await onMade(bot);
        if (bot && step)
          setNote({ text: `${bot.name || "The new bot"} is step ${step}.` });
      },
    });
  };

  const exportTeam = async () => {
    const b = botsApi();
    if (!b || !b.exportTeam || !workspace) return;
    if (!(await ensureAuthed({ message: "Sign in to export this team." })))
      return;
    const r =
      (await b.exportTeam(workspace.id, { name: workspace.name })) || {};
    if (r.saved) {
      const file = String(r.filePath || "")
        .split(/[\\/]/)
        .pop();
      setNote({
        text: `Saved ${file} (${plural(r.members, "bot", "bots")}).`,
        details: r.notIncluded || [],
      });
    } else if (r.connectionProblems) {
      setStopped({ problems: r.connectionProblems, verb: "exported" });
    } else if (r.error) setNote({ text: r.error });
  };

  const openPublish = async (kind, botId = null) => {
    const b = botsApi();
    if (!b || !b.previewPublish || !workspace) return;
    const signedIn = await ensureAuthed({
      message: "Sign in to the Dash registry to publish.",
    });
    if (!signedIn) return;
    const target = {
      kind,
      workspaceId: workspace.id,
      ...(botId ? { botId } : {}),
      name: workspace.name,
    };
    const preview = (await b.previewPublish(target)) || {};
    if (preview.connectionProblems) {
      setStopped({
        what: kind === "team" ? "team" : "bot",
        problems: preview.connectionProblems,
      });
      return;
    }
    if (preview.error) {
      setNote({ text: preview.error });
      return;
    }
    setPublish({ target, preview, result: null, error: null });
  };

  const doPublish = async (meta) => {
    const b = botsApi();
    if (!b || !publish) return;
    setPublishing(true);
    try {
      const r = (await b.publish({ ...publish.target, meta })) || {};
      setPublish((p) =>
        p
          ? r.success
            ? { ...p, result: r, error: null }
            : { ...p, error: r.error || "Publish failed." }
          : p,
      );
      if (r.success) refresh();
    } finally {
      setPublishing(false);
    }
  };

  // A Bot results widget for one bot, or the team's Bot activity widget.
  const showOnDashboard = async (kind, botId = null) => {
    const b = botsApi();
    if (!b || !b.addBotWidget || !workspace) return null;
    return (
      (await b.addBotWidget(
        workspace.id,
        kind === "results" ? { kind, botId } : { kind },
      )) || {}
    );
  };

  const dialogs = (
    <>
      {stopped ? (
        <CantPublishModal
          isOpen
          what="team"
          {...stopped}
          onBack={() => setStopped(null)}
          onOpenConnections={() => setStopped(null)}
        />
      ) : null}
      {publish ? (
        <PublishBotDialog
          open
          preview={publish.preview}
          publishing={publishing}
          result={publish.result}
          error={publish.error}
          onPublish={doPublish}
          onClose={() => setPublish(null)}
        />
      ) : null}
      {/* Last, so the sign-in prompt stacks above the publish dialog. Only
          while open: a closed Modal still counts as a dialog nested in
          Dashboard settings, which then hides the dashboard behind it
          (headlessui 1.4 aria-hidden + inert on the app root). */}
      {isAuthGateOpen ? authGate : null}
    </>
  );

  return { addBot, exportTeam, openPublish, showOnDashboard, dialogs };
}
