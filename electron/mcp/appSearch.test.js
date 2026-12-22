/** appSearch — registry servers become ones Dash can connect, safely. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { toApps } = require("./appSearch");

const apps = (servers, q = "notes") =>
  toApps({ servers: servers.map((server) => ({ server })) }, q);
const one = (server) => apps([{ name: "io.github.jo/notes", ...server }])[0];
const npm = (more) => ({
  packages: [{ registryType: "npm", identifier: "notes", ...more }],
});

describe("toApps", () => {
  it("names the maker, and puts the company's own server first", () => {
    const out = apps(
      [
        { name: "io.github.jo/figma", ...npm() },
        { name: "com.figma.mcp/mcp", ...npm() },
      ],
      "figma",
    );
    assert.deepEqual(
      out.map((a) => a.maker),
      ["mcp.figma.com", "jo"],
    );
  });

  it("links to its code, else its website, else its package", () => {
    const url = "https://github.com/jo/notes.git";
    const more = (s) => one({ ...npm(), ...s }).more;
    assert.equal(
      more({ repository: { url }, websiteUrl: "https://notes.dev" }),
      "https://github.com/jo/notes",
    );
    assert.equal(
      more({ websiteUrl: "https://notes.dev/" }),
      "https://notes.dev/",
    );
    assert.equal(
      more({ repository: { url: "file:///etc" }, websiteUrl: "javascript:1" }),
      "https://www.npmjs.com/package/notes",
    );
  });

  it("a program: its arguments, folder and keys", () => {
    const { mcpConfig, credentialSchema } = one(
      npm({
        version: "1.2.0",
        packageArguments: [
          { type: "positional", value: "serve" },
          { type: "named", name: "--vault", isRequired: true },
        ],
        environmentVariables: [{ name: "NOTES_API_KEY", isRequired: true }],
      }),
    );
    assert.deepEqual(mcpConfig.args, [
      "-y",
      "notes@1.2.0",
      "serve",
      "--vault",
      "{{vault}}",
    ]);
    assert.deepEqual(mcpConfig.argsMapping.vault, {
      type: "interpolate",
      placeholder: "{{vault}}",
    });
    assert.equal(credentialSchema.vault.type, "directory");
    assert.equal(credentialSchema.NOTES_API_KEY.secret, true);
  });

  it("an online server: the parts of its address and headers", () => {
    const { mcpConfig, credentialSchema } = one({
      remotes: [
        {
          type: "streamable-http",
          url: "https://{host}/mcp",
          headers: [{ name: "Authorization", value: "Bearer {api_key}" }],
        },
      ],
    });
    assert.equal(mcpConfig.url, "https://{{host}}/mcp");
    assert.equal(mcpConfig.headerTemplate.Authorization, "Bearer {{api_key}}");
    assert.deepEqual(Object.keys(credentialSchema), ["host", "api_key"]);
    assert.equal(mcpConfig.auth, undefined);
  });

  it("leaves out what Dash can't or shouldn't run", () => {
    assert.equal(one(npm({ identifier: "--eval" })), undefined);
    assert.equal(one(npm({ identifier: "https://x/y.tgz" })), undefined);
    assert.equal(one(npm({ version: "1 --x" })), undefined);
    assert.equal(
      one({ packages: [{ registryType: "oci", identifier: "x" }] }),
      undefined,
    );
    assert.equal(
      one({ remotes: [{ type: "streamable-http", url: "http://x" }] }),
      undefined,
    );
  });
});
