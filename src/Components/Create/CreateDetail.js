import React from "react";
import {
  Button3,
  Card,
  FontAwesomeIcon,
  ListRow,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/**
 * CreateDetail — what a registry package, a chosen file or one of yours
 * holds, before you install, import or copy it (the Create window, screen
 * map marks 71–73). Built from today's registry pages' sections
 * (RegistryDashboardDetail, RegistryPackageDetail, RegistryThemeDetail);
 * the words come from createModel.
 */

/** A theme's swatches, small, at the start of its row. */
export const RowSwatches = ({ swatches }) =>
  swatches && swatches.length ? (
    <span className="flex flex-row gap-0.5" aria-hidden="true">
      {swatches.map(([n, hex]) => (
        <span
          key={n}
          style={{
            width: 14,
            height: 14,
            borderRadius: 3,
            background: hex,
            border: "1px solid var(--hairline)",
          }}
        />
      ))}
    </span>
  ) : null;

/**
 * Section by section: a label, then a bordered list (a line, or [title,
 * meta]). A theme's colors come first, as named swatches.
 * @param {Array<[string, Array<string|[string,string]>]>} sections
 * @param {Array<[string, string]>} [swatches]
 */
export const Sections = ({ sections = [], swatches = null }) => {
  const { muted } = useConfigTokens();
  return (
    <>
      {swatches && swatches.length ? (
        <div className="flex flex-col gap-1.5" data-testid="create-swatches">
          <span className={`text-xs font-semibold ${muted}`}>Colors</span>
          <Card variant="outline" padding="p-3">
            <div className="flex flex-row flex-wrap gap-4">
              {swatches.map(([name, hex]) => (
                <div key={name} className="flex flex-col items-center gap-1.5">
                  <span
                    style={{
                      width: 56,
                      height: 40,
                      borderRadius: 8,
                      background: hex,
                      border: "1px solid var(--hairline)",
                    }}
                  />
                  <span className={`text-xs ${muted}`}>{name}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
      {sections.map(([label, lines]) => (
        <div
          key={label}
          className="flex flex-col gap-1.5"
          data-testid="create-section"
        >
          <span className={`text-xs font-semibold ${muted}`}>{label}</span>
          <Card variant="outline" padding="p-2">
            {lines.map((l, i) =>
              Array.isArray(l) ? (
                <ListRow
                  key={`${l[0]}-${i}`}
                  title={l[0]}
                  control={
                    l[1] ? (
                      <span className={`text-xs ${muted}`}>{l[1]}</span>
                    ) : null
                  }
                />
              ) : (
                <ListRow key={`${l}-${i}`} title={l} />
              ),
            )}
          </Card>
        </div>
      ))}
    </>
  );
};

/**
 * One item's detail: "by … · v… · package", what it is, its tags, its
 * sections, and View in registry (a registry package).
 * @param {{ line?, desc?, tags?, sections, swatches?, url?, note? }} detail
 */
export const CreateDetail = ({ detail, loading = false }) => {
  const { muted, strong } = useConfigTokens();
  const d = detail || {};
  return (
    <div className="flex flex-col gap-4" data-testid="create-detail">
      {d.line ? <span className={`text-sm ${muted}`}>{d.line}</span> : null}
      {d.desc ? <span className={`text-sm ${strong}`}>{d.desc}</span> : null}
      {d.note ? <span className={`text-sm ${muted}`}>{d.note}</span> : null}
      {d.tags && d.tags.length ? (
        <div className="flex flex-row flex-wrap gap-1.5">
          {d.tags.map((x) => (
            <StatusBadge key={x} dot={false} size="xs">
              {x}
            </StatusBadge>
          ))}
        </div>
      ) : null}
      {loading ? (
        <span className={`text-sm ${muted}`} role="status">
          Reading what it brings…
        </span>
      ) : null}
      <Sections sections={d.sections || []} swatches={d.swatches} />
      {d.url ? (
        <div>
          <Button3
            size="sm"
            ariaLabel="View in registry"
            tooltip="Opens its page in the registry, in your browser"
            onClick={() => {
              const shell = window.mainApi && window.mainApi.shell;
              if (shell && shell.openExternal) shell.openExternal(d.url);
            }}
          >
            <FontAwesomeIcon
              icon="arrow-up-right-from-square"
              className="h-3 w-3"
            />
            View in registry
          </Button3>
        </div>
      ) : null}
    </div>
  );
};

export default CreateDetail;
