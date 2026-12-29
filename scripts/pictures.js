#!/usr/bin/env node
/**
 * pictures.js — pictures of Dash's screens for a pull request or a Code
 * Factory job (docs/PICTURES.md; bot-checks PRD CHK-009).
 *
 *   npm run -s before-after
 *     The screen the job names, from the real app, taken on GitHub
 *     (trops/dash-electron's picture.yml). A branch with nothing new yet
 *     gets one picture, "Now"; one with a change gets "Before" and "After".
 *     The branch must be pushed. Needs GH_TOKEN, allowed to run Actions on
 *     trops/dash-electron. Its last line is what a Dash check keeps:
 *     { reason, pictures }.
 *   npm run picture -- pictures/drawing.html pictures/drawing.png
 *     A page you wrote, with the Chrome on this computer, unseen.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { screenNames, screenProblem, screenOf } = require("./lib/pictureAsk");
const { filesInZip } = require("./lib/unzip");

const ROOT = path.resolve(__dirname, "..");
const API = "https://api.github.com/repos/trops/dash-electron/actions";
const PAGE = "https://github.com/trops/dash-electron/actions/runs";
const OUT = "pictures";
const WAIT_MS = 18 * 60 * 1000;
const POLL_MS = 10 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const git = (...a) =>
  execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();

/** One GitHub call: its JSON, or the raw bytes. Says plainly what's wrong. */
async function github(url, { token, raw = false, ...init } = {}) {
  let res;
  for (let n = 1; ; n++) {
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
    } catch (e) {
      // Only asking is safe to repeat; a start may have gone through.
      if (init.method || n >= 4)
        throw new Error(`GitHub can't be reached: ${e.message}`);
      await sleep(n * 5000);
      continue;
    }
    if (!init.method && res.status >= 500 && n < 4) await sleep(n * 5000);
    else break;
  }
  if ([401, 403, 404].includes(res.status))
    throw new Error(
      `The GitHub key can't take pictures (${res.status}): it needs Actions, read and write, on trops/dash-electron.`,
    );
  if (!res.ok)
    throw new Error(
      `GitHub said ${res.status}: ${(await res.text()).slice(0, 300)}`,
    );
  if (raw) return Buffer.from(await res.arrayBuffer());
  return res.status === 204 ? {} : res.json();
}

/** Start picture.yml and wait for it: { sides: { before, after }, url }. */
async function fromGitHub({ screen, press, before, after, token }) {
  const run = await github(`${API}/workflows/picture.yml/dispatches`, {
    token,
    method: "POST",
    body: JSON.stringify({
      ref: "master",
      inputs: { screen, press, before, after },
      return_run_details: true,
    }),
  });
  const id = run.workflow_run_id;
  if (!id) throw new Error("GitHub didn't say which run takes the pictures.");
  const url = `${PAGE}/${id}`;
  console.error(`Taking the pictures: ${url}`);
  const until = Date.now() + WAIT_MS;
  let now = {};
  while (now.status !== "completed") {
    if (Date.now() > until)
      throw new Error(`The pictures took too long: ${url}`);
    await sleep(POLL_MS);
    now = await github(`${API}/runs/${id}`, { token });
  }
  if (now.conclusion !== "success")
    throw new Error(`GitHub couldn't take the pictures: ${url}`);
  const { artifacts = [] } = await github(`${API}/runs/${id}/artifacts`, {
    token,
  });
  const sides = {};
  for (const side of after ? ["before", "after"] : ["before"]) {
    const a = artifacts.find((x) => x.name === `picture-${side}`);
    if (!a) throw new Error(`There's no "${side}" picture: ${url}`);
    const files = filesInZip(
      await github(a.archive_download_url, { token, raw: true }),
    );
    if (!files["picture.png"])
      throw new Error(`There's no "${side}" picture: ${url}`);
    sides[side] = {
      png: files["picture.png"],
      note: JSON.parse(String(files["picture.json"] || "{}")).note || "",
    };
  }
  return { sides, url };
}

async function beforeAfter() {
  const input = process.env.DASH_INPUT
    ? JSON.parse(fs.readFileSync(process.env.DASH_INPUT, "utf8"))
    : {};
  const screen = screenOf(input);
  if (!screen) return { reason: "No pictures: this change isn't on a screen." };
  const names = screenNames(
    fs.readFileSync(path.join(ROOT, "docs/PICTURES.md"), "utf8"),
  );
  const problem = screenProblem(names, screen.name);
  if (problem) throw new Error(problem);
  const token = process.env.GH_TOKEN;
  if (!token)
    throw new Error("Taking pictures needs a GitHub connection (GH_TOKEN).");
  const isNew = git("rev-list", "--count", "origin/master..HEAD") !== "0";
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (isNew) {
    const there = git("ls-remote", "origin", `refs/heads/${branch}`);
    if (there.split(/\s/)[0] !== git("rev-parse", "HEAD"))
      throw new Error(`Push ${branch} first: GitHub doesn't have this change.`);
  }
  const { sides } = await fromGitHub({
    screen: screen.name,
    press: screen.press,
    before: "master",
    after: isNew ? branch : "",
    token,
  });
  fs.mkdirSync(path.join(ROOT, OUT), { recursive: true });
  const keep = (side, label, file) => {
    fs.writeFileSync(path.join(ROOT, OUT, file), sides[side].png);
    return { label, path: `${OUT}/${file}`, note: sides[side].note };
  };
  const what = `${screen.title}${screen.press ? ` and pressed ${screen.press}` : ""}`;
  return isNew
    ? {
        reason: `Opened ${what}, before the change and after it.`,
        pictures: [
          keep("before", "Before", "before.png"),
          keep("after", "After", "after.png"),
        ],
      }
    : {
        reason: `Opened ${what}, as it is now.`,
        pictures: [keep("before", "Now", "now.png")],
      };
}

const CHROMES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

/** The size of a PNG, so a drawing is as big as the app's own picture. */
function sizeOf(file) {
  try {
    const b = fs.readFileSync(file);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  } catch (_e) {
    return [1440, 900];
  }
}

function draw(from, to) {
  if (!from || !to || !from.endsWith(".html"))
    throw new Error(
      "Say which page and where: pictures/drawing.html pictures/drawing.png",
    );
  const page = path.resolve(from);
  if (!fs.existsSync(page)) throw new Error(`There's no page at ${from}`);
  const chrome = CHROMES.find((c) => c && fs.existsSync(c));
  if (!chrome)
    throw new Error("Drawing needs Google Chrome (or set CHROME_PATH).");
  const out = path.resolve(to);
  const [w, h] = sizeOf(path.join(ROOT, OUT, "now.png"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "picture-"));
  try {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.rmSync(out, { force: true });
    execFileSync(
      chrome,
      [
        "--headless=new",
        "--hide-scrollbars",
        "--no-first-run",
        `--window-size=${w},${h}`,
        `--user-data-dir=${profile}`,
        `--screenshot=${out}`,
        `file://${page}`,
      ],
      { stdio: "ignore", timeout: 30000 },
    );
  } finally {
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
  if (!fs.existsSync(out)) throw new Error(`No picture was made at ${to}`);
  return `Saved ${to} (${w} by ${h})`;
}

async function main([what, ...rest]) {
  if (what === "before-after") console.log(JSON.stringify(await beforeAfter()));
  else if (what === "draw") console.log(draw(...rest));
  else throw new Error("Say before-after or draw (docs/PICTURES.md).");
}

main(process.argv.slice(2)).catch((e) => {
  // A Dash check shows its reason.
  console.log(JSON.stringify({ reason: e.message }));
  process.exit(1);
});
