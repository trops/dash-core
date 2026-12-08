import React from "react";
import { ListRow, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { IssueDot } from "./IssueParts";
import { headlineOf } from "./IssueDetail";
import { whereKicker } from "./issueText";

/** Its dot: red / amber when open, a ring when muted, green when resolved. */
export const rowSeverity = (issue) =>
  issue.status === "resolved"
    ? "ok"
    : issue.status === "muted"
      ? "muted"
      : issue.severity;

/**
 * IssueRow — one issue in Settings › Issues (DASH-303, the mockup): its
 * status dot, its title, where it happened, and ×N when it happened more
 * than once.
 */
export const IssueRow = ({ issue, active = false, onClick }) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const { title } = headlineOf(issue);
  const where = whereKicker(issue);
  const n = (issue && issue.count) || 1;
  return (
    <ListRow
      testId="issue-row"
      size="sm"
      icon={<IssueDot severity={rowSeverity(issue)} className="mx-1.5" />}
      title={
        <span data-name className="block truncate" title={title}>
          {title}
        </span>
      }
      meta={
        where ? (
          <span className="block truncate" title={where}>
            {where}
          </span>
        ) : null
      }
      ariaLabel={[title, where, n > 1 ? `${n} times` : ""]
        .filter(Boolean)
        .join(", ")}
      selected={active}
      onClick={onClick}
      control={
        n > 1 ? (
          <span
            data-testid="issue-row-count"
            className={`text-xs whitespace-nowrap pr-2 ${
              issue.status === "open"
                ? `font-semibold ${status.warning.text}`
                : muted
            }`}
          >
            {`×${n}`}
          </span>
        ) : null
      }
    />
  );
};

export default IssueRow;
