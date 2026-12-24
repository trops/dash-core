import React from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  ButtonIcon3,
  InputText,
  SectionLabel,
  TextArea,
} from "@trops/dash-react";
import { CommandEditor } from "./CommandEditor";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection } from "../AppPages/ManageLayout";
import { CheckKindEditor } from "../Flows/CheckKindEditor";
import { CheckIcon, Inputs, KindLine, Runs } from "./CheckParts";
import { EditMenu } from "./EditMenu";
import {
  cameText,
  kickerOf,
  lockedWhy,
  isStarter,
  remixLine,
  usedText,
  whatOf,
} from "./checkLibraryView";

/** What it runs, edited in place (Edit it yourself). */
function RunsEditor({ draft, onChange }) {
  const c = draft.check || {};
  const patch = (p) => onChange({ ...draft, check: { ...c, ...p } });
  if (draft.kind === "bot") {
    return (
      <TextArea
        ariaLabel="What it judges"
        rows={4}
        value={c.judge || ""}
        onChange={(v) => patch({ judge: v })}
      />
    );
  }
  if (draft.kind === "command") {
    return (
      <CommandEditor
        value={c.command || ""}
        onChange={(v) => patch({ command: v })}
      />
    );
  }
  if (draft.kind === "script") {
    return (
      <TextArea
        ariaLabel="What it runs"
        rows={10}
        value={c.script || ""}
        onChange={(v) => patch({ script: v })}
        inputClassName="font-mono text-xs"
      />
    );
  }
  // Rules, a tool call and the rest: the checks editor's own fields.
  return <CheckKindEditor check={c} onPatch={patch} name={draft.name} />;
}

/**
 * CheckDetail — one check on Settings › Workflow checks (DASH-350, mark
 * 91): a header (its mark, "Your check" / "From a package · <id>" / "Built
 * in · ships with Dash", the name, Edit ▾, the trash), then flat sections:
 * What it checks, How it runs, Inputs, Used in, and a package's Its
 * package. Edit and the trash are always there; a package's or a
 * built-in's are off, saying why.
 *
 * @param {object} check      a library entry (as listed)
 * @param {object|null} draft its edit in place (Edit it yourself), or null
 * @param {object[]} usedRows usedRows(check, …)
 * @param {object[]} pkgRows  the checks in its package
 */
