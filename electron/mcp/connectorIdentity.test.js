/** connectorIdentity — what a connection really is, whatever it's named. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { connectorOf, OWN } = require("./connectorIdentity");

const mcp = (mcpConfig, type = "x") =>
  connectorOf({ type, providerClass: "mcp", mcpConfig });
const npx = (...args) => mcp({ transport: "stdio", command: "npx", args });

describe("connectorOf", () => {
  it("a package: its name without a version, who makes it", () => {
    assert.deepEqual(npx("-y", "slack-mcp-server@latest", "--transport"), {
      id: "slack-mcp-server",
      label: "Community",
      maker: "korotovsky",
      notBy: "Slack",
      source: "https://github.com/korotovsky/slack-mcp-server",
    });
    assert.equal(
      npx("-y", "@dariuscodes/obsidian-cli-mcp@0.4.1").id,
      "@dariuscodes/obsidian-cli-mcp",
    );
    assert.equal(npx("-y", "@notionhq/notion-mcp-server").label, "Official");
  });

  it("a package Dash doesn't know is Community, whatever it's called", () => {
    assert.deepEqual(npx("official-slack-mcp"), {
      id: "official-slack-mcp",
      label: "Community",
      source: "https://www.npmjs.com/package/official-slack-mcp",
    });
    const py = mcp({ command: "/opt/bin/uvx", args: ["mcp-server-git==1.2"] });
    assert.equal(py.id, "mcp-server-git");
    assert.equal(py.source, "https://pypi.org/project/mcp-server-git/");
  });

  it("never takes a flag's value, path or git address for a package", () => {
    for (const args of [
      ["--api-key", "sk-secret", "thing"],
      ["-y", "./server.js"],
      ["-y", "git+https://me:key@host/x.git"],
      ["-y", "{{package}}"],
      [],
    ]) {
      assert.deepEqual(npx(...args), { id: OWN, label: "Custom" });
    }
  });

  it("the user's own: what it runs, and nothing that could be a key", () => {
    const run = (command, ...args) =>
      mcp({ transport: "stdio", command, args });
    const pkg =
      "/u/_npx/a1/node_modules/@modelcontextprotocol/server-filesystem";
    assert.deepEqual(run("node", `${pkg}/dist/index.js`, "/u/files"), {
      id: OWN,
      label: "Custom",
      runs: "@modelcontextprotocol/server-filesystem",
    });
    assert.equal(
      run("python3", "/u/code/notes/server.py").runs,
      "notes/server.py",
    );
    for (const c of [
      run("node", "--token", "sk-secret", "/u/x/server.js"),
      run("mytool", "sk-secret"),
      mcp({ transport: "streamable_http", url: "{{url}}" }),
    ]) {
      assert.deepEqual(c, { id: OWN, label: "Custom" });
    }
  });

  it("an address the company gave the user is its own, and only surely", () => {
    const algolia = (url, field = "{{url}}") =>
      connectorOf(
        {
          type: "algolia",
          providerClass: "mcp",
          mcpConfig: { transport: "streamable_http", url: field },
        },
        { url },
      );
    const theirs = { id: OWN, label: "Official", maker: "Algolia" };
    assert.deepEqual(algolia("https://mcp.eu.algolia.com/1/a/mcp"), theirs);
    assert.deepEqual(algolia("https://abc.algolia.net/mcp"), theirs);
    for (const url of [
      "http://mcp.eu.algolia.com/mcp",
      "https://algolia.com.evil.io/mcp",
      "https://notalgolia.com/mcp",
      "https://mcp.algolia.com@evil.io/mcp",
      "https://evil.io\\.algolia.com/mcp",
      "https://evil.io/?x=.algolia.com",
      "not an address",
      undefined,
    ]) {
      assert.deepEqual(algolia(url), { id: OWN, label: "Custom" });
    }
    assert.equal(
      algolia("https://mcp.eu.algolia.com", "https://{{url}}.io").label,
      "Custom",
    );
  });

  it("an app's API through OpenConnector", () => {
    const c = mcp({ transport: "openconnector", service: "algolia" });
    assert.equal(c.id, "@oomol-lab/open-connector/algolia");
    assert.equal(c.label, "Community");
  });

  it("a company's own hosted server is Official; any other address is own", () => {
    const at = (url, more) =>
      mcp({ transport: "streamable_http", url, ...more });
    assert.equal(
      at("https://mcp.atlassian.com/v1/mcp").id,
      "mcp.atlassian.com",
    );
    assert.equal(at("https://mcp.atlassian.com/v1/mcp").label, "Official");
    for (const url of [
      "{{url}}",
      "https://{{host}}/mcp",
      "https://mine.example.com/mcp?key=1",
      "https://mcp.atlassian.com@evil.example/mcp",
      "https://mcp.atlassian.com.evil.example/mcp",
      "http://localhost:3000",
    ]) {
      assert.equal(at(url).id, OWN, url);
    }
    assert.deepEqual(at("https://mcp.acme.dev/mcp", { publicId: "acme/x" }), {
      id: "mcp.acme.dev",
      label: "Community",
    });
  });

  it("built in, a script, and the user's Claude account", () => {
    assert.equal(
      mcp({ command: "node", args: ["{{MCP_DIR}}/drive.js"] }, "drive").id,
      "@trops/dash-core/drive",
    );
    assert.equal(mcp({ command: "node", args: ["/Users/me/s.js"] }).id, OWN);
    assert.deepEqual(
      connectorOf({
        type: "atlassian",
        providerClass: "connector",
        mcpConfig: { server: "claude.ai Atlassian MCP" },
      }),
      { id: "claude/atlassian-mcp", label: "Through Claude" },
    );
  });

  it("a key or a live data connection has none", () => {
    assert.equal(connectorOf({ type: "a", providerClass: "credential" }), null);
    assert.equal(connectorOf({ type: "a", providerClass: "websocket" }), null);
    assert.equal(connectorOf(null), null);
  });
});
