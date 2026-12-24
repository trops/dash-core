/**
 * checkHelp.js — what a check's settings mean, in plain words (bot-checks
 * CHK-007 AC15): the "i" beside each one. The checks that come with Dash
 * (@trops/dash-check, the starters) are written for people who write checks;
 * these are for the person setting one up. A package from the registry
 * shows its own `description`.
 *
 * Pure.
 */
"use strict";

const BASE =
  "The branch the work is compared with. {repo.baseBranch} is filled in from the job's repo. Empty: the repo's default branch.";
const WHEN =
  "The check only looks at handoffs with this status and passes the rest. Empty: it looks at every handoff.";
const LIMIT = "The check fails if the command is still running after this.";
const FILES =
  'Which files it looks at, separated by commas. * matches any name, ** any folder, and ! leaves files out, like "src/**/*.js, !**/*.test.js".';

// By setting, for every helper that has it.
const COMMON = {
  base: BASE,
  when: WHEN,
  timeoutSec: LIMIT,
  planKeys:
    "The parts of the handoff that list the files the bot planned to change.",
  alsoAllow:
    "Files that may change without being in the plan, separated by commas, like CHANGELOG.md.",
  lockfiles:
    "Lockfiles that may change without being in the plan, as long as a dependency changed too.",
  pairedTests:
    "On: when a file is in the plan, its own test file may change too.",
  newBeside:
    "On: new files may be added in the same folder as a file in the plan.",
  provider: "Which of your connections the check looks things up with.",
  tool: "The connection's tool that reads one ticket.",
  searchTool: "The connection's tool that searches for tickets.",
  idArg: "What that tool calls the ticket's id.",
  id: "The ticket to look up. {item.id} is the job's own ticket.",
  cloudId:
    "Which Atlassian site to ask. Atlassian needs it; leave it empty for other connections.",
  prKey: "The part of the handoff that has the pull request's address.",
};

// One helper's own.
const OWN = {
  "git.validateLeavesTreeClean": {
    command: "The command to run. The check fails if running it changes files.",
    allowDirtyBefore:
      "Off: the check fails if there are uncommitted changes before the command runs. On: it ignores those, and fails only if the command changes other files.",
  },
  "git.commitsScoped": {
    mentions:
      "Text every commit message must include. {item.id} is the job's ticket. Empty: messages aren't checked.",
  },
  "git.noChangesTo": { globs: `Files that must not change. ${FILES}` },
  "git.sourceHasTests": {
    sources: `The code that needs tests. ${FILES}`,
    tests: "Which files count as tests.",
    testPattern:
      "Where a file's own test can be. <dir> and <name> stand for the file's folder and name. Used when Mode is paired.",
    mode: "paired: each changed file needs its own test changed too. any: one changed test is enough.",
    exempt: "Files that don't need a test, like **/index.js.",
  },
  "git.noNewMatches": {
    glob: FILES,
    pattern:
      "What an added line must not contain, as a regular expression, like TODO|FIXME. Lines that were already there don't count.",
  },
  "files.maxGrowth": {
    glob: FILES,
    maxLines: "A changed file can't grow past this many lines.",
    maxAdded:
      "A file that was already past the limit can still grow by this many lines.",
    exempt: "Files that may grow as much as they like, like generated ones.",
  },
  "node.lockfileExplained": {
    lockfile: "The lockfile to check, like package-lock.json.",
    manifest:
      "The package.json that explains the change. Empty: the one beside the lockfile.",
  },
  "node.testScriptIsReal": {
    script: 'The script in package.json that runs the tests, usually "test".',
    run: "Off: it only reads the script. On: it also runs it and counts the tests.",
    minTests:
      "With Run it on: how many tests must run, at least. 0: they aren't counted.",
    timeoutSec: `With Run it on: ${LIMIT.charAt(0).toLowerCase()}${LIMIT.slice(1)}`,
  },
  "node.newTestsAreRun": {
    tests: `Which files count as tests. ${FILES}`,
    runnerFiles:
      "Files that say which tests to run, like package.json or scripts/ci.sh.",
    autoGlobs:
      "Tests your test runner finds by itself, like src/**/*.test.js with Jest.",
  },
  "plan.evidenceForAcceptance": {
    key: "The part of the handoff where the bot says what it searched and what's still missing.",
    acceptanceKey:
      "The part of the handoff that lists what must be true when it's done.",
    requireSearch:
      "On: the bot must say how it searched for work that's already done.",
  },
  "plan.noOpenDecisions": {
    key: "The part of the handoff that lists decisions still open. It must be there, and empty.",
  },
  "tracker.sinceFiled": {
    key: "The part of the handoff where the bot lists those tickets and says whether each changes the plan.",
    jql: "Your own Jira search for related tickets; @id is the ticket, @parent its parent and @since when it was filed. Empty: tickets with the same parent, or linked.",
  },
};

// Dash's starters and built-ins, by the entry's id.
const BY_ENTRY = {
  "pkg:node-tests-pass": { command: "The command that runs your tests." },
  "builtin:handoff-has": {
    keys: "The parts the handoff must have, separated by commas.",
  },
  "builtin:pr-ci": {
    wait: "The check fails if CI hasn't finished after this long.",
  },
};

// A label that didn't say what it does: [theirs, ours].
const LABELS = {
  "git.validateLeavesTreeClean": {
    allowDirtyBefore: ["Allow changes before", "Allow uncommitted changes"],
  },
};

/**
 * A check's inputs with what each means (`help`), and a clearer label where
 * the package's isn't. A label the user changed stays.
 */
function withHelp(entry) {
  const inputs = entry.inputs || [];
  const use = entry.helper || (entry.check && entry.check.use) || null;
  const own = OWN[use] || {};
  const at = BY_ENTRY[entry.id] || {};
  return inputs.map((i) => {
    const help =
      at[i.key] || (use ? own[i.key] || COMMON[i.key] : null) || i.help;
    const rename = (LABELS[use] || {})[i.key];
    return {
      ...i,
      ...(rename && i.label === rename[0] ? { label: rename[1] } : {}),
      ...(help ? { help } : {}),
    };
  });
}

module.exports = { withHelp };
