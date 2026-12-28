import { aboutJobText, jobQuestions, withJobNote } from "./aboutJob";

const job = {
  id: "j",
  number: 26,
  status: "failed",
  title: "Grant manually",
  item: { id: "DASH-295", title: "Grant manually" },
  steps: [
    { botName: "Triage", status: "done", summary: "Found it" },
    { botName: "Coder", status: "failed", error: "2 tests failed" },
  ],
};

it("names the job by its number and ticket, else its title", () => {
  expect(aboutJobText(job)).toBe("Job #26 · DASH-295");
  expect(aboutJobText({ number: 9, title: "README links" })).toBe(
    "Job #9 · README links",
  );
});

it("its questions fit how it is", () => {
  const first = (status) => jobQuestions({ status })[0];
  expect(first("needs-you")).toBe("What are you asking me?");
  expect(first("running")).toBe("What is it doing now?");
  expect(first("queued")).toBe("What is it doing now?");
  expect(first("done")).toBe("What changed?");
  expect(first("failed")).toBe("Why did it fail?");
  expect(first("stopped")).toBe("Why did it fail?");
});

it("tells the lead the job, its state and what each bot said", () => {
  const told = withJobNote("Why did it fail?", job);
  expect(told).toMatch(/^Why did it fail\?\n\n\(/);
  expect(told).toContain("Job #26 · DASH-295");
  expect(told).toContain("It is failed.");
  expect(told).toContain("- Triage: done\n  Said: Found it");
  expect(told).toContain("- Coder: failed\n  Error: 2 tests failed");
  expect(withJobNote("Hi", null)).toBe("Hi");
});
