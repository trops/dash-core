import React, { useCallback, useEffect, useState } from "react";
import { Button3, Checkbox, Switch, Tag } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { RiskTag, RiskWhy } from "../risk";
import { SettingsSection, useDraft, useDraftPart } from "../AppSettingsPage";

/**
 * Settings › MCP Server › Tools (DASH-37): every tool Dash's MCP server
 * offers, in groups, each with its own switch — a flat section whose
 * switches wait for the page's Save (DASH-305). A tool that's off isn't
 * offered to clients at all. Bots come first, with the bot tools' own
 * settings: the task passphrase before a bot is made or changed, and which
 * teams' bots MCP clients may see and change.
 *
 * @param {object[]} [workspaces]  dashboards (the teams to choose from)
 */

function mcpApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.mcpDashServer
    : null;
}
function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

// A tool's description, to its first sentence.
const firstSentence = (text) => {
  const t = String(text || "");
  const i = t.indexOf(". ");
  return i < 0 ? t : t.slice(0, i + 1);
};

const countText = (list) =>
  `${list.filter((t) => t.on).length} of ${list.length} on`;

const ToolRow = ({ tool, on, onToggle }) => {
  const { muted, strong, hairline } = useConfigTokens();
  return (
    <div
      className={`flex flex-row items-center justify-between gap-3 py-2 border-t ${hairline}`}
      data-testid={`mcp-tool-${tool.name}`}
    >
      <div className="flex flex-col min-w-0">
        <span className="flex flex-row flex-wrap items-center gap-2">
          <span className={`text-sm font-medium font-mono ${strong}`}>
            {tool.name}
          </span>
          <RiskTag level={tool.risk} />
        </span>
        <span className={`text-xs ${muted}`}>
          {firstSentence(tool.description)}
        </span>
        <RiskWhy text={tool.riskWhy} />
      </div>
      <Switch
        checked={!!on}
        onChange={(next) => onToggle(tool.name, next)}
        ariaLabel={tool.name}
      />
    </div>
  );
};

const GroupHeader = ({ label, list, badge = null, children = null }) => {
  const { muted, strong } = useConfigTokens();
  return (
    <div className="flex flex-row items-center gap-2">
      <span className={`text-sm font-semibold ${strong}`}>{label}</span>
      {badge}
      <span className="flex-1" />
      <span
        className={`text-xs ${muted}`}
        data-testid={`mcp-tools-count-${label}`}
      >
        {countText(list)}
      </span>
      {children}
    </div>
  );
};

