/**
 * connectionProblems.test.js — a widget that uses a connection says which.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");
const { connectionProblems } = require("./connectionProblems");

const SLACK = "slack-mcp-server";

/** A package of one widget, Digest. */
function pkg({ config = "", code = "", json = {}, manifest } = {}) {
  const dir = tempDir("connection-problems-");
  fs.mkdirSync(path.join(dir, "widgets"));
  const write = (f, text) => fs.writeFileSync(path.join(dir, f), text);
  write("package.json", JSON.stringify({ name: "@me/digest", ...json }));
  if (config !== null) {
    write(
      "widgets/Digest.dash.js",
      `import { Digest } from "./Digest";
export default { component: Digest, name: "Digest", type: "widget", ${config} };`,
    );
  }
  write(
    "widgets/Digest.js",
    `export const Digest = () => { ${code} return null; };`,
  );
  if (manifest) write("dash.json", JSON.stringify(manifest));
  return dir;
}
const tools = (type) =>
  `providers: [{ type: "${type}", providerClass: "mcp", required: true }]`;

describe("connectionProblems", () => {
  it("refuses one that lists a service without the connection", () => {
    const [problem, more] = connectionProblems(pkg({ config: tools("slack") }));
    assert.match(problem, /^Digest uses slack but doesn't say which/);
    assert.match(problem, /connections: \[\{ id:/);
    assert.equal(more, undefined);
  });

  it("refuses one whose code calls tools its config doesn't list", () => {
    const code = `const { callTool } = useMcpProvider("notion"); callTool("search", {});`;
    assert.match(connectionProblems(pkg({ code }))[0], /uses notion/);
  });

  it("accepts one that names it, twice too", () => {
    const code = `const c = useConnection("${SLACK}"); c.callTool("channels_list", {});`;
    const config = `connections: [{ id: "${SLACK}", required: true }]`;
    assert.equal(connectionProblems(pkg({ config, code })), null);
    const twice = `connections: [{ id: "${SLACK}", name: "Work" }, { id: "${SLACK}", name: "Personal" }]`;
    const both = `useConnection("${SLACK}", "Work"); useConnection("${SLACK}", "Personal");`;
    assert.equal(connectionProblems(pkg({ config: twice, code: both })), null);
  });

  it("accepts one Dash recorded the connection for when it was built", () => {
    const json = { dash: { connectors: { Digest: { slack: SLACK } } } };
    assert.equal(
      connectionProblems(pkg({ config: tools("slack"), json })),
      null,
    );
  });

  it("asks nothing of an API key, live data, or no connection", () => {
    for (const providerClass of ["credential", "websocket"]) {
      const config = `providers: [{ type: "algolia", providerClass: "${providerClass}" }]`;
      assert.equal(connectionProblems(pkg({ config })), null);
    }
    assert.equal(connectionProblems(pkg()), null);
  });

  it("goes by the manifest of a package without its configs", () => {
    const manifest = (extra) => ({
      widgets: [
        {
          name: "Digest",
          providers: [{ type: "slack", providerClass: "mcp", ...extra }],
        },
      ],
    });
    const of = (extra) =>
      connectionProblems(pkg({ config: null, manifest: manifest(extra) }));
    assert.match(of({})[0], /uses slack/);
    assert.equal(of({ connection: SLACK }), null);
  });
});
