import { useCallback, useContext, useEffect, useState } from "react";
import { AppContext } from "../../Context/App/AppContext";
import { useAiProviders } from "../Settings/aiProviders/useAiProviders";

/** The saved Anthropic API key's connection, [name, provider], or null. */
export const anthropicKey = (providers) =>
  Object.entries(providers || {}).find(
    ([, p]) =>
      p &&
      p.type === "anthropic" &&
      (p.providerClass || "credential") === "credential",
  ) || null;

/** The first model on the user's servers that can use tools, or null. */
export function ownModel(servers) {
  for (const s of servers || []) {
    const m = ((s.config && s.config.models) || []).find(
      (x) => x.can && x.can.tools,
    );
    if (m) return { provider: s.id, model: m.value };
  }
  return null;
}

/**
 * Claude Code on this computer: "ready" | "signed-out" | "missing". Whether
 * it's signed in comes with its connectors' list (no model call); an older
 * one that can't say counts as ready, as Setup does.
 */
async function claudeState(signIn) {
  const api = window.mainApi || {};
  const cli =
    api.llm && api.llm.checkCliAvailable
      ? await api.llm.checkCliAvailable().catch(() => null)
      : null;
  if (!cli || !cli.available) return "missing";
  if (!signIn || !api.bots || !api.bots.listClaudeConnectors) return "ready";
  const res = await api.bots
    .listClaudeConnectors({ refresh: signIn === "again" })
    .catch(() => null);
  if (res && res.state === "not-installed") return "missing";
  return res && res.state === "not-signed-in" ? "signed-out" : "ready";
}

/**
 * useAiReady — which AI models are connected, for the first screen and the
 * home screen's box.
 * @param {{ signIn?: boolean }} [opts]  also ask whether Claude Code is
 *   signed in (the first screen)
 */
export function useAiReady({ signIn = false } = {}) {
  const { providers } = useContext(AppContext) || {};
  const own = useAiProviders();
  const [claude, setClaude] = useState(null);
  useEffect(() => {
    let live = true;
    claudeState(signIn).then((s) => live && setClaude(s));
    return () => {
      live = false;
    };
  }, [signIn]);
  const recheck = useCallback(async () => {
    const s = await claudeState("again");
    setClaude(s);
    return s;
  }, []);
  const key = anthropicKey(providers);
  const server = ownModel(own.servers);
  return {
    claude,
    recheck,
    key,
    own,
    server,
    // null until it's known.
    ready: claude === "ready" || !!key || !!server || (claude ? false : null),
  };
}
