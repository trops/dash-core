/**
 * How an app on this computer connects to Dash's MCP server (Settings ›
 * MCP Server): what any app needs, the settings most apps take
 * (`mcpServers`, as Claude Desktop's) and Claude Code's command. The server only speaks https, with a certificate Dash makes
 * itself, so a client both needs the https address and has to trust that
 * certificate (NODE_EXTRA_CA_CERTS). Both ways
 * go through mcp-remote, which carries the token and the certificate.
 *
 * @param {{ port: number, token: string, certPath?: string|null }} args
 * @returns {{ url: string, authorization: string, config: string, claudeCode: string }}
 */
export function mcpClientSetup({ port, token, certPath = null }) {
  const url = `https://127.0.0.1:${port}/mcp`;
  const authorization = `Bearer ${token}`;
  const header = `Authorization: ${authorization}`;
  const env = certPath ? { NODE_EXTRA_CA_CERTS: certPath } : null;
  const claudeCode = [
    "claude mcp add dash",
    env ? `--env NODE_EXTRA_CA_CERTS="${certPath}"` : null,
    `-- npx -y mcp-remote ${url} --header "${header}"`,
  ]
    .filter(Boolean)
    .join(" ");
  const config = JSON.stringify(
    {
      mcpServers: {
        dash: {
          command: "npx",
          args: ["-y", "mcp-remote", url, "--header", header],
          ...(env ? { env } : {}),
        },
      },
    },
    null,
    2,
  );
  return { url, authorization, config, claudeCode };
}
