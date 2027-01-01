import React, { useCallback, useEffect, useState } from "react";
import { Button3, Checkbox, HelpTip } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { RiskTag, RiskWhy } from "../risk";
import { SettingsSection, useDraft, useDraftPart } from "../AppSettingsPage";

/**
 * Settings › MCP Server › Tools (DASH-37): every tool Dash's MCP server
 * offers, as a grid of checkboxes in groups, all open (John, 2027-01-01,
 * DASH-373; like a connection's tools). The ⓘ says what a tool does. They
 * wait for the page's Save (DASH-305). A tool that's off isn't offered to
 * clients at all.
 */

function mcpApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.mcpDashServer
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

const ToolBox = ({ tool, onToggle }) => (
  <div
    className="flex flex-row items-center gap-2 min-w-0"
    data-testid={`mcp-tool-${tool.name}`}
  >
    <Checkbox
      label={tool.name}
      checked={tool.on}
      onChange={(on) => onToggle(tool.name, on)}
    />
    {/* Safe says nothing: only the ones to think about are marked. */}
    {tool.risk === "safe" ? null : <RiskTag level={tool.risk} />}
    <HelpTip title={tool.name}>
      <span className="flex flex-col gap-1">
        <span>{firstSentence(tool.description)}</span>
        <RiskWhy text={tool.riskWhy} />
      </span>
    </HelpTip>
  </div>
);

export const McpToolsSection = () => {
  const { muted, strong, hairline } = useConfigTokens();
  const [tools, setTools] = useState(null);

  const load = useCallback(() => {
    const api = mcpApi();
    if (!api || !api.listTools) return;
    Promise.resolve(api.listTools())
      .then((list) => setTools(Array.isArray(list) ? list : []))
      .catch(() => setTools([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const draft = useDraft(
    Object.fromEntries((tools || []).map((t) => [t.name, !!t.on])),
  );

  useDraftPart("mcp-tools", {
    dirty: draft.dirty,
    discard: draft.reset,
    save: async () => {
      for (const [name, on] of Object.entries(draft.changes)) {
        try {
          const list = await mcpApi().setToolOn(name, on);
          if (Array.isArray(list)) setTools(list);
        } catch (_e) {
          // What did save is shown as saved; the rest stays to try again.
          load();
          throw new Error(
            `Couldn't turn ${name} ${on ? "on" : "off"}. Try again.`,
          );
        }
      }
      draft.reset();
    },
  });

  if (!tools) return null;

  const shown = tools.map((t) => ({ ...t, on: draft.value[t.name] }));
  const groups = [];
  for (const t of shown) {
    let g = groups.find((x) => x.id === t.group);
    if (!g) {
      g = { id: t.group, label: t.groupLabel || t.group, tools: [] };
      groups.push(g);
    }
    g.tools.push(t);
  }
  const setAll = (isOn) => tools.forEach((t) => draft.set(t.name, isOn(t)));

  return (
    <SettingsSection
      title="Tools"
      label="Tools"
      testId="mcp-tools-section"
      help="What MCP clients connected to Dash can do. A tool that's off isn't offered to them at all."
      action={
        <span className="flex flex-row items-center gap-2">
          <Button3
            title="Safe only"
            size="sm"
            onClick={() => setAll((t) => t.risk === "safe")}
          />
          <Button3
            title="Select all"
            size="sm"
            onClick={() => setAll(() => true)}
          />
          <span className={`text-xs ${muted}`} data-testid="mcp-tools-count">
            {countText(shown)}
          </span>
        </span>
      }
    >
      {groups.map((g, i) => (
        <div
          key={g.id}
          role="group"
          aria-label={g.label}
          className={`flex flex-col gap-2 ${i ? `border-t pt-3 ${hairline}` : ""}`}
          data-testid={`mcp-tools-group-${g.id}`}
        >
          <div className="flex flex-row items-center justify-between gap-2">
            <span className={`text-sm font-semibold ${strong}`}>{g.label}</span>
            <span
              className={`text-xs ${muted}`}
              data-testid={`mcp-tools-count-${g.label}`}
            >
              {countText(g.tools)}
            </span>
          </div>
          {/* Three columns in the Settings window; fewer when it's narrow. */}
          <div
            className="grid gap-x-6 gap-y-2"
            style={{
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            }}
          >
            {g.tools.map((t) => (
              <ToolBox key={t.name} tool={t} onToggle={draft.set} />
            ))}
          </div>
        </div>
      ))}
    </SettingsSection>
  );
};

export default McpToolsSection;