export const McpToolsSection = ({ workspaces = [] }) => {
  const { muted, strong, hairline } = useConfigTokens();
  const [tools, setTools] = useState(null);
  // Bot tools' settings: { asksPassphrase, allTeams, teams: [ids] }.
  const [botSettings, setBotSettings] = useState(null);
  // They couldn't be read: said so, rather than leaving the switches out.
  const [botSettingsFailed, setBotSettingsFailed] = useState(false);
  const [open, setOpen] = useState({});

  const load = useCallback(() => {
    const api = mcpApi();
    if (api && api.listTools) {
      Promise.resolve(api.listTools())
        .then((list) => setTools(Array.isArray(list) ? list : []))
        .catch(() => setTools([]));
    }
    const bots = botsApi();
    if (bots && bots.getMcpBotSettings) {
      Promise.resolve(bots.getMcpBotSettings())
        .then((s) => {
          setBotSettings(s || null);
          setBotSettingsFailed(!s);
        })
        .catch(() => {
          setBotSettings(null);
          setBotSettingsFailed(true);
        });
    } else {
      setBotSettingsFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // What's saved, flat: "tool:<name>", "asks", "allTeams", "team:<id>".
  const saved = {};
  (tools || []).forEach((t) => {
    saved[`tool:${t.name}`] = !!t.on;
  });
  if (botSettings) {
    saved.asks = !!botSettings.asksPassphrase;
    saved.allTeams = !!botSettings.allTeams;
    const chosen = new Set((botSettings.teams || []).map(String));
    workspaces.forEach((w) => {
      saved[`team:${w.id}`] = chosen.has(String(w.id));
    });
  }
  const draft = useDraft(saved);
  const v = draft.value;

  useDraftPart("mcp-tools", {
    dirty: draft.dirty,
    discard: draft.reset,
    save: async () => {
      const changes = draft.changes;
      const api = mcpApi();
      const bots = botsApi();
      try {
        for (const key of Object.keys(changes)) {
          const on = changes[key];
          if (key.startsWith("tool:")) {
            const name = key.slice(5);
            try {
              const list = await api.setToolOn(name, on);
              if (Array.isArray(list)) setTools(list);
            } catch (_e) {
              throw new Error(`Couldn't turn ${name} ${on ? "on" : "off"}.`);
            }
          } else if (key === "asks") {
            const s = await bots.setAsksBotPassphrase(on);
            if (s && typeof s === "object") setBotSettings(s);
          } else if (key === "allTeams") {
            const s = await bots.setTakesMcpBots("*", on);
            if (s && typeof s === "object") setBotSettings(s);
          } else if (key.startsWith("team:")) {
            const w = workspaces.find((x) => `team:${x.id}` === key);
            const s = await bots.setTakesMcpBots(w ? w.id : key.slice(5), on);
            if (s && typeof s === "object") setBotSettings(s);
          }
        }
        draft.reset();
      } catch (err) {
        // What did save is shown as saved; the rest stays to try again.
        load();
        throw new Error(
          `${(err && err.message) || "Couldn't change that."} Try again.`,
        );
      }
    },
  });

  if (!tools) return null;

  const withDraft = tools.map((t) => ({ ...t, on: v[`tool:${t.name}`] }));
  const groups = [];
  for (const t of withDraft) {
    let g = groups.find((x) => x.id === t.group);
    if (!g) {
      g = { id: t.group, label: t.groupLabel || t.group, tools: [] };
      groups.push(g);
    }
    g.tools.push(t);
  }
  const bots = botsApi();
  const toggleTool = (name, on) => draft.set(`tool:${name}`, on);

  return (
    <SettingsSection
      title="Tools"
      label="Tools"
      testId="mcp-tools-section"
      help="What MCP clients connected to Dash can do. A tool that's off isn't offered to them at all."
      action={
        <span className={`text-xs ${muted}`} data-testid="mcp-tools-count">
          {countText(withDraft)}
        </span>
      }
    >
      {groups.map((g) =>
        g.id === "bots" ? (
          <div
            key={g.id}
            className="flex flex-col gap-1"
            data-testid="mcp-tools-group-bots"
          >
            <GroupHeader
              label={g.label}
              list={g.tools}
              badge={<Tag text="New · off by default" />}
            />
            <span className={`text-xs ${muted}`}>
              Let an app outside Dash see your bots, and make or change them.
            </span>
            {g.tools.map((t) => (
              <ToolRow key={t.name} tool={t} on={t.on} onToggle={toggleTool} />
            ))}
            {botSettings && bots ? (
              <>
                <div
                  className={`flex flex-row items-center justify-between gap-3 py-2 border-t ${hairline}`}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="flex flex-row flex-wrap items-center gap-2">
                      <span className={`text-sm font-medium ${strong}`}>
                        Ask me before an app creates or changes a bot
                      </span>
                      <RiskTag level={v.asks ? "safe" : "risky"} />
                    </span>
                    <span className={`text-xs ${muted}`}>
                      It waits in Needs you until you confirm it there, or until
                      you say your task passphrase to the app. Off: it&apos;s
                      saved at once.
                    </span>
                    <RiskWhy
                      text={
                        v.asks
                          ? ""
                          : "An app can give a bot more access without you seeing it first."
                      }
                    />
                  </div>
                  <Switch
                    checked={!!v.asks}
                    onChange={(on) => draft.set("asks", on)}
                    ariaLabel="Ask me before an app creates or changes a bot"
                  />
                </div>
                <div
                  className={`flex flex-col gap-1 py-2 border-t ${hairline}`}
                  data-testid="mcp-bot-teams"
                >
                  <span className={`text-sm font-medium ${strong}`}>
                    Which teams
                  </span>
                  <span className={`text-xs ${muted}`}>
                    Only these teams&apos; bots can be listed, made or changed.
                    Dash team bots never can.
                  </span>
                  <div className="flex flex-row items-center justify-between gap-3 py-2">
                    <div className="flex flex-col min-w-0">
                      <span className="flex flex-row flex-wrap items-center gap-2">
                        <span className="text-sm">
                          All teams, including new ones
                        </span>
                        <RiskTag level="risky" />
                      </span>
                      <span className={`text-xs ${muted}`}>
                        Apps can reach every team, and give it tasks, as soon as
                        you add it. Off: you pick each team below, and turn on
                        tasks in each team&apos;s settings.
                      </span>
                      <RiskWhy text="If a connected app is tricked or misused, it can start work on every team you have." />
                    </div>
                    <Switch
                      checked={!!v.allTeams}
                      onChange={(on) => draft.set("allTeams", on)}
                      ariaLabel="All teams, including new ones"
                    />
                  </div>
                  {workspaces.length ? (
                    workspaces.map((w) => (
                      <Checkbox
                        key={w.id}
                        label={w.name || "Untitled"}
                        checked={!!v.allTeams || !!v[`team:${w.id}`]}
                        // Its own choice is kept for when it's off again.
                        disabled={!!v.allTeams}
                        onChange={(on) => draft.set(`team:${w.id}`, on)}
                      />
                    ))
                  ) : (
                    <span className={`text-xs ${muted}`}>
                      No dashboards yet.
                    </span>
                  )}
                </div>
              </>
            ) : botSettingsFailed ? (
              <span
                className={`text-xs py-2 ${muted}`}
                data-testid="mcp-bot-settings-failed"
              >
                Couldn&apos;t load the passphrase and team settings for bots.
                Close Settings and open it again to try again.
              </span>
            ) : null}
          </div>
        ) : (
          <div
            key={g.id}
            className={`flex flex-col gap-1 border-t pt-3 ${hairline}`}
            data-testid={`mcp-tools-group-${g.id}`}
          >
            <GroupHeader label={g.label} list={g.tools}>
              <Button3
                title={open[g.id] ? "Done" : "Choose"}
                size="sm"
                onClick={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))}
              />
            </GroupHeader>
            {open[g.id]
              ? g.tools.map((t) => (
                  <ToolRow
                    key={t.name}
                    tool={t}
                    on={t.on}
                    onToggle={toggleTool}
                  />
                ))
              : null}
          </div>
        ),
      )}
    </SettingsSection>
  );
};

export default McpToolsSection;
