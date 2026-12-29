import { asksOf, foundRows, say, sendRows, teamSettings } from "./testModel";

const settings = teamSettings({
  declared: [
    {
      name: "repo",
      type: "table",
      columns: [{ name: "url", label: "Address" }],
    },
    { name: "tone", label: "Tone", default: "calm" },
  ],
  values: { repo: [{ url: "https://x" }] },
});

it("a team's settings, a table by its first row", () => {
  expect(settings).toEqual([
    { name: "repo.url", label: "Address", value: "https://x" },
    { name: "tone", label: "Tone", value: "calm" },
  ]);
});

it("asks only for what the job uses", () => {
  const job = {
    params: [{ key: "status", label: "Status", options: ["Done", "To Do"] }],
    steps: [
      {
        name: "a",
        tool: "X › y",
        args: { t: "{item.title}", u: "{repo.url}" },
      },
      { name: "b", run: "npm test" },
      {
        name: "c",
        tool: "X › z",
        args: { s: "{with.status}", d: "{setup.a}" },
      },
    ],
  };
  expect(asksOf(job, settings)).toEqual([
    { key: "item.title", label: "The ticket's title", value: "" },
    { key: "repo.url", label: "Address", value: "https://x" },
    { key: "workspace.dir", label: "The job's folder", value: "" },
    {
      key: "with.status",
      label: "Status",
      value: "Done",
      options: ["Done", "To Do"],
    },
  ]);
});

it("says what a held step would send, exactly", () => {
  expect(
    sendRows({ tool: "create", args: { title: "x", start: { day: 3 } } }),
  ).toEqual([
    ["Title", "x"],
    ["Start day", "3"],
  ]);
  expect(sendRows({ command: "git push", in: "/w" })).toEqual([
    ["Command", "git push"],
    ["In the folder", "/w"],
  ]);
});

it("says what a step found", () => {
  expect(foundRows("ok")).toEqual([["It found", "ok"]]);
  expect(foundRows({ items: [{ id: 1 }, { id: 2 }] })).toEqual([
    ["It found", "2 results. The first one:"],
    ["Id", "1"],
  ]);
  expect(foundRows(null)).toEqual([["It found", "Nothing"]]);
  expect(say("2026-12-30T10:00:00")).toMatch(/Wednesday, Dec 30/);
  expect(say("Tell me")).toBe("Tell me");
});

it("a GitHub repo's owner and name come from its address", () => {
  const rows = teamSettings({
    declared: [{ name: "repo", type: "table", columns: [{ name: "url" }] }],
    values: { repo: [{ url: "https://github.com/me/app.git" }] },
  });
  expect(rows.map((r) => [r.name, r.value]).slice(1)).toEqual([
    ["repo.owner", "me"],
    ["repo.name", "app"],
  ]);
});
