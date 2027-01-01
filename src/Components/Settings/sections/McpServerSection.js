import React, { useState, useCallback } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  DataList,
  InputText,
  StatusBadge,
} from "@trops/dash-react";
import { useCopy } from "../../../hooks/useCopy";
import { useMcpDashServer } from "../../../hooks/useMcpDashServer";
import { TaskPassphraseSection } from "./TaskPassphraseSection";
import { McpTeamsSection } from "./McpTeamsSection";
import { McpToolsSection } from "./McpToolsSection";
import {
  OtherComputersSection,
  useOtherComputers,
} from "./OtherComputersSection";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { mcpClientSetup } from "./mcpClientSetup";
import {
  AppSettingsPage,
  SettingRow,
  SettingsSection,
} from "../AppSettingsPage";

// One way to connect: a row with Copy, its ready-to-paste text under it.
const SetupSnippet = ({ title, note, text, testId }) => {
  const { strong, hairline, fieldBg } = useConfigTokens();
  const [copyTitle, copy] = useCopy();
  return (
    <div className="flex flex-col gap-2 pb-2" data-testid={testId}>
      <SettingRow label={title} description={note}>
        <Button2 title={copyTitle} onClick={() => copy(text)} />
      </SettingRow>
      <pre
        className={`text-xs rounded border p-3 overflow-auto max-h-48 select-all whitespace-pre-wrap break-all ${fieldBg} ${hairline} ${strong}`}
      >
        {text}
      </pre>
    </div>
  );
};

// One thing an app needs to connect: its name, its value and Copy. `shown`
// stands in for a value that isn't put on screen (the token), `note` is a line
// under it and `action` a button before Copy.
const ConnectValue = ({
  label,
  value,
  shown = null,
  note = null,
  action = null,
  testId,
}) => {
  const { muted, hairline } = useConfigTokens();
  const [copyTitle, copy] = useCopy();
  return (
    <div
      className={`flex flex-row items-center gap-3 py-2 border-t first:border-t-0 ${hairline}`}
      data-testid={testId}
    >
      <span className="text-sm w-40 flex-shrink-0">{label}</span>
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className={`text-xs font-mono break-all ${muted}`}>
          {shown || value}
        </span>
        {note ? <span className={`text-sm ${muted}`}>{note}</span> : null}
      </div>
      {action}
      <Button2
        title={copyTitle}
        ariaLabel={
          copyTitle === "Copy" ? `Copy ${label.toLowerCase()}` : copyTitle
        }
        onClick={() => copy(value)}
      />
    </div>
  );
};

// Connect any app on this computer that speaks MCP, whichever AI it runs on
// (John, 2026-12-24): what it needs, a setup most apps take, and Claude
// Code's command. Dash only speaks https, with its own certificate.
const ConnectApp = ({ port, token, certPath, othersOn }) => {
  const { muted } = useConfigTokens();
  const setup = mcpClientSetup({ port, token, certPath });
  return (
    <SettingsSection
      title="Connect an app"
      help="Any app on this computer that speaks MCP can use Dash, whichever AI it runs on."
      testId="mcp-connect-app"
    >
      <div className="flex flex-col">
        <ConnectValue
          label="Address"
          value={setup.url}
          testId="mcp-connect-address"
        />
        <ConnectValue
          label="Token"
          value={setup.authorization}
          shown={`Bearer ••••••••${String(token).slice(-4)}`}
          testId="mcp-connect-token"
        />
        {certPath ? (
          <ConnectValue
            label="Certificate to trust"
            value={certPath}
            note="Dash made this for you, and the setups below already include it. You only need the file for an app you set up by hand."
            action={
              <Button2
                title="Show in Finder"
                onClick={() =>
                  window.mainApi?.shell?.showItemInFolder?.(certPath)
                }
              />
            }
            testId="mcp-connect-certificate"
          />
        ) : null}
      </div>
      <SetupSnippet
        testId="mcp-setup-most-apps"
        title="Most apps"
        note="Paste this into the app's MCP settings file, then restart the app. In Claude Desktop that's Settings › Developer › Edit Config."
        text={setup.config}
      />
      <SetupSnippet
        testId="mcp-setup-claude-code"
        title="Claude Code"
        note="Or run this once in Terminal. It holds your token — don't share it."
        text={setup.claudeCode}
      />
      <span className={`text-sm ${muted}`}>
        {othersOn
          ? "Apps on the web can't reach Dash: its server is only open to this computer and the ones you allow under Other computers."
          : "Apps on the web can't reach Dash: its server is only open to this computer."}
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
 * the task passphrase (bot-teams TEAM-016), what holds for every team
 * (DASH-373), the tools clients are offered (DASH-37), the other computers
 * that may connect (DASH-371) and how to connect an app, each in its own box
 * (DASH-372). One Save for the page.
 */
export const McpServerSection = () => (
  <AppSettingsPage title="MCP Server" testId="mcp-server-page" drafts boxed>
    <McpServerBody />
  </AppSettingsPage>
);

const McpServerBody = () => {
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
  const others = useOtherComputers();

  const [portInput, setPortInput] = useState(null);
  const [tokenTitle, copyToken] = useCopy();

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
            risk={running ? "careful" : null}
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
            title={tokenTitle}
            onClick={() => copyToken(token)}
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
      <TaskPassphraseSection />

      {/* What holds for every team (DASH-373). */}
      <McpTeamsSection />

      {/* Which tools clients are offered, the bot tools first (DASH-37). */}
      <McpToolsSection />

      {/* Who else on the home network may ask a team lead (DASH-371). */}
      <OtherComputersSection {...others} />

      {running && token ? (
        <ConnectApp
          port={port}
          token={token}
          certPath={certPath}
          othersOn={!!(others.state && others.state.on)}
        />
      ) : null}
    </>
  );
};

export default McpServerSection;
