/**
 * manifestChecks.test.js — a workflow's checks travel with it (DASH-350).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  exportLibraryChecks,
  withoutSecrets,
  readManifestChecks,
  installManifestChecks,
  relinkSteps,
} = require("./manifestChecks");
const {
  buildTeamManifest,
  validateTeamManifest,
  planTeamInstall,
} = require("../bots/teamManifest");

const library = [
  {
    id: "chk_mine1",
    name: "Ticket has a size",
    what: "It has a size",
    kind: "rules",
    check: {
      kind: "rules",
      rules: [{ type: "required", field: "x", on: true }],
    },
    inputs: [
      { key: "token", label: "Token", default: "s3cret", secret: true },
      { key: "size", label: "Size", default: "S" },
    ],
    source: "yours",
  },
  {
    id: "pkg:@registry/release-checks",
    name: "Changelog has an entry",
    kind: "package",
    source: "package",
    pkg: { id: "@registry/release-checks", version: "1.2.0" },
  },
  {
    id: "builtin:pr-ci",
    name: "The PR's CI passed",
    kind: "builtin",
    source: "builtin",
  },
];
const bot = {
  id: "b1",
  name: "Writer",
  instructions: "Write the release notes.",
  checks: {
    steps: [
      {
        id: "step_c1",
        kind: "check",
        name: "Ticket has a size",
        libraryId: "chk_mine1",
        values: { token: "abc", size: "M" },
        check: {
          kind: "rules",
          rules: [{ type: "required", field: "x", on: true }],
        },
      },
      {
        id: "step_c2",
        kind: "check",
        name: "Changelog",
        libraryId: "pkg:@registry/release-checks",
        check: {
          kind: "package",
          package: "@registry/release-checks",
          inputs: {},
        },
      },
      {
        id: "step_c3",
        kind: "check",
        name: "CI",
        libraryId: "builtin:pr-ci",
        check: { kind: "pr-ci" },
      },
    ],
  },
};

describe("exportLibraryChecks", () => {
  it("a check of yours goes whole, a package as a dependency, a built-in by name", () => {
    const r = exportLibraryChecks([bot], library);
    assert.equal(r.checks.length, 1);
    assert.equal(r.checks[0].ref, "chk_mine1");
    assert.deepEqual(r.checks[0].inputs[0], {
      key: "token",
      label: "Token",
      default: "",
      secret: true,
    });
    assert.deepEqual(r.checkPackages, [
      { package: "@registry/release-checks", version: "1.2.0" },
    ]);
  });
  it("a step's secret values never travel", () => {
    const [s] = withoutSecrets(bot.checks.steps, library);
    assert.deepEqual(s.values, { size: "M" });
  });
});

describe("the team manifest carries them", () => {
  it("publish, check, plan", () => {
    const { manifest } = buildTeamManifest({
      name: "Release notes",
      bots: [bot],
      providers: [],
      library,
    });
    assert.equal(manifest.checks.length, 1);
    assert.equal(manifest.checkPackages.length, 1);
    assert.deepEqual(manifest.members[0].embedded.checks.steps[0].values, {
      size: "M",
    });
    const v = validateTeamManifest(manifest);
    assert.equal(v.valid, true, v.errors.join("; "));
    assert.equal(v.manifest.checks[0].ref, "chk_mine1");
    const plan = planTeamInstall(v.manifest, { workspaceId: 1, providers: [] });
    assert.equal(plan.checks.length, 1);
    assert.equal(plan.checkPackages[0].package, "@registry/release-checks");
  });
  it("refuses a check of a kind Dash doesn't run", () => {
    const r = readManifestChecks({
      checks: [{ ref: "chk_x", name: "x", kind: "magic", check: {} }],
    });
    assert.equal(r.errors.length, 1);
  });
});

describe("installManifestChecks", () => {
  it("puts them in the library marked came with, beside a same-named one", () => {
    const saved = [];
    const came = {};
    const store = {
      save: (c) => {
        saved.push(c);
        return { check: { ...c, id: `chk_new${saved.length}` } };
      },
      markPackageCame: (id, c) => {
        came[id] = c;
      },
    };
    const r = installManifestChecks({
      checks: readManifestChecks({
        checks: exportLibraryChecks([bot], library).checks,
      }).checks,
      checkPackages: [
        { package: "@registry/release-checks", version: "1.2.0" },
      ],
      workflow: "Release notes",
      store,
      hasPackage: () => false,
      now: "2026-12-16T00:00:00.000Z",
    });
    assert.deepEqual(r.ids, { chk_mine1: "chk_new1" });
    assert.equal(saved[0].came.workflow, "Release notes");
    assert.equal(saved[0].id, undefined, "never over one of yours");
    assert.equal(came["@registry/release-checks"].workflow, "Release notes");
    assert.equal(r.missing.length, 1);
  });
  it("relinks the installed steps", () => {
    const c = relinkSteps(bot.checks, { chk_mine1: "chk_new1" });
    assert.equal(c.steps[0].libraryId, "chk_new1");
    assert.equal(c.steps[1].libraryId, "pkg:@registry/release-checks");
    assert.equal(relinkSteps(bot.checks, {}), bot.checks);
  });
});

describe("a copied check's credit", () => {
  it("travels with the workflow, to whoever installs it (CHK-007 AC13)", () => {
    const remixedFrom = {
      kind: "check",
      name: "Changelog has an entry",
      package: "@ann/checks",
      version: "1.2.0",
      by: "Ann",
    };
    const { checks } = exportLibraryChecks(
      [bot],
      [{ ...library[0], remixedFrom }],
    );
    assert.deepEqual(checks[0].remixedFrom, remixedFrom);
    const read = readManifestChecks({ checks });
    assert.deepEqual(read.errors, []);
    const saved = [];
    installManifestChecks({
      checks: read.checks,
      workflow: "Release notes",
      store: {
        save: (c) => (saved.push(c), { check: { id: "chk_new" } }),
        markPackageCame: () => {},
      },
    });
    assert.deepEqual(saved[0].remixedFrom, remixedFrom);
  });
});
