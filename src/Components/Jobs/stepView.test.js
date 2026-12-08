/**
 * A job step as its bot's message (DASH-123): prose and handoff apart, the
 * handoff as a card, long text shortened at a word, the JSON on request.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import {
  carriedFields,
  carriedJson,
  handoffCard,
  handoffJson,
  shortDir,
  keyLabel,
  linkOf,
  shortenMiddle,
  shortenMarkdown,
  shortenText,
  splitStepText,
  stepParts,
} from "./stepView";
import { startLineText, startedByText, whyText } from "./jobText";
import { JobsPage } from "./JobsPage";
import { HandoffCard } from "./StepMessage";

/**
 * Open every folded step of the job shown (DASH-168: a done bot folds to
 * one line, like the Build log's).
 */
async function openSteps(root) {
  const rows = await within(root).findAllByTestId("job-step");
  for (const row of rows) {
    const b = row.querySelector(
      ':scope > [data-testid="build-log-row-head"][aria-expanded="false"]',
    );
    if (b) fireEvent.click(b);
  }
}

const T = "2026-11-27T12:56:00.000Z";

describe("stepView", () => {
  it("takes an older step's handoff JSON out of its text, whole or cut off", () => {
    const whole =
      'DASH-97 is first. ```json {"status": "ok", "summary": "Took DASH-97"} ``` Done.';
    expect(splitStepText(whole)).toEqual({
      prose: "DASH-97 is first.\n\nDone.",
      handoff: { status: "ok", summary: "Took DASH-97" },
      cut: false,
    });
    // Clipped mid-string, as steps were kept before DASH-123.
    const clipped =
      'DASH-97 is first. ```json {"status": "ok", "body": "Part of DASH-94\\n\\nIn code-factory-sandbox, lower-…';
    expect(splitStepText(clipped)).toEqual({
      prose: "DASH-97 is first.",
      handoff: null,
      cut: true,
    });
    expect(splitStepText("Words then ```json")).toEqual({
      prose: "Words then",
      handoff: null,
      cut: true,
    });
    expect(splitStepText('{"status":"none"}')).toEqual({
      prose: "",
      handoff: { status: "none" },
      cut: false,
    });
    // A bash block is prose.
    expect(splitStepText("Ran ```bash npm test ```").handoff).toBeNull();
    expect(splitStepText("Ran ```bash npm test ```").cut).toBe(false);
    expect(splitStepText("")).toEqual({ prose: "", handoff: null, cut: false });
  });

  it("a newer step keeps them apart already", () => {
    expect(
      stepParts({ summary: "Hi **there**", handoff: { status: "ok" } }),
    ).toEqual({ prose: "Hi **there**", handoff: { status: "ok" }, cut: false });
    expect(stepParts(null)).toEqual({ prose: "", handoff: null, cut: false });
  });

  it("shortens at a word boundary, and Markdown never inside a block", () => {
    const s = "one two three four five six seven";
    const short = shortenText(s, 12);
    expect(short).toEqual({ text: "one two…", cut: true });
    expect(shortenText("short", 12)).toEqual({ text: "short", cut: false });
    // One long word: cut at the limit.
    expect(shortenText("x".repeat(30), 10).text).toBe(`${"x".repeat(10)}…`);
    const md = `Intro words here.\n\n\`\`\`js\n${"const a = 1;\n".repeat(20)}\`\`\`\nAfter.`;
    const m = shortenMarkdown(md, 60);
    expect(m.cut).toBe(true);
    expect(m.text).toBe("Intro words here.\n\n…");
    expect((m.text.match(/```/g) || []).length % 2).toBe(0);
    expect(shortenMarkdown("Plain words.", 60)).toEqual({
      text: "Plain words.",
      cut: false,
    });
  });

  it("makes a handoff's card: status, item link, summary, picks, details", () => {
    const job = {
      item: { id: "DASH-97", url: "https://x.test/browse/DASH-97" },
      picks: { repo: "code-factory-sandbox" },
    };
    const card = handoffCard(
      {
        status: "ok",
        item: { id: "DASH-97", title: "titleCase", source: "jira" },
        summary: "Took DASH-97",
        repo: "code-factory-sandbox",
        body: "Part of DASH-94",
        notes: { nested: true },
      },
      job,
    );
    expect(card.status).toEqual({
      label: "Handed on",
      word: "OK",
      tone: "success",
    });
    expect(card.item).toEqual({
      id: "DASH-97",
      title: "titleCase",
      source: "jira",
      url: "https://x.test/browse/DASH-97",
      label: "Ticket",
    });
    expect(card.summary).toBe("Took DASH-97");
    expect(card.picks).toEqual([
      { name: "repo", value: "code-factory-sandbox" },
    ]);
    // Only plain values are details; the rest is in the JSON.
    expect(card.details).toEqual([
      { key: "body", label: "Details", text: "Part of DASH-94" },
    ]);
    const picked = handoffCard({ picks: { repo: "a" }, summary: "x" });
    expect(picked.status.word).toBe("OK");
    expect(picked.picks).toEqual([{ name: "repo", value: "a" }]);
    expect(handoffCard({ status: "none" }).status.word).toBe("Nothing to do");
    expect(
      handoffCard({
        status: "split",
        items: ["A-1", { id: "A-2", title: "t" }],
      }).items,
    ).toEqual(["A-1", "A-2 · t"]);
    expect(handoffCard({ status: "weird" }).status.tone).toBe("error");
    expect(handoffCard(null)).toBeNull();
    expect(keyLabel("nextStep")).toBe("Next step");
    expect(keyLabel("test_plan")).toBe("Test plan");
    expect(handoffJson({ a: 1 })).toBe('{\n  "a": 1\n}');
  });

  it("shows what the job carries apart from what the bot wrote", () => {
    const job = {
      item: { id: "DASH-97", title: "titleCase", source: "jira" },
      workspace: { dir: "/w/sandbox/DASH-97", branch: "fix/DASH-97" },
      picks: { repo: "a" },
    };
    // A handoff without item or workspace: the job's are still shown.
    const card = handoffCard(
      { status: "ok", summary: "Commented", commented: true },
      job,
    );
    expect(card.item).toBeNull();
    expect(card.workspace).toBeNull();
    expect(card.fromJob).toEqual({
      item: {
        id: "DASH-97",
        title: "titleCase",
        source: "jira",
        label: "Ticket",
      },
      workspace: {
        dir: "/w/sandbox/DASH-97",
        branch: "fix/DASH-97",
        text: "…/DASH-97 on fix/DASH-97",
      },
    });
    // The bot's own value stays in its own rows; the job's still shows.
    const own = handoffCard(
      { item: "OTHER-1", workspace: { dir: "/w/other" } },
      job,
    );
    expect(own.item.id).toBe("OTHER-1");
    expect(own.workspace.text).toBe("…/other");
    expect(own.fromJob.item.id).toBe("DASH-97");
    // Only the item and workspace, never picks or other job fields.
    expect(carriedFields(job)).toEqual({
      item: job.item,
      workspace: job.workspace,
    });
    expect(carriedFields({ item: { id: "A-1" } })).toEqual({
      item: { id: "A-1" },
    });
    expect(carriedFields({ picks: { repo: "a" } })).toBeNull();
    expect(carriedFields(null)).toBeNull();
    expect(handoffCard({ status: "ok" }, { id: "j" }).fromJob).toBeNull();
    expect(carriedJson({ workspace: { dir: "/w" } })).toBe(
      '{\n  "workspace": {\n    "dir": "/w"\n  }\n}',
    );
    expect(carriedJson({})).toBe("");
    expect(shortDir("/a/b/c/")).toBe("…/c");
    expect(shortDir("C:\\x\\y")).toBe("…/y");
    expect(shortDir("sandbox")).toBe("sandbox");
  });
});

describe("handoff URLs are links (DASH-186)", () => {
  const PR = "https://github.com/o/r/pull/1024";
  const openExternal = jest.fn();
  beforeEach(() => {
    openExternal.mockClear();
    window.mainApi = { shell: { openExternal } };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  it("linkOf takes only a whole http(s) URL", () => {
    expect(linkOf(` ${PR} `)).toBe(PR);
    expect(linkOf("HTTP://X.test/a")).toBe("HTTP://X.test/a");
    for (const t of [
      "hello world",
      "see https://x.test here",
      "",
      "ftp://x",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,x",
      " javascript:x",
    ]) {
      expect(linkOf(t)).toBeNull();
    }
    expect(linkOf(null)).toBeNull();
  });

  it("shortenMiddle cuts a long URL in the middle only", () => {
    const long = `https://example.test/${"a".repeat(80)}/end-of-it`;
    const short = shortenMiddle(long);
    expect(short.length).toBeLessThanOrEqual(48);
    expect(short).toContain("…");
    expect(short.startsWith("https://example.test/")).toBe(true);
    expect(short.endsWith("end-of-it")).toBe(true);
    expect(shortenMiddle(PR)).toBe(PR);
  });

  it("handoffCard sets url on URL details and picks, not on text", () => {
    const card = handoffCard(
      {
        prUrl: "https://x.test/a",
        note: "hello world",
        branchUrl: "javascript:alert(1)",
        picks: { site: "https://y.test", repo: "r" },
      },
      null,
    );
    expect(card.details).toEqual([
      {
        key: "prUrl",
        label: "Pr url",
        text: "https://x.test/a",
        url: "https://x.test/a",
      },
      { key: "note", label: "Note", text: "hello world" },
      { key: "branchUrl", label: "Branch url", text: "javascript:alert(1)" },
    ]);
    expect(card.picks).toEqual([
      { name: "site", value: "https://y.test", url: "https://y.test" },
      { name: "repo", value: "r" },
    ]);
  });

  it("merges a pr number and a safe prUrl into one link", () => {
    const card = handoffCard({ status: "ok", pr: 1024, prUrl: PR });
    expect(card.details).toEqual([
      { key: "pr", label: "PR", text: "PR #1024", url: PR },
    ]);
    const bad = handoffCard({ pr: 1024, prUrl: "javascript:alert(1)" });
    expect(bad.details.map((d) => d.key)).toEqual(["pr", "prUrl"]);
    expect(bad.details.every((d) => !d.url)).toBe(true);
  });

  it("gives the job item's ticket key its url", () => {
    const job = { item: { id: "DASH-186", url: "https://x.test/DASH-186" } };
    const card = handoffCard({ ticket: "DASH-186", other: "OTHER-1" }, job);
    expect(card.details[0].url).toBe("https://x.test/DASH-186");
    expect(card.details[1].url).toBeUndefined();
  });

  it("renders a prUrl as a link that opens in the browser", () => {
    render(<HandoffCard card={handoffCard({ status: "ok", prUrl: PR })} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", PR);
    expect(link).toHaveAttribute("title", PR);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(fireEvent.click(link)).toBe(false); // default prevented
    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledWith(PR);
  });

  it("renders a merged pr as one link and a long URL shortened", () => {
    const long = `https://example.test/${"a".repeat(80)}/end`;
    render(
      <HandoffCard card={handoffCard({ pr: 1024, prUrl: PR, build: long })} />,
    );
    expect(screen.getByRole("link", { name: "PR #1024" })).toHaveAttribute(
      "href",
      PR,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[1]).toHaveAttribute("href", long);
    expect(links[1]).toHaveAttribute("title", long);
    expect(links[1].textContent).toBe(shortenMiddle(long));
  });

  it("keeps text and javascript: values as plain text", () => {
    render(
      <HandoffCard
        card={handoffCard({
          status: "ok",
          note: "hello world",
          prUrl: "javascript:alert(1)",
        })}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("hello world")).toBeInTheDocument();
    expect(screen.getByText(/javascript:alert\(1\)/)).toBeInTheDocument();
  });

  it("links a URL pick and leaves the others as text", () => {
    render(
      <HandoffCard
        card={handoffCard({ picks: { site: "https://y.test", repo: "r" } })}
      />,
    );
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://y.test");
    expect(screen.getByTestId("handoff-picks").textContent).toBe(
      "site: https://y.test · repo: r",
    );
  });
});

describe("a self-test's words (DASH-123)", () => {
  const test = {
    leadId: null,
    leadName: "Ticket Bot",
    startedBy: { kind: "you", label: "Test team" },
    test: true,
    status: "running",
    createdAt: T,
  };
  it("says the self-test started it, not 'You ran Test team'", () => {
    expect(startedByText(test)).toBe("Self-test started by you");
    expect(whyText({ kind: "you" }, test)).toBe("Started by the self-test");
    expect(whyText({ kind: "you" })).toBe("You asked");
    expect(whyText({ kind: "handon", by: "Ticket Bot", label: "Done" })).toBe(
      "Handed on by Ticket Bot",
    );
    const now = Date.parse(T) + 7 * 60000;
    const line = startLineText(test, now);
    // Its running time is the header's alone (DASH-175).
    expect(line).toMatch(/^Self-test started by you · [^·]+$/);
    expect(line).not.toMatch(/running/);
    expect(
      startLineText(
        {
          leadId: "l",
          leadName: "Woodworking Lead",
          status: "done",
          createdAt: T,
          endedAt: new Date(Date.parse(T) + 120000).toISOString(),
        },
        now,
      ),
    ).toMatch(/^Started by you, in Woodworking Lead · .+ · 2 min$/);
  });
});

describe("a step on the Jobs page (DASH-123)", () => {
  const answer = {
    summary: "DASH-97 is first. Next I'll move it to **In Progress**.",
    handoff: {
      status: "ok",
      item: { id: "DASH-97", title: "titleCase" },
      summary: "Took DASH-97",
      body: `Part of DASH-94. ${"In code-factory-sandbox titleCase leaves the rest unchanged. ".repeat(8)}`,
    },
  };
  const job = {
    id: "job_t",
    workspaceId: "1",
    leadId: null,
    leadName: "Ticket Bot",
    title: "Test: Ticket Bot on DASH-97",
    startedBy: { kind: "you", label: "Test team" },
    test: true,
    skippedInTest: [],
    item: { id: "DASH-97", url: "https://x.test/browse/DASH-97" },
    status: "done",
    createdAt: T,
    updatedAt: T,
    endedAt: T,
    steps: [
      {
        id: "t1",
        botId: "tb",
        botName: "Ticket Bot",
        status: "done",
        why: { kind: "you" },
      },
      {
        id: "t2",
        botId: "tr",
        botName: "Triage",
        status: "done",
        why: { kind: "handon", by: "Ticket Bot" },
      },
    ],
  };
  const opened = [];
  beforeEach(() => {
    opened.length = 0;
    window.mainApi = {
      shell: { openExternal: jest.fn((u) => opened.push(u)) },
      bots: {
        listJobs: jest.fn(async () => [job]),
        getJob: jest.fn(async () => ({
          ...job,
          steps: [
            { ...job.steps[0], ...answer },
            // An older step: its handoff JSON in its text, cut off.
            {
              ...job.steps[1],
              summary:
                'One repo. ```json {"status": "ok", "picks": {"repo": "code-factory-sa',
            },
          ],
        })),
        onJobsChanged: jest.fn(() => "1"),
        removeListener: jest.fn(),
      },
    };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  it("shows each step as its bot's message, its handoff as a card and no JSON", async () => {
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const detail = await screen.findByTestId("job-detail");
    await openSteps(detail);
    await waitFor(() =>
      expect(within(detail).getAllByTestId("handoff-card")).toHaveLength(1),
    );
    // Its dashboard is in the header's kicker (DASH-302).
    expect(within(detail).getByTestId("job-header")).toHaveTextContent(
      "Job · Factory",
    );
    expect(within(detail).getByTestId("job-start-line").textContent).toMatch(
      /^Self-test started by you · /,
    );
    const [first, second] = within(detail).getAllByTestId("job-step");
    expect(within(first).getByText("Ticket Bot")).toBeInTheDocument();
    expect(within(first).getByText("Started by the self-test")).toBeTruthy();
    expect(within(second).getByText("Handed on by Ticket Bot")).toBeTruthy();
    // Markdown, not raw text.
    expect(
      within(first).getByTestId("job-step-prose").querySelector("strong")
        .textContent,
    ).toBe("In Progress");
    // No JSON anywhere by default.
    expect(detail.textContent).not.toMatch(/```|"status"/);
    expect(within(second).getByTestId("handoff-cut")).toBeInTheDocument();
    expect(within(second).getByText("One repo.")).toBeInTheDocument();
    // The work item links to its URL (the job's).
    fireEvent.click(within(first).getByTestId("handoff-item-link"));
    expect(opened).toEqual(["https://x.test/browse/DASH-97"]);
    expect(within(first).getByTestId("handoff-summary").textContent).toMatch(
      "Took DASH-97",
    );
    // A long detail is shortened at a word, with Show more.
    const detailRow = within(first).getByTestId("handoff-detail");
    expect(detailRow.textContent).toMatch(/…/);
    fireEvent.click(within(detailRow).getByText("Show more"));
    expect(detailRow.textContent).not.toMatch(/…/);
    // Show handoff JSON: pretty-printed.
    fireEvent.click(within(first).getByText("Show handoff JSON"));
    expect(within(first).getByTestId("handoff-json").textContent).toBe(
      JSON.stringify(answer.handoff, null, 2),
    );
    fireEvent.click(within(first).getByText("Hide handoff JSON"));
    expect(within(first).queryByTestId("handoff-json")).toBeNull();
    // The cut-off one has nothing to show.
    expect(within(second).queryByText("Show handoff JSON")).toBeNull();
  });

  it("marks the job's item and workspace on the card and in the JSON", async () => {
    const reporter = {
      status: "ok",
      summary: "Commented on the ticket",
      outcome: "passed",
      commented: true,
      ticketStatus: "Done",
    };
    const withWs = {
      ...job,
      workspace: { dir: "/w/sandbox/DASH-97", branch: "fix/DASH-97" },
    };
    window.mainApi.bots.listJobs = jest.fn(async () => [withWs]);
    window.mainApi.bots.getJob = jest.fn(async () => ({
      ...withWs,
      steps: [{ ...job.steps[0], summary: "Done.", handoff: reporter }],
    }));
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const detail = await screen.findByTestId("job-detail");
    await openSteps(detail);
    const card = await within(detail).findByTestId("handoff-card");
    // Not in the bot's own rows: it didn't write them.
    expect(within(card).queryByTestId("handoff-item")).toBeNull();
    const fromJob = within(card).getByTestId("handoff-from-job");
    expect(fromJob.textContent).toMatch(/^From the job/);
    expect(within(fromJob).getByTestId("handoff-job-item").textContent).toBe(
      "DASH-97 · from the job",
    );
    const ws = within(fromJob).getByTestId("handoff-job-workspace");
    expect(ws.textContent).toBe("…/DASH-97 on fix/DASH-97 · from the job");
    expect(ws.getAttribute("title")).toBe("/w/sandbox/DASH-97");
    fireEvent.click(within(fromJob).getByTestId("handoff-job-item-link"));
    expect(opened).toEqual(["https://x.test/browse/DASH-97"]);
    // The JSON: the bot's exactly as it wrote it, the job's in its own block.
    fireEvent.click(within(detail).getByText("Show handoff JSON"));
    expect(within(detail).getByTestId("handoff-json").textContent).toBe(
      JSON.stringify(reporter, null, 2),
    );
    expect(
      JSON.parse(
        within(detail).getByTestId("handoff-json-from-job").textContent,
      ),
    ).toEqual({
      item: { id: "DASH-97", url: "https://x.test/browse/DASH-97" },
      workspace: { dir: "/w/sandbox/DASH-97", branch: "fix/DASH-97" },
    });
  });
});
