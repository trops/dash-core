const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { setupOf, changesNote } = require("./setupChanges");

const setup = ({ at = null, tools = ["read"], hash = "h1" } = {}) =>
  setupOf({
    tools: [...tools, "memory_read"].map((name) => ({ name })),
    resolveServer: (t) => (t === "memory_read" ? "memory" : "Slack"),
    names: ["Slack"],
    providers: [{ name: "Slack", setupChangedAt: at }],
    skills: [{ name: "digest", hash }],
  });

describe("changesNote", () => {
  it("nothing changed, or nothing known before: no note", () => {
    assert.equal(changesNote(setup(), setup()), null);
    assert.equal(changesNote(null, setup()), null);
    assert.equal(changesNote(setup(), null), null);
  });

  it("a new token: try again what failed", () => {
    const note = changesNote(setup(), setup({ at: "2026-12-24" }));
    assert.match(note, /"Slack" was updated .*try it again/);
    assert.match(note, /not the user/);
  });

  it("names the tools added and taken away", () => {
    const note = changesNote(
      setup({ tools: ["read", "post"] }),
      setup({ tools: ["read", "search"] }),
    );
    assert.match(note, /"Slack" now also has: search\./);
    assert.match(note, /"Slack" no longer has: post\./);
    assert.doesNotMatch(note, /memory_read/);
  });

  it("a changed skill: load it again, or read it in the instructions", () => {
    const now = setup({ hash: "h2" });
    assert.match(changesNote(setup(), now), /load it again with use_skill/);
    assert.match(
      changesNote(setup(), now, { preloaded: ["digest"] }),
      /in your instructions/,
    );
  });

  it("connections and skills given or taken away", () => {
    const none = { connections: {}, skills: {} };
    assert.match(changesNote(none, setup()), /now have the connection "Slack"/);
    assert.match(changesNote(none, setup()), /now have the skill "digest"/);
    assert.match(changesNote(setup(), none), /no longer have the connection/);
    assert.match(changesNote(setup(), none), /no longer have the skill/);
  });

  it("a Claude connector with no limit isn't compared", () => {
    const linked = (allowed) =>
      setupOf({
        names: ["Gmail"],
        connectors: [{ provider: "Gmail", allowed }],
      });
    assert.equal(changesNote(linked(null), linked(["a"])), null);
    assert.match(changesNote(linked(["a"]), linked(["a", "b"])), /has: b/);
  });
});