export const CheckDetail = ({
  check,
  draft = null,
  usedRows = [],
  pkgRows = [],
  status = null,
  onChangeWithAi,
  onEditYourself,
  onDuplicate = null,
  onDraft,
  onDelete,
  onOpenUse,
  onPick,
  onUninstall,
}) => {
  const { muted, strong } = useConfigTokens();
  const x = draft || check;
  const mine = check.source === "yours";
  const locked = mine ? null : lockedWhy(check);
  const came = cameText(check);
  const ships = !!(check.pkg && check.pkg.where === "Ships with Dash");
  return (
    <div className="flex flex-col min-w-0" data-testid="check-detail">
      <div
        className="flex flex-row items-center gap-3 pb-4 min-w-0"
        data-testid="check-header"
      >
        <CheckIcon large />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <SectionLabel text={kickerOf(check)} />
          {draft ? (
            <InputText
              ariaLabel="Name"
              value={draft.name}
              onChange={(v) => onDraft({ ...draft, name: v })}
            />
          ) : (
            <h1 className={`text-xl font-semibold truncate ${strong}`}>
              {check.name}
            </h1>
          )}
          {mine ? null : (
            <span className={`text-xs ${muted}`} data-testid="check-readonly">
              {isStarter(check)
                ? "Built in: read only. Use it on any step as it is, or Duplicate it to change it."
                : check.source === "package"
                  ? "From a package: read only. Use it on any step as it is, or Duplicate it to change it."
                  : "Built in: read only. Use it on any step and fill in its inputs there, or Duplicate it to change it."}
            </span>
          )}
        </div>
        {onDuplicate && !draft ? (
          // Any check, a package's or a built-in too: a copy of yours
          // (John, 2026-12-20).
          // The same quick icon as the bot window's Duplicate.
          <ButtonIcon3
            icon="clone"
            variant="outline"
            ariaLabel={`Duplicate ${check.name}`}
            tooltip="Duplicate"
            onClick={() => onDuplicate(check)}
          />
        ) : null}
        {mine ? (
          <EditMenu
            items={[
              { label: "Change with AI…", onClick: onChangeWithAi },
              { label: "Edit it yourself", onClick: onEditYourself },
            ]}
          />
        ) : (
          <Button2
            size="sm"
            title="Edit"
            disabled
            tooltip={locked.edit}
            ariaLabel={`Edit: ${locked.edit}`}
          />
        )}
        <ButtonIcon3
          icon="trash"
          variant="outline"
          ariaLabel="Delete check"
          tooltip={mine ? "Delete check" : locked.trash}
          disabled={!mine}
          onClick={() => (mine ? onDelete(check) : null)}
        />
      </div>
      {remixLine(check) ? (
        <div className="pb-3" data-testid="check-remix">
          <span className={`text-xs ${muted}`}>{remixLine(check)}</span>
        </div>
      ) : null}
      {came ? (
        <div className="pb-3" data-testid="check-came">
          <AlertBanner variant="info" quiet animate={false} message={came} />
        </div>
      ) : null}
      {status ? (
        <span className={`text-xs pb-2 ${muted}`} role="status">
          {status}
        </span>
      ) : null}
      <DetailSection
        title="What it checks"
        heading
        help={check.made || null}
        testId="check-what"
      >
        {draft ? (
          <TextArea
            ariaLabel="What it checks"
            rows={2}
            value={draft.what}
            onChange={(v) => onDraft({ ...draft, what: v })}
          />
        ) : (
          <span className="text-sm">{whatOf(x) || "—"}</span>
        )}
      </DetailSection>
      <DetailSection
        title="How it runs"
        heading
        help={
          x.kind === "bot"
            ? "A bot judges the work each time; it costs AI on every job."
            : "Written once; Dash runs it the same way every time."
        }
        testId="check-how"
      >
        <KindLine check={check} />
        {draft ? (
          <RunsEditor draft={draft} onChange={onDraft} />
        ) : (
          <Runs check={check} />
        )}
      </DetailSection>
      <DetailSection
        title="Inputs"
        heading
        help="Each step that uses it fills these in; these are the defaults."
        testId="check-inputs-section"
      >
        <Inputs check={check} />
      </DetailSection>
      <DetailSection title="Used in" heading testId="check-used-in">
        {usedRows.length ? (
          <div className="flex flex-col">
            {usedRows.map((r) => (
              <div
                key={r.key}
                data-testid="check-used-row"
                className="flex flex-row items-center gap-3 py-2 text-sm"
              >
                <span className="flex-1 min-w-0 truncate">{r.title}</span>
                <span className={`text-xs ${muted}`}>{r.note}</span>
                <Button3
                  size="sm"
                  title="Open"
                  ariaLabel={`Open ${r.title}`}
                  disabled={!r.workspace}
                  onClick={() => onOpenUse(r)}
                />
              </div>
            ))}
          </div>
        ) : (
          <span className={`text-sm ${muted}`}>
            Not in a workflow yet. Pick it on any workflow&apos;s check step.
          </span>
        )}
      </DetailSection>
      {check.pkg ? (
        <DetailSection
          title="Its package"
          heading
          testId="check-package"
          action={
            <span className="flex flex-row items-center gap-2">
              <Button2
                size="sm"
                title={ships ? "Updates with Dash" : "Up to date"}
                disabled
                tooltip={
                  ships
                    ? "A new Dash brings its new version"
                    : "No newer version in the registry"
                }
              />
              <Button2
                size="sm"
                title="Uninstall package…"
                disabled={ships}
                tooltip={
                  ships ? "Ships with Dash; it can't be uninstalled" : undefined
                }
                onClick={() => onUninstall(check)}
              />
            </span>
          }
        >
          <span className="text-sm">
            <span className="font-mono">{check.pkg.id}</span>
            <span className={`text-xs ${muted}`}>
              {`${check.pkg.version ? ` · v${check.pkg.version}` : ""} · ${check.pkg.where}${
                check.pkg.by ? ` · by ${check.pkg.by}` : ""
              }${check.came ? ` · came with ${check.came.workflow}` : ""}`}
            </span>
          </span>
          <div className="flex flex-col">
            {pkgRows.map((y) => (
              <div
                key={y.id}
                className="flex flex-row items-center gap-3 py-2 text-sm"
              >
                <span className="flex-1 min-w-0 truncate">{y.name}</span>
                <span className={`text-xs ${muted}`}>{usedText(y)}</span>
                {y.id === check.id ? (
                  <span className={`text-xs ${muted}`}>Open</span>
                ) : (
                  <Button3
                    size="sm"
                    title="Open"
                    ariaLabel={`Open ${y.name}`}
                    onClick={() => onPick(y.id)}
                  />
                )}
              </div>
            ))}
          </div>
        </DetailSection>
      ) : null}
    </div>
  );
};

export default CheckDetail;
