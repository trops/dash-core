import React from "react";
import { TextLink } from "../../LeadWorkspace/WidgetWizard/TextLink";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { DetailSection } from "../../AppPages/ManageLayout";
import { OWN } from "../../../utils/connectionFit";

const openLink = (url) => window.mainApi?.shell?.openExternal?.(url);

/**
 * Where it's from — which connector a connection really is, whatever it's
 * named: its ID, who makes it, and where its code is (mcp-providers PRD,
 * 2026-12-24). A key on its own has none.
 */
export const WhereFromSection = ({ provider }) => {
  const { muted } = useConfigTokens();
  const c = provider && provider.connector;
  if (!c) return null;
  const maker = c.maker
    ? `${c.maker}${c.notBy ? `, not ${c.notBy}` : ""}`
    : c.label === "Built into Dash"
      ? "Dash"
      : "Not known";
  // The company's own, at an address it gave only them.
  const theirs = c.id === OWN && !!c.maker;
  const rows = [
    theirs
      ? null
      : [
          "Connector",
          c.id === OWN ? (
            "Custom server"
          ) : (
            <span className="font-mono text-xs">{c.id}</span>
          ),
        ],
    c.id === OWN && !theirs ? null : ["Made by", maker],
    c.source
      ? [
          "Source",
          <TextLink
            key="source"
            onClick={() => openLink(c.source)}
            title={c.source
              .replace(/^https:\/\/(www\.)?/, "")
              .replace(/\/$/, "")}
          />,
        ]
      : null,
  ].filter(Boolean);
  return (
    <DetailSection heading title="Where it's from" testId="provider-from">
      <dl className="grid grid-cols-4 gap-x-3 gap-y-1.5 text-sm items-center">
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className={muted}>{label}</dt>
            <dd className="col-span-3 min-w-0 break-all">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </DetailSection>
  );
};
