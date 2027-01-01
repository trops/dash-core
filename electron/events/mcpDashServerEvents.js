/**
 * Event Constants File - MCP Dash Server Events
 *
 * Events for the hosted MCP server that exposes Dash capabilities
 * to external LLM clients via Streamable HTTP transport.
 *
 * NOTE: These are distinct from mcpEvents.js which handles the MCP *client*
 * (spawning stdio servers for widgets). These events manage the MCP *server*
 * that external tools (Claude Desktop, etc.) connect to.
 */
const MCP_DASH_SERVER_START = "mcp-dash-server:start";
const MCP_DASH_SERVER_STOP = "mcp-dash-server:stop";
const MCP_DASH_SERVER_STATUS = "mcp-dash-server:status";
const MCP_DASH_SERVER_GET_TOKEN = "mcp-dash-server:get-token";
// Settings › MCP Server › Tools (DASH-37): each tool's on/off switch.
const MCP_DASH_SERVER_LIST_TOOLS = "mcp-dash-server:list-tools";
const MCP_DASH_SERVER_SET_TOOL_ON = "mcp-dash-server:set-tool-on";
// Settings › MCP Server › Other computers (DASH-371): the switch, the list
// and each computer's key.
const MCP_OTHER_COMPUTERS_GET = "mcp-other-computers:get";
const MCP_OTHER_COMPUTERS_SET_ON = "mcp-other-computers:set-on";
const MCP_OTHER_COMPUTERS_ADD = "mcp-other-computers:add";
const MCP_OTHER_COMPUTERS_REMOVE = "mcp-other-computers:remove";
const MCP_OTHER_COMPUTERS_NEW_KEY = "mcp-other-computers:new-key";
const MCP_OTHER_COMPUTERS_GET_KEY = "mcp-other-computers:get-key";

module.exports = {
  MCP_DASH_SERVER_START,
  MCP_DASH_SERVER_STOP,
  MCP_DASH_SERVER_STATUS,
  MCP_DASH_SERVER_GET_TOKEN,
  MCP_DASH_SERVER_LIST_TOOLS,
  MCP_DASH_SERVER_SET_TOOL_ON,
  MCP_OTHER_COMPUTERS_GET,
  MCP_OTHER_COMPUTERS_SET_ON,
  MCP_OTHER_COMPUTERS_ADD,
  MCP_OTHER_COMPUTERS_REMOVE,
  MCP_OTHER_COMPUTERS_NEW_KEY,
  MCP_OTHER_COMPUTERS_GET_KEY,
};
