/**
 * runEnv.test.js — bots' commands get the user's PATH; a missing tool is
 * named plainly (DASH-53).
 */
"use strict";

const { describe, it, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  runPath,
  runEnv,
  cleanEnv,
  isDashInternal,
  mergePaths,
  missingTool,
  needsMessage,
  __setLoginLookupForTest,
} = require("./runEnv");

describe("runPath", () => {
  beforeEach(() => __setLoginLookupForTest(null));
  after(() => __setLoginLookupForTest(null));

  it("puts the login shell's PATH first, then the app's, then Homebrew's", () => {
    __setLoginLookupForTest(
      () => "/Users/me/.nvm/versions/node/v20/bin:/opt/homebrew/bin:/usr/bin",
    );
    const p = runPath({ env: { PATH: "/usr/bin:/bin" }, platform: "darwin" });
    assert.equal(
      p,
      "/Users/me/.nvm/versions/node/v20/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/local/bin",
    );
  });

  it("still finds Homebrew when the login shell can't be read", () => {
    __setLoginLookupForTest(() => "");
    const p = runPath({ env: { PATH: "/usr/bin:/bin" }, platform: "darwin" });
    assert.equal(p, "/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin");
  });

  it("is looked up once per app session", () => {
    let n = 0;
    __setLoginLookupForTest(() => {
      n++;
      return "/a";
    });
    runPath({ env: { PATH: "" }, platform: "darwin" });
    runPath({ env: { PATH: "" }, platform: "darwin" });
    assert.equal(n, 1);
  });

  it("runEnv keeps the rest of the environment", () => {
    __setLoginLookupForTest(() => "/x");
    const env = runEnv({ PATH: "/usr/bin", HOME: "/Users/me" });
    assert.equal(env.HOME, "/Users/me");
    assert.match(env.PATH, /^\/x:\/usr\/bin/);
  });
});

describe("Dash's own variables stay out (DASH-188)", () => {
  beforeEach(() => __setLoginLookupForTest(() => "/x"));
  after(() => __setLoginLookupForTest(null));

  const dash = {
    PATH: "/usr/bin",
    HOME: "/Users/me",
    GH_TOKEN: "ghp_x",
    DASH_GIT_TOKEN: "ghp_x",
    DASH_JOB_ID: "job_1",
    NODE_OPTIONS: "--max-old-space-size=4096",
    npm_config_registry: "https://registry.example.com/",
    ESBUILD_BINARY_PATH: "/Applications/Dash.app/esbuild",
    ELECTRON_RUN_AS_NODE: "1",
    ELECTRON_NO_ATTACH_CONSOLE: "1",
    INIT_CWD: "/src/dash-electron",
    npm_lifecycle_event: "start",
    npm_package_name: "dash-electron",
    npm_execpath: "/npm-cli.js",
  };

  it("a bot's env has no ESBUILD_BINARY_PATH or ELECTRON_*, even when Dash's has them", () => {
    const env = runEnv(dash);
    for (const k of [
      "ESBUILD_BINARY_PATH",
      "ELECTRON_RUN_AS_NODE",
      "ELECTRON_NO_ATTACH_CONSOLE",
      "INIT_CWD",
      "npm_lifecycle_event",
      "npm_package_name",
      "npm_execpath",
    ]) {
      assert.equal(k in env, false, k);
    }
  });

  it("keeps PATH, HOME, GH_TOKEN, DASH_* and the user's own settings", () => {
    const env = runEnv(dash);
    assert.match(env.PATH, /^\/x:\/usr\/bin/);
    assert.equal(env.HOME, "/Users/me");
    assert.equal(env.GH_TOKEN, "ghp_x");
    assert.equal(env.DASH_GIT_TOKEN, "ghp_x");
    assert.equal(env.DASH_JOB_ID, "job_1");
    assert.equal(env.NODE_OPTIONS, "--max-old-space-size=4096");
    assert.equal(env.npm_config_registry, "https://registry.example.com/");
  });

  it("never changes the environment it's given", () => {
    const base = { ...dash };
    cleanEnv(base);
    assert.deepEqual(base, dash);
  });

  it("names Dash's own variables", () => {
    assert.equal(isDashInternal("ESBUILD_BINARY_PATH"), true);
    assert.equal(isDashInternal("ELECTRON_ENABLE_LOGGING"), true);
    assert.equal(isDashInternal("DASH_STEP"), false);
    assert.equal(isDashInternal("ESBUILD"), false);
  });
});

describe("mergePaths", () => {
  it("keeps each folder once, in order, and skips blanks", () => {
    assert.equal(mergePaths(["/a::/b", "/b:/c", ""]), "/a:/b:/c");
  });
});

describe("missingTool", () => {
  it("reads every shell's 'not found'", () => {
    assert.equal(missingTool("zsh: command not found: gh"), "gh");
    assert.equal(missingTool("bash: node: command not found"), "node");
    assert.equal(missingTool("/bin/sh: git: not found"), "git");
    assert.equal(missingTool("sh: 1: npm: not found"), "npm");
    assert.equal(missingTool("env: node: No such file or directory"), "node");
    assert.equal(
      missingTool("Exit code 127\n/bin/bash: line 1: pnpm: command not found"),
      "pnpm",
    );
  });

  it("leaves other failures alone", () => {
    assert.equal(missingTool("fatal: not a git repository"), null);
    assert.equal(missingTool("Error: file not found"), null);
    assert.equal(missingTool(""), null);
  });

  it("says what to do", () => {
    assert.match(
      needsMessage("git"),
      /^Needs `git`: .*Install it and run again\.$/,
    );
  });
});
