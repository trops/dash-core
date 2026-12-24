/**
 * checkHelp.test.js — what a check's settings mean (CHK-007 AC15).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { listLibrary, cleanYourCheck } = require("./checkLibrary");
const { FACTORY_HELPERS } = require("./kinds/helper");
const { STARTERS } = require("./starterPackages");
const helpers = require("@trops/dash-check")
  .listHelpers()
  .filter((h) => FACTORY_HELPERS.includes(h.id));

describe("a check's settings say what they mean", () => {
  it("every setting of every dash-check check Dash lists has a note", () => {
    const without = listLibrary({ helpers })
      .flatMap((e) => e.inputs.map((i) => [e.id, i.key, i.help]))
      .filter(([, , help]) => !help);
    assert.deepEqual(without, []);
  });

  it("a copy made before the notes gets them, and the clearer name", () => {
    const { check } = cleanYourCheck({
      name: "Mine",
      kind: "helper",
      check: { kind: "helper", use: "git.validateLeavesTreeClean" },
      inputs: [
        {
          key: "allowDirtyBefore",
          label: "Allow changes before",
          default: false,
        },
        { key: "command", label: "My command", default: "npm test" },
      ],
    });
    const [e] = listLibrary({ yours: [{ ...check, id: "chk_a" }], helpers });
    assert.equal(e.inputs[0].label, "Allow uncommitted changes");
    assert.match(e.inputs[0].help, /^Off: the check fails if there are uncomm/);
    assert.equal(e.inputs[1].label, "My command");
  });

  it("a registry package's own description is its note; none, no note", () => {
    const e = listLibrary({
      packages: [
        {
          id: "@ann/checks",
          name: "changelog",
          inputs: [
            { name: "file", label: "File", description: "Which file" },
            { name: "base", label: "Base" },
          ],
        },
      ],
    }).find((x) => x.id === "pkg:@ann/checks");
    assert.equal(e.inputs[0].help, "Which file");
    assert.equal(e.inputs[1].help, undefined);
  });

  it("the starters are still found by id", () => {
    assert.ok(STARTERS.some((s) => s.manifest.name === "node-tests-pass"));
  });
});
