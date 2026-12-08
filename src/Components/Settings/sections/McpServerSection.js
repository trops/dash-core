import React, { useState, useCallback } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  DataList,
  InputText,
  StatusBadge,
} from "@trops/dash-react";
import { useMcpDashServer } from "../../../hooks/useMcpDashServer";
import { TaskPassphraseSection } from "./TaskPassphraseSection";
import { McpToolsSection } from "./McpToolsSection";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { mcpClientSetup } from "./mcpClientSetup";
import {
  AppSettingsPage,
  SettingRow,
  SettingsSection,
} from "../AppSettingsPage";

/** Copies `text`; says "Copied!" for 2 seconds. */
function useCopy(text) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API not available
    }
  };
  return [copied, copy];
}

// One way to connect: a row with Copy, its ready-to-paste text under it.
const SetupSnippet = ({ title, note, text, testId }) => {
  const { strong, hairline, fieldBg } = useConfigTokens();
  const [copied, copy] = useCopy(text);
  return (
    <div className="flex flex-col gap-2 pb-2" data-testid={testId}>
      <SettingRow label={title} description={note}>
        <Button2 title={copied ? "Copied!" : "Copy"} onClick={copy} />
      </SettingRow>
      <pre
        className={`text-xs rounded border p-3 overflow-auto max-h-48 select-all whitespace-pre-wrap break-all ${fieldBg} ${hairline} ${strong}`}
      >
        {text}
      </pre>
    </div>
  );
};

// Connect Claude on this computer: the https address, with Dash's own
// certificate trusted (it only speaks https).
const ConnectClaude = ({ port, token, certPath }) => {
  const { muted } = useConfigTokens();
  const setup = mcpClientSetup({ port, token, certPath });
  return (
    <SettingsSection
      title="Connect Claude"
      help={`Dash's server is at ${setup.url}, over https with a certificate Dash makes itself — these trust it for you.`}
      testId="mcp-connect-claude"
    >
      <SetupSnippet
        testId="mcp-setup-claude-code"
        title="Claude Code"
        note="Run this once in Terminal. It holds your token — don't share it."
        text={setup.claudeCode}
      />
      <SetupSnippet
        testId="mcp-setup-claude-desktop"
        title="Claude Desktop"
        note="Add to claude_desktop_config.json (Settings › Developer › Edit Config), then restart Claude."
        text={setup.claudeDesktop}
      />
      <span className={`text-sm ${muted}`}>
        Claude on the web (claude.ai connectors) can't reach Dash — it connects
        from the internet, and Dash's server is only open to this computer.
      </span>
    </SettingsSection>
  );
};

const formatUptime = (seconds) => {
  if (!seconds || seconds < 1) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
};

/**
 * Settings › MCP Server (DASH-305): the hosted MCP Dash server as flat
 * sections — Server (start / stop, its port, its status), Authentication,
 * the task passphrase (bot-teams TEAM-016), the tools clients are offered
 * (DASH-37, saved with the page's Save) and how to connect Claude.
 *
 * @param {object[]} [workspaces]  dashboards (which teams take tasks)
 */
export const McpServerSection = ({ workspaces = [] }) => (
  <AppSettingsPage title="MCP Server" testId="mcp-server-page" drafts>
    <McpServerBody workspaces={workspaces} />
  </AppSettingsPage>
);

const McpServerBody = ({ workspaces }) => {
  const { muted, strong, hairline, fieldBg } = useConfigTokens();
  const {
    running,
    port,
    connectionCount,
    uptime,
    toolCount,
    resourceCount,
    token,
    certPath,
    loading,
    error,
    startServer,
    stopServer,
    restartServer,
  } = useMcpDashServer();

  const [portInput, setPortInput] = useState(null);
  const [tokenCopied, copyToken] = useCopy(token);

  // The live port, or the one being typed.
  const displayPort = portInput !== null ? portInput : port || 3141;

  const start = useCallback(async () => {
    const result = await startServer(displayPort);
    if (result?.success) setPortInput(null);
  }, [startServer, displayPort]);

  // Running: a new port restarts the server on it. Stopped: the port is
  // kept for the next start. Either way a port that fails stays in the
  // field, next to its error, to change.
  const handlePortBlur = useCallback(async () => {
    if (portInput === "" || portInput === port) {
      setPortInput(null);
      return;
    }
    if (!running || portInput === null) return;
    const result = await restartServer(portInput);
    if (result?.success) setPortInput(null);
  }, [portInput, port, running, restartServer]);

  if (loading) {
    return (
      <span className={`text-sm ${muted}`}>Loading MCP Server settings…</span>
    );
  }

  return (
    <>
      <SettingsSection title="Server" testId="mcp-server">
        <div className="flex flex-col">
          <SettingRow
            label="MCP server"
            description="Gives MCP clients (Claude, other LLM apps) your dashboards, widgets and themes."
            extra={
              <span className="flex flex-row items-center gap-2 pt-1">
                <StatusBadge
                  state={running ? "success" : error ? "error" : "neutral"}
                  label={running ? "Running" : error ? "Error" : "Stopped"}
                />
                {running ? (
                  <span className={`text-sm ${muted}`}>on port {port}</span>
                ) : null}
              </span>
            }
            testId="mcp-server-status"
          >
            {running ? (
              <Button2 title="Stop server" onClick={() => stopServer()} />
            ) : (
              <Button title="Start server" onClick={start} />
            )}
          </SettingRow>
          <SettingRow
            label="Port"
            description={
              running
                ? "Changing it restarts the server on the new port."
                : "The port the server listens on when it starts."
            }
          >
            <div className="w-28">
              <InputText
                ariaLabel="Port"
                inputMode="numeric"
                value={String(displayPort)}
                onChange={(val) => {
                  const digits = String(val).replace(/\D/g, "");
                  setPortInput(digits ? parseInt(digits, 10) : "");
                }}
                onBlur={handlePortBlur}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.target.blur();
                }}
              />
            </div>
          </SettingRow>
        </div>
        {error ? (
          <AlertBanner variant="error" size="compact" message={error} />
        ) : null}
        {running ? (
          <DataList>
            <DataList.Item
              label="Connections"
              value={String(connectionCount)}
            />
            <DataList.Item label="Tools" value={String(toolCount)} />
            <DataList.Item label="Resources" value={String(resourceCount)} />
            <DataList.Item
              label="Uptime"
              value={formatUptime(uptime)}
              divider={false}
            />
          </DataList>
        ) : null}
      </SettingsSection>

      <SettingsSection title="Authentication" testId="mcp-auth">
        <SettingRow
          label="Bearer token"
          description="Clients give it to connect."
        >
          <Button2
            title={tokenCopied ? "Copied!" : "Copy"}
            onClick={copyToken}
            disabled={!token}
          />
        </SettingRow>
        {token ? (
          <div
            className={`font-mono text-xs rounded border px-3 py-2 break-all select-all ${fieldBg} ${hairline} ${strong}`}
            data-testid="mcp-token"
          >
            {token}
          </div>
        ) : null}
      </SettingsSection>

      {/* Tasks via MCP: the phrase an agent gives before a team starts. */}
      <TaskPassphraseSection workspaces={workspaces} />

      {/* Which tools clients are offered, the bot tools first (DASH-37). */}
      <McpToolsSection workspaces={workspaces} />

      {running && token ? (
        <ConnectClaude port={port} token={token} certPath={certPath} />
      ) : null}
    </>
  );
};

export default McpServerSection;
