import React from "react";
import {
  Caption,
  ConfirmationModal,
  FontAwesomeIcon,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";

const Row = ({ label, children }) => (
  <div className="flex gap-2">
    <span className="opacity-50 w-28 flex-shrink-0">{label}</span>
    <span className="min-w-0 break-words">{children}</span>
  </div>
);

/** ["API key", "Store name"] → "API key and Store name". */
const listed = (names) =>
  names.length < 2
    ? names[0] || "Nothing"
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * The connections only the user has that go out with what they publish or
 * export, under their registry name (mcp-providers PRD, "Publishing a
 * connection of your own").
 *
 * @param {{ id, name, runs, asks: string[], tools: number }[]} connections
 */
export const PublishedConnections = ({ connections, verb = "published" }) => {
  const t = useDashTokens();
  if (!connections || !connections.length) return null;
  const many = connections.length > 1;
  return (
    <div data-testid="own-connections">
      <span className="block text-sm font-medium opacity-70 mb-2">
        {`Your connection${many ? "s" : ""}, ${verb} with it`}
      </span>
      <div className={`border rounded-lg ${t.hairline} ${t.surface}`}>
        {connections.map((c, n) => (
          <div
            key={c.id}
            className={`flex flex-col gap-1 p-3 text-sm ${
              n ? `border-t ${t.hairline}` : ""
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <FontAwesomeIcon icon="plug" className="h-3.5 w-3.5 opacity-60" />
              {c.name}
            </span>
            <Row label="ID">
              <span className="font-mono text-xs">{c.id}</span>
            </Row>
            <Row label="Runs">
              <span className="font-mono text-xs break-all">{c.runs}</span>
            </Row>
            <Row label="Asks them for">{listed(c.asks)}</Row>
            {/* Not known until it has connected once. */}
            {c.tools ? <Row label="Tools">{c.tools}</Row> : null}
          </div>
        ))}
      </div>
      <Caption className="block mt-2">
        {`What you filled in isn't ${verb}. Each person fills in their own.`}
      </Caption>
    </div>
  );
};

/** On the last page: they went out. */
export const ConnectionsPublished = ({ connections }) => {
  const ok = useStatusTokens().success.text;
  return (connections || []).map((c) => (
    <div key={c.id} className="flex items-center gap-2">
      <FontAwesomeIcon icon="circle-check" className={`h-4 w-4 ${ok}`} />
      <span className="text-sm">
        Published your connection{" "}
        <span className="font-mono text-xs">{c.id}</span>
      </span>
    </div>
  ));
};

/**
 * It uses a connection nobody else could run, so it can't go out: why, and
 * the way to fix it.
 *
 * @param {"widget"|"dashboard"|"team"} what
 * @param {{ name: string, text: string }[]} problems
 */
export const CantPublishModal = ({
  isOpen,
  what,
  verb = "published",
  problems,
  onBack,
  onOpenConnections,
}) => {
  const t = useDashTokens();
  const openConnections = () => {
    onOpenConnections();
    const [first] = problems;
    window.dispatchEvent(
      new CustomEvent("dash:open-page", {
        detail: {
          page: "providers",
          providerName:
            problems.length === 1 && !first.missing ? first.name : null,
        },
      }),
    );
  };
  return (
    <ConfirmationModal
      isOpen={isOpen}
      setIsOpen={onBack}
      title={`This ${what} can't be ${verb} yet`}
      cancelLabel="Go back"
      onCancel={onBack}
      confirmLabel="Open Connections"
      onConfirm={openConnections}
    >
      <div className="flex flex-col gap-3" data-testid="cant-publish">
        {problems.map((p) => (
          <span key={p.name} className={`text-sm ${t.muted}`}>
            {p.text}
          </span>
        ))}
      </div>
    </ConfirmationModal>
  );
};

/** What stops these widgets (or the dashboard's bots, `found`) going out,
 * asked before anything is sent. */
export async function connectionProblemsOf(appId, packageIds, found = []) {
  const problems = new Map(found.map((p) => [p.name, p]));
  for (const id of packageIds) {
    // eslint-disable-next-line no-await-in-loop
    const res = await window.mainApi.registry.publishWidget(appId, id, {
      preview: true,
    });
    for (const p of res?.connectionProblems || []) problems.set(p.name, p);
  }
  return [...problems.values()];
}
