/**
 * actionToolsServer.js — a connected account as an in-memory MCP server
 * (DASH-351 spike, E2, "wiring B"): one tool per allowed action, so Dash's
 * per-tool limits, approvals, labels and widget grants apply unchanged.
 *
 * OpenConnector's own /mcp has five general tools (execute_action runs
 * anything), which Dash could only allow or refuse as a whole.
 *
 * A tool is named as the action, then its service ("get_current_user_github"):
 * AI tool names can't hold a dot, and Dash's name rules (reads, sends) read
 * the first word.
 */
"use strict";

const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} = require("@modelcontextprotocol/sdk/types.js");

/** OpenConnector's read / write / destructive → MCP annotations. */
function annotationsFor(operationType) {
  if (operationType === "read") {
    return { readOnlyHint: true, destructiveHint: false };
  }
  // Anything but a plain write (a new kind too) counts as destructive.
  return { readOnlyHint: false, destructiveHint: operationType !== "write" };
}

function toolFor(action) {
  return {
    name: action.name,
    description: action.description || action.name,
    inputSchema: action.inputSchema || { type: "object", properties: {} },
    annotations: annotationsFor(action.operationType),
  };
}

const textResult = (value, isError = false) => ({
  content: [
    {
      type: "text",
      text: typeof value === "string" ? value : JSON.stringify(value),
    },
  ],
  ...(isError ? { isError: true } : {}),
});

/**
 * @param {{ serverName: string,
 *   listAllowed: () => Promise<object[]>  allowed actions, read each time,
 *   run: (action: object, input: object) => Promise<object> }} deps
 *   run → OpenConnector's { ok, status, body }
 */
function createActionToolsServer({ serverName, listAllowed, run }) {
  const server = new Server(
    { name: serverName, version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: (await listAllowed()).map(toolFor),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: input } = req.params;
    try {
      const action = (await listAllowed()).find((a) => a.name === name);
      if (!action) {
        return textResult(`${serverName} doesn't allow "${name}".`, true);
      }
      const { ok, status, body } = await run(action, input || {});
      if (ok && body && body.success !== false) {
        return textResult(body.data === undefined ? body : body.data);
      }
      const message = (body && body.message) || `HTTP ${status}`;
      return textResult(`${name} failed: ${message}`, true);
    } catch (err) {
      return textResult(`${name} failed: ${err.message}`, true);
    }
  });

  return server;
}

module.exports = { createActionToolsServer, annotationsFor, toolFor };
