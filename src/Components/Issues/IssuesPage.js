import React, { useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Button3,
  ConfirmationModal,
  EmptyState,
  FontAwesomeIcon,
  SearchInput,
  SegmentedControl,
} from "@trops/dash-react";
import { ManageLayout } from "../AppPages/ManageLayout";
import { SettingsFooterSlot } from "../Settings/SettingsSaveBar";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useIssues } from "../../hooks/useIssues";
import { IssueRow } from "./IssueRow";
import { IssueDetail } from "./IssueDetail";
import { clearResolved } from "./issueActions";
import { assetName, callText, errorText, whereText } from "./issueText";

const STATUSES = [
  { value: "open", label: "Open" },
  { value: "muted", label: "Muted" },
  { value: "resolved", label: "Resolved" },
];

// The list's groups, in order (the mockup): whichever kinds have issues.
const GROUPS = [
  { kind: "widget", label: "Widgets" },
  { kind: "bot", label: "Bots" },
  { kind: "provider", label: "Connections" },
];

const FOOTER_NOTE = "Each issue says what broke and the quickest fix.";

/** The Settings window's footer note (DASH-298's slot), when in Settings. */
const FooterNote = ({ text }) => {
  const slot = useContext(SettingsFooterSlot);
  return slot && slot.note ? createPortal(text, slot.note) : null;
};

/**
 * Issues matching a search: its title, name, where it happened (its
 * dashboard), the call and the error.
 */
export function searchIssues(issues, query) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return issues;
  return issues.filter((i) =>
    [
      i.title,
      assetName(i),
      whereText(i, { long: true }),
      callText(i.call),
      errorText(i),
    ]
      .filter(Boolean)
      .some((s) => String(s).toLowerCase().includes(q)),
  );
}

/** Issues under their kind's label: [{ kind, label, items }]. */
export function groupIssues(issues) {
  const known = GROUPS.map((g) => ({
    ...g,
    items: issues.filter((i) => i.asset && i.asset.kind === g.kind),
  }));
  const other = issues.filter(
    (i) => !GROUPS.some((g) => i.asset && i.asset.kind === g.kind),
  );
  return [...known, { kind: "other", label: "Other", items: other }].filter(
    (g) => g.items.length,
  );
}

/**
 * IssuesPage — Settings › Issues (DASH-303, the mockup; before it the
 * issues PRD's Manage page): a narrow list column — "Issues", search,
 * Open / Muted / Resolved, the issues under Widgets, Bots and Providers,
 * and Clear resolved under it — beside a flat detail (IssueDetail). The
 * search also finds issues by their dashboard.
 *
 * @param {object} issueLink  { issueId, nonce } — open on that issue.
 */
export const IssuesPage = ({
  workspaces = [],
  dashApi = null,
  onOpenWorkspace = null,
  issueLink = null,
}) => {
  const { muted } = useConfigTokens();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("open");
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedId, setSelectedId] = useState(
    (issueLink && issueLink.issueId) || null,
  );
  const { issues: listed, loading } = useIssues({ status });
  // How many are muted, for the empty state.
  const { issues: mutedIssues } = useIssues({ status: "muted" });
  const mutedCount = mutedIssues.length;

  // A link to one issue (a widget's problems chip): show it, whatever the
  // filters were.
  useEffect(() => {
    if (!issueLink || !issueLink.issueId) return;
    setQuery("");
    setStatus("open");
    setSelectedId(issueLink.issueId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueLink && issueLink.issueId, issueLink && issueLink.nonce]);

  const issues = useMemo(() => searchIssues(listed, query), [listed, query]);
  const groups = useMemo(() => groupIssues(issues), [issues]);
  const ordered = groups.flatMap((g) => g.items);

  const shown =
    ordered.find((i) => i.id === selectedId) ||
    (ordered.length ? ordered[0] : null);

  const toolbar = (
    <>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search issues"
      />
      <SegmentedControl
        ariaLabel="Status"
        options={STATUSES}
        value={status}
        onChange={setStatus}
        size="xs"
        block
      />
    </>
  );

  const nothing = query.trim()
    ? "No issues match."
    : status === "open"
      ? "Nothing has gone wrong. Problems in your widgets, bots and connections show here."
      : status === "muted"
        ? "Nothing is muted. Mute an error that keeps coming back and doesn't matter, and it shows here instead."
        : "No resolved issues.";

  const list = issues.length ? (
    groups.map((g) => (
      <div
        key={g.kind}
        className="flex flex-col gap-px mb-2"
        data-testid="issue-group-items"
      >
        <div
          className={`flex flex-row items-center gap-2 px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
        >
          <span data-testid="issue-group" className="flex-1 truncate">
            {g.label}
          </span>
          <span className="font-medium tracking-normal">{g.items.length}</span>
        </div>
        {g.items.map((i) => (
          <IssueRow
            key={i.id}
            issue={i}
            active={!!shown && shown.id === i.id}
            onClick={() => setSelectedId(i.id)}
          />
        ))}
      </div>
    ))
  ) : loading ? null : (
    <span className={`text-sm px-2 py-1 ${muted}`}>{nothing}</span>
  );

  const allClear =
    !loading && status === "open" && !query.trim() && !listed.length;

  return (
    <ManageLayout
      layout="columns"
      testId="issues-page"
      heading="Issues"
      toolbar={toolbar}
      listLabel="Issues"
      list={list}
      // Only on Resolved, with something to clear — and it asks first.
      listFooter={
        status === "resolved" && listed.length ? (
          <Button3
            title="Clear resolved"
            size="sm"
            onClick={() => setConfirmClear(true)}
          />
        ) : null
      }
      detailLabel="Issue"
      detailTestId="issue-detail-pane"
      detail={
        shown ? (
          <IssueDetail
            key={shown.id}
            issue={shown}
            dashApi={dashApi}
            workspaces={workspaces}
            onOpenWorkspace={onOpenWorkspace}
            onUnmuted={(issue, where) => {
              // Show it where it went: back in Open, or Resolved.
              setStatus(where);
              setSelectedId(issue.id);
            }}
          />
        ) : (
          <span className={`text-sm ${muted}`}>
            {loading ? "" : "Pick an issue to see what went wrong."}
          </span>
        )
      }
      empty={
        allClear ? (
          <EmptyState
            icon={<FontAwesomeIcon icon="circle-check" className="h-10 w-10" />}
            title="No problems"
            description={
              mutedCount
                ? `Nothing open. ${mutedCount} muted ${
                    mutedCount === 1 ? "error is" : "errors are"
                  } still counted under Muted.`
                : nothing
            }
          >
            <Button3
              title="See resolved issues"
              size="sm"
              onClick={() => setStatus("resolved")}
            />
            {mutedCount ? (
              <Button3
                title={`See muted · ${mutedCount}`}
                size="sm"
                onClick={() => setStatus("muted")}
              />
            ) : null}
          </EmptyState>
        ) : null
      }
    >
      <FooterNote text={FOOTER_NOTE} />
      {confirmClear ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirmClear(false)}
          title="Clear resolved issues?"
          message={`Forgets ${listed.length} resolved issue${
            listed.length === 1 ? "" : "s"
          }. This can't be undone.`}
          confirmLabel="Clear"
          variant="danger"
          onConfirm={() => {
            setConfirmClear(false);
            clearResolved();
          }}
          onCancel={() => setConfirmClear(false)}
        />
      ) : null}
    </ManageLayout>
  );
};

export default IssuesPage;
