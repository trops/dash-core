import React from "react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { Card } from "@trops/dash-react";
import { ownerOf } from "../LeadWorkspace/workspaceContacts";
import { questionThreads } from "../Create/recentRows";

/**
 * The user's Lead conversations, newest first (DASH-308): every lead's
 * questions from Recent, each with its lead (`owner`, to open it with).
 * @param {object[]} entries  bots.listCreateRecent()
 * @param {number} now
 */
export function leadChats(entries, now = Date.now()) {
  const owners = new Map();
  const mine = (entries || []).filter((e) => {
    if (!e || !e.id || e.kind !== "question") return false;
    const o = ownerOf(e);
    if (o !== "role:dashlead" && !String(o || "").startsWith("lead:"))
      return false;
    owners.set(e.id, o);
    return true;
  });
  return questionThreads(mine, now).map((t) => ({
    ...t,
    owner: owners.get(t.id) || null,
  }));
}

/** A lead's name for a conversation's row. */
export function leadName(owner, leads) {
  if (owner === "role:dashlead") return "Dash Lead";
  const id = String(owner || "").slice("lead:".length);
  const lead = (leads || []).find((l) => l && String(l.botId) === id);
  return lead ? lead.leadName || "Team lead" : null;
}

/**
 * PlannerChats — History's first part (DASH-308): the user's past Lead
 * conversations (the Lead workspace's Recents), as cards like the jobs
 * under them. A click opens one in a window over the app, never inside
 * the narrow rail; that window's Recents deletes them.
 *
 * @param {object[]} threads  leadChats()
 * @param {object[]} leads  every team lead (listLeads)
 * @param {(thread) => void} onOpen
 */
export const PlannerChats = ({ threads = [], leads = [], onOpen }) => {
  const { strong } = useConfigTokens();
  // None yet: nothing here (History then shows its jobs, or says it's empty).
  if (!threads.length) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="planner-chats">
      {threads.map((t) => {
        const from = [
          leadName(t.owner, leads),
          String(t.sub || "").split(" · ")[0],
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <button
            key={t.id}
            type="button"
            className="text-left"
            onClick={() => onOpen(t)}
            data-testid="planner-chat"
          >
            <Card variant="outline" padding="p-3" rounded="rounded-xl">
              <span className="flex flex-col gap-1.5">
                <span className="text-xs dr-role-faint">{from}</span>
                <span className={`text-sm ${strong}`}>{t.title}</span>
              </span>
            </Card>
          </button>
        );
      })}
    </div>
  );
};

export default PlannerChats;
