/**
 * BotGrantDetail — one bot in Privacy & Security (DASH-96): what it may use
 * without asking, worded as on the bot's page and changed the same way
 * (AlwaysAllowedList's Ask again), a link to its settings, and Ask again
 * for everything. A grant whose bot was deleted is flagged and revoked.
 *
 * A bot has no manifest, so nothing here is ever "stale".
 */
import React, { useState } from "react";
import { Button3, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { AlwaysAllowedList } from "../../Bots/AlwaysAllowedList";
import { openBotSettings } from "../../Jobs/NeedsYouCards";
import { askAgainText } from "./botGrants";

const api = () => (typeof window !== "undefined" ? window.mainApi : null);

/**
 * @param {{ botId, name, exists, servers }} grant  splitBotGrants() entry
 * @param {() => void} onChanged  reload the list
 */
export const BotGrantDetail = ({ grant, onChanged = null }) => {
  const { muted, strong } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!grant) return null;
  const { botId, name, exists, servers } = grant;

  const done = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("dash:always-allowed-changed", { detail: { botId } }),
      );
    }
    if (onChanged) onChanged();
  };

  // Everything at once, through the bot page's own Ask again.
  const askAgainForAll = async () => {
    const bots = api() && api().bots;
    if (!bots || !bots.listAlwaysAllowed || !bots.forgetAlwaysAllowed) return;
    setBusy(true);
    setFailed(false);
    try {
      const rows = (await bots.listAlwaysAllowed(botId)) || [];
      for (const row of rows) await bots.forgetAlwaysAllowed(botId, row);
      done();
    } catch (_e) {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  // Its bot is gone: the grant is only taken out of the store.
  const revokeGone = async () => {
    const mcp = api() && api().widgetMcp;
    if (!mcp || !mcp.revoke) return;
    setBusy(true);
    setFailed(false);
    try {
      await mcp.revoke(botId);
      done();
    } catch (_e) {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      // Flat in Privacy & Security's detail column (DASH-305).
      className="flex flex-col gap-4"
      data-testid="privacy-bot-detail"
    >
      <div className="flex flex-col gap-0.5">
        <h1 className="text-xl font-semibold">{name}</h1>
        <span className={`text-sm ${muted}`}>
          {exists
            ? "A bot. What it may use without asking, as on its page."
            : `A bot that no longer exists (${botId}).`}
        </span>
      </div>
      {exists ? (
        <>
          <span>
            <button
              type="button"
              onClick={() => openBotSettings(botId)}
              className={`text-sm ${strong} underline`}
            >
              Open bot settings ›
            </button>
          </span>
          <AlwaysAllowedList botId={botId} providers={[]} />
          <div className="flex flex-col gap-1">
            <span>
              <Button3
                size="sm"
                title="Ask again for everything"
                disabled={busy}
                onClick={askAgainForAll}
              />
            </span>
            <span className={`text-xs ${muted}`}>{askAgainText(name)}</span>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2" data-testid="privacy-bot-gone">
          <span className={`text-sm ${strong}`}>
            This bot no longer exists.
          </span>
          <span className={`text-xs ${muted}`}>
            It was allowed to use{" "}
            {servers.length ? servers.join(", ") : "some tools"} without asking.
            Nothing uses this grant now.
          </span>
          <span>
            <Button3
              size="sm"
              title="Revoke"
              disabled={busy}
              onClick={revokeGone}
            />
          </span>
        </div>
      )}
      {failed ? (
        <span role="alert" className={`text-xs ${statusTokens.error.icon}`}>
          Dash couldn&apos;t change it. Try again.
        </span>
      ) : null}
    </div>
  );
};

export default BotGrantDetail;
