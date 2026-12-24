import React from "react";
import { FontAwesomeIcon, ListRow, SectionLabel } from "@trops/dash-react";

// Today's kinds, in their order and words; only the fourth is renamed
// (screen map 38, was "Claude connector").
const KINDS = [
  {
    cls: "credential",
    icon: "key",
    title: "Credential",
    about:
      "API key or token credentials for services like Algolia, Anthropic, or any HTTP API",
  },
  {
    cls: "mcp",
    icon: "plug",
    title: "MCP",
    about:
      "Model Context Protocol server — pick from a curated catalog (Slack, Filesystem, Notion, etc.)",
  },
  {
    cls: "websocket",
    icon: "diagram-project",
    title: "WebSocket",
    about: "Real-time WebSocket connection to a streaming endpoint",
  },
  {
    cls: "connector",
    icon: "link",
    title: "LLM connector",
    about:
      "Gmail, Calendar, Drive, Slack… from your main LLM's account (Claude today), through its subscription. No setup in Dash. Bots only.",
  },
];

/**
 * NewProviderPicker — the chooser shown when the user clicks "+ New
 * provider" without a class picked: "Add a new provider", then one large
 * list row per kind with its icon, what it is and a chevron (the
 * Settings New Provider board, DASH-342).
 *
 * Calls `onSelect(class)` with the literal class string ("credential",
 * "mcp", or "websocket"). The parent (ProvidersSection) then routes
 * to the appropriate create flow:
 *
 *   credential → ProviderDetail (credential create form)
 *   mcp        → McpCatalogDetail (catalog browser)
 *   websocket  → WsProviderDetail (WebSocket add form)
 *   connector  → ClaudeConnectorPicker (the Claude account's connectors)
 *
 * The Widget Builder's existing deep-link path (which always passes
 * an explicit class) bypasses this chooser and goes straight to the
 * matching form.
 */
export const NewProviderPicker = ({ onSelect }) => (
  <div className="flex flex-col flex-1 min-h-0">
    <div className="flex-1 overflow-y-auto px-7 pt-3 pb-6 flex flex-col gap-4">
      <SectionLabel text="Add a new connection" />
      <div className="flex flex-col gap-2" role="list">
        {KINDS.map((k) => (
          <ListRow
            key={k.cls}
            size="lg"
            icon={k.icon}
            title={k.title}
            meta={k.about}
            testId={`new-provider-${k.cls}`}
            onClick={() => onSelect(k.cls)}
            control={
              <FontAwesomeIcon icon="chevron-right" className="h-3 w-3" />
            }
          />
        ))}
      </div>
    </div>
  </div>
);
