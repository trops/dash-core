/**
 * spilledResults.test.js — which files are a run's own saved tool results
 * (DASH-203).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { tempDir } = require("../../testUtils/tempDir");
const { claudeConfigDir, isSpilledResult } = require("./spilledResults");

const SESSION = "1b792395-914d-48b4-a6dd-448e2f6c2c95";
const OTHER = "85dcf7b6-ad21-4997-a75a-dfe60e1ba0d8";

function setup() {
  const configDir = tempDir("spilled-config-");
  const results = path.join(
    configDir,
    "projects",
    "-tmp-bot-1-files",
    SESSION,
    "tool-results",
  );
  fs.mkdirSync(results, { recursive: true });
  const file = path.join(results, "b8cbg6md2.txt");
  fs.writeFileSync(file, "big output");
  const otherResults = path.join(
    configDir,
    "projects",
    "-tmp-bot-1-files",
    OTHER,
    "tool-results",
  );
  fs.mkdirSync(otherResults, { recursive: true });
  const otherFile = path.join(otherResults, "x.txt");
  fs.writeFileSync(otherFile, "someone else's");
  return {
    configDir,
    results,
    file,
    otherFile,
    run: { sessionIds: new Set([SESSION]), configDir },
  };
}

describe("spilledResults (DASH-203)", () => {
  it("uses CLAUDE_CONFIG_DIR, else ~/.claude", () => {
    assert.equal(claudeConfigDir({ CLAUDE_CONFIG_DIR: "/x/cfg" }), "/x/cfg");
    assert.equal(claudeConfigDir({}), path.join(os.homedir(), ".claude"));
    assert.equal(
      claudeConfigDir({ CLAUDE_CONFIG_DIR: "relative" }),
      path.join(os.homedir(), ".claude"),
    );
  });

  it("a file in this run's session's tool-results folder is its own", () => {
    const { file, run } = setup();
    assert.equal(isSpilledResult(file, run), true);
  });

  it("another session's tool results are not", () => {
    const { otherFile, run } = setup();
    assert.equal(isSpilledResult(otherFile, run), false);
  });

  it("no session known yet: nothing is", () => {
    const { file, configDir } = setup();
    assert.equal(
      isSpilledResult(file, { sessionIds: new Set(), configDir }),
      false,
    );
  });

  it("a `..` escape out of the folder is refused", () => {
    const { results, otherFile, configDir, run } = setup();
    const sneaky = path.join(
      results,
      "..",
      "..",
      OTHER,
      "tool-results",
      "x.txt",
    );
    assert.equal(fs.existsSync(sneaky), true);
    assert.equal(isSpilledResult(sneaky, run), false);
    assert.equal(isSpilledResult(otherFile, run), false);
    // Out of the config folder altogether.
    assert.equal(
      isSpilledResult(path.join(results, "..", "..", "..", "..", "..", "etc"), {
        sessionIds: new Set([SESSION]),
        configDir,
      }),
      false,
    );
  });

  it("a symlink in the folder that points elsewhere is refused", () => {
    const { results, run } = setup();
    const secret = path.join(tempDir("spilled-secret-"), "id_rsa");
    fs.writeFileSync(secret, "secret");
    const link = path.join(results, "link.txt");
    fs.symlinkSync(secret, link);
    assert.equal(isSpilledResult(link, run), false);
  });

  it("the session folder itself, other files in it, or deeper ones are not", () => {
    const { configDir, results, run } = setup();
    const session = path.dirname(results);
    fs.writeFileSync(path.join(session, "notes.txt"), "x");
    assert.equal(isSpilledResult(results, run), false);
    assert.equal(isSpilledResult(path.join(session, "notes.txt"), run), false);
    fs.mkdirSync(path.join(results, "deeper"));
    assert.equal(
      isSpilledResult(path.join(results, "deeper", "a.txt"), run),
      false,
    );
    // The session's transcript beside its folder.
    assert.equal(
      isSpilledResult(
        path.join(
          configDir,
          "projects",
          "-tmp-bot-1-files",
          `${SESSION}.jsonl`,
        ),
        run,
      ),
      false,
    );
  });

  it("a relative path, a non-string, or a session id with path characters is refused", () => {
    const { file, configDir } = setup();
    assert.equal(
      isSpilledResult("tool-results/b8cbg6md2.txt", setup().run),
      false,
    );
    assert.equal(isSpilledResult(undefined, setup().run), false);
    assert.equal(
      isSpilledResult(file, { sessionIds: new Set([".."]), configDir }),
      false,
    );
  });
});
