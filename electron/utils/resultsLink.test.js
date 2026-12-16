/**
 * resultsLink.test.js — a Bot results widget's bot is its showResult
 * listener (DASH-332, call 3 A): every main-process writer and the
 * migration of the old userPrefs.botId.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  resultsBotOf,
  linkResultsWidget,
  migrateResultsLinks,
} = require("./resultsLink");

const MAIL = { id: "bot_mail", ref: "local/mail-summarizer", name: "Mail" };
const CODER = { id: "bot_coder", name: "Coder" };
const results = (extra = {}) => ({
  id: 4,
  component: "dash.bots.BotResults",
  userPrefs: { title: "Unread email summary" },
  ...extra,
});
const ws = (item) => ({
  id: 9,
  layout: [item],
  pages: [{ id: "p1", layout: [JSON.parse(JSON.stringify(item))] }],
});

describe("resultsBotOf", () => {
  it("reads the showResult listener's bot first", () => {
    const item = results({
      userPrefs: { botId: "bot_old" },
      listeners: {
        showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
      },
    });
    assert.equal(resultsBotOf(item), "bot_mail");
  });
  it("falls back to the old botId setting", () => {
    assert.equal(
      resultsBotOf(results({ userPrefs: { botId: "bot_old" } })),
      "bot_old",
    );
    assert.equal(resultsBotOf(results()), null);
    assert.equal(resultsBotOf(null), null);
  });
});

describe("linkResultsWidget (every main-process writer)", () => {
  it("writes the listener Wiring lists, in every layout, and drops botId", () => {
    const next = linkResultsWidget(
      ws(results({ userPrefs: { title: "T", botId: "bot_old" } })),
      4,
      MAIL,
    );
    for (const item of [next.layout[0], next.pages[0].layout[0]]) {
      assert.deepEqual(item.listeners, {
        showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
      });
      assert.deepEqual(item.userPrefs, { title: "T" });
    }
  });
  it("replaces the bot it showed; keeps a widget's own events", () => {
    const item = results({
      listeners: {
        showResult: [
          "bot:local/mail-summarizer[bot_mail].completed",
          "Other[3].picked",
        ],
      },
    });
    const next = linkResultsWidget(ws(item), 4, CODER);
    assert.deepEqual(next.layout[0].listeners.showResult, [
      "Other[3].picked",
      "bot:local/coder[bot_coder].completed",
    ]);
  });
  it("null links it to nothing", () => {
    const item = results({
      listeners: {
        showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
      },
    });
    const next = linkResultsWidget(ws(item), 4, null);
    assert.deepEqual(next.layout[0].listeners, {});
    assert.equal(resultsBotOf(next.layout[0]), null);
  });
  it("null when the widget isn't there (or isn't a results widget)", () => {
    assert.equal(linkResultsWidget(ws(results()), 5, MAIL), null);
    assert.equal(
      linkResultsWidget(ws({ id: 4, component: "acme.Other" }), 4, MAIL),
      null,
    );
  });
  it("bindBotWidget, addBotWidget and a team's results widgets use it", () => {
    const ctrl = fs.readFileSync(
      path.join(__dirname, "..", "controller", "botController.js"),
      "utf8",
    );
    assert.match(
      ctrl,
      /bindBotWidget\(workspaceId, widgetId, botId\) \{[\s\S]{0,600}linkResultsWidget\(workspace, widgetId, bot\)/,
    );
    assert.match(
      ctrl,
      /addBotWidget\(workspaceId[\s\S]{0,900}linkResultsWidget\(placed\.workspace, placed\.widgetId, bot\)/,
    );
    assert.match(ctrl, /linkResultsWidget\(ws, r\.widget, bot\)/);
    assert.doesNotMatch(
      ctrl,
      /\{ botId: bot\.id \}|userPrefs: kind === "results"/,
    );
  });
});

describe("migrateResultsLinks (once, on launch)", () => {
  const botOf = (id) => ({ bot_mail: MAIL })[id] || null;
  it("turns an old botId into the listener, once", () => {
    const r = migrateResultsLinks(
      ws(results({ userPrefs: { title: "T", botId: "bot_mail" } })),
      botOf,
    );
    assert.equal(r.changed, 2); // the page and its top-level mirror
    assert.deepEqual(r.workspace.layout[0].listeners, {
      showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
    });
    assert.deepEqual(r.workspace.layout[0].userPrefs, { title: "T" });
    const again = migrateResultsLinks(r.workspace, botOf);
    assert.equal(again.changed, 0);
  });
  it("a widget already wired keeps its listener; the old setting goes", () => {
    const item = results({
      userPrefs: { botId: "bot_mail" },
      listeners: { showResult: ["bot:local/coder[bot_coder].completed"] },
    });
    const r = migrateResultsLinks(ws(item), botOf);
    assert.equal(resultsBotOf(r.workspace.layout[0]), "bot_coder");
    assert.deepEqual(r.workspace.layout[0].userPrefs, {});
  });
  it("a bot that's gone is left as it was", () => {
    const item = results({ userPrefs: { botId: "bot_gone" } });
    const r = migrateResultsLinks(ws(item), botOf);
    assert.equal(r.changed, 0);
    assert.equal(r.workspace.layout[0].userPrefs.botId, "bot_gone");
  });
  it("on launch: each dashboard that changed is saved once", () => {
    const { migrateAllResultsLinks } = require("./resultsLink");
    const saved = [];
    const ctrl = {
      _workspaces: () => [
        ws(results({ userPrefs: { botId: "bot_mail" } })),
        { id: 10, layout: [] },
      ],
      _saveWorkspace: (w) => saved.push(w.id) && { ok: true },
    };
    const n = migrateAllResultsLinks(ctrl, botOf);
    assert.equal(n, 2);
    assert.deepEqual(saved, [9]);
  });
  it("runs on launch", () => {
    const ctrl = fs.readFileSync(
      path.join(__dirname, "..", "controller", "botController.js"),
      "utf8",
    );
    assert.match(
      ctrl,
      /this\._ready = true;\s*migrateAllResultsLinks\(this, \(id\) => this\._store\.get\(id\)\);/,
    );
  });
});
