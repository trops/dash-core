import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Caption,
  ConfirmationModal,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { ManageLayout } from "./ManageLayout";
import { SettingsSaveBar } from "../Settings/SettingsSaveBar";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";
import { openCreate } from "../../utils/openCreate";
import { CheckDetail } from "../Checks/CheckDetail";
import {
  CheckIcon,
  checkLibraryApi,
  useCheckLibrary,
} from "../Checks/CheckParts";
import {
  deleteMessage,
  duplicateOf,
  filterChecks,
  groupChecks,
  rowMeta,
  uninstallMessage,
  usedRows,
  usedText,
} from "../Checks/checkLibraryView";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const SAVE_NOTE = "Workflows use a saved change from their next job.";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const editable = (x) => ({
  id: x.id,
  name: x.name,
  what: x.what || "",
  kind: x.kind,
  check: JSON.parse(JSON.stringify(x.check || {})),
  inputs: x.inputs || [],
  ...(x.made ? { made: x.made } : {}),
  ...(x.came ? { came: x.came } : {}),
  ...(x.remixedFrom ? { remixedFrom: x.remixedFrom } : {}),
});

/** "+ New check": Create at Making a check, on its ways (mark 92). */
export function newCheck(extra = {}) {
  openCreate({ making: { kind: "check", from: "settings", ...extra } });
}

/**
 * ChecksPage — Settings › What you build › Workflow checks (bot-checks
 * PRD CHK-007, DASH-350, screen map marks 90–92, 97): a 272px list with
 * search and three groups (Your checks, From packages, Built in), each
 * with a count, beside one check's flat detail (CheckDetail). + New check
 * opens Create; there's no form here. Edit it yourself edits in place and
 * saves with the Settings window's one Save / Discard; leaving unsaved
 * edits asks first.
 */
export const ChecksPage = ({ workspaces = [], onOpenBotsView = null }) => {
  const { muted } = useConfigTokens();
  const { checks, loaded, reload } = useCheckLibrary();
  const [bots, setBots] = useState([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [ask, setAsk] = useState(null);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const b = botsApi();
    if (!b || !b.list) return undefined;
    let gone = false;
    const load = () =>
      Promise.resolve(b.list())
        .then((l) => {
          if (!gone) setBots(Array.isArray(l) ? l : []);
        })
        .catch(() => {});
    load();
    const id =
      typeof b.onListChanged === "function" ? b.onListChanged(load) : null;
    return () => {
      gone = true;
      if (id && typeof b.removeListener === "function") b.removeListener(id);
    };
  }, [checks]);

  const shown = useMemo(() => filterChecks(checks, query), [checks, query]);
  const groups = useMemo(() => groupChecks(shown), [shown]);
  const mine = checks.filter((x) => x.source === "yours");
  // Nothing of yours and nothing picked: the empty state (AC6).
  const current =
    checks.find((x) => x.id === selected) ||
    (mine.length ? shown.find((x) => x.source === "yours") || null : null);
  const base = current && draft ? editable(current) : null;
  const dirty = !!(draft && base && !same(draft, base));
  useSettingsDirty(dirty);

  const guard = (fn) => {
    if (!dirty) {
      fn();
      return;
    }
    setAsk({
      title: "Discard unsaved changes?",
      message: "Your changes to this check haven't been saved.",
      confirmLabel: "Discard",
      onConfirm: () => {
        setAsk(null);
        setDraft(null);
        fn();
      },
    });
  };
  const pick = (id) =>
    guard(() => {
      setSelected(id);
      setDraft(null);
      setStatus(null);
    });

  const rowsOf = (x) => usedRows(x, bots, workspaces);
  const pkgRows =
    current && current.pkg
      ? checks.filter((y) => y.pkg && y.pkg.id === current.pkg.id)
      : [];

  const save = async () => {
    const api = checkLibraryApi();
    if (!api || !draft) return;
    setSaving(true);
    try {
      const r = await api.save(draft);
      if (r && r.error) {
        setStatus(r.error);
        return;
      }
      setDraft(null);
      setStatus("Saved.");
      await reload();
    } finally {
      setSaving(false);
    }
  };

  // Duplicate (John, 2026-12-20): the copy is a new check of yours, picked
  // and opened in Edit it yourself.
  const duplicate = (x) =>
    guard(async () => {
      const api = checkLibraryApi();
      if (!api) return;
      setSaving(true);
      try {
        const r = await api.save(duplicateOf(x));
        if (!r || r.error || !r.check) {
          setStatus((r && r.error) || "It couldn't be duplicated.");
          return;
        }
        await reload();
        setSelected(r.check.id);
        setDraft(editable(r.check));
        setStatus(`Duplicated ${x.name}.`);
      } finally {
        setSaving(false);
      }
    });

  const askDelete = (x) => {
    const rows = rowsOf(x);
    setAsk({
      title: `Delete "${x.name}"?`,
      message: deleteMessage(x, rows),
      confirmLabel: "Delete",
      onConfirm: async () => {
        setAsk(null);
        const api = checkLibraryApi();
        if (!api) return;
        const r = await api.remove(x.id);
        if (r && r.error) {
          setStatus(r.error);
          return;
        }
        setDraft(null);
        setSelected(null);
        setStatus(`Deleted ${x.name}.`);
        await reload();
      },
    });
  };
  const askUninstall = (x) => {
    const rows = checks.filter((y) => y.pkg && y.pkg.id === x.pkg.id);
    const usedBy = rows.flatMap((y) => rowsOf(y));
    setAsk({
      title: `Uninstall ${x.pkg.id}?`,
      message: uninstallMessage(x.pkg.id, rows, usedBy),
      confirmLabel: "Uninstall",
      onConfirm: async () => {
        setAsk(null);
        const api = checkLibraryApi();
        if (!api) return;
        const r = await api.uninstallPackage(x.pkg.id);
        if (r && r.error) {
          setStatus(r.error);
          return;
        }
        setSelected(null);
        setStatus(`Uninstalled ${x.pkg.id}.`);
        await reload();
      },
    });
  };

  const newButton = (
    <Button size="sm" onClick={() => guard(() => newCheck())}>
      <span className="flex flex-row items-center gap-1.5">
        <FontAwesomeIcon icon="plus" />
        New check
      </span>
    </Button>
  );

  const list = (
    <>
      {groups.map((g) => (
        <div
          key={g.key}
          className="flex flex-col gap-px mb-2"
          data-testid="check-group-items"
        >
          <div
            className={`flex flex-row items-center gap-2 px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
          >
            <span data-testid="check-group" className="flex-1 truncate">
              {g.label}
            </span>
            <span className="font-medium tracking-normal">
              {g.items.length}
            </span>
          </div>
          {g.items.map((x) => (
            <ListRow
              key={x.id}
              size="sm"
              icon={<CheckIcon />}
              title={x.name}
              meta={rowMeta(x)}
              ariaLabel={x.name}
              selected={!!current && x.id === current.id}
              onClick={() => pick(x.id)}
              control={
                <span className={`text-xs whitespace-nowrap pr-2 ${muted}`}>
                  {usedText(x)}
                </span>
              }
            />
          ))}
          {!g.items.length && loaded ? (
            <span className={`text-xs px-2 pb-1 ${muted}`}>
              {query.trim()
                ? "None match."
                : g.key === "yours"
                  ? "None yet. + New check makes one from your words."
                  : "None installed."}
            </span>
          ) : null}
        </div>
      ))}
    </>
  );

  const detail = current ? (
    <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
      <CheckDetail
        key={current.id}
        check={current}
        draft={draft}
        usedRows={rowsOf(current)}
        pkgRows={pkgRows}
        status={status}
        onChangeWithAi={() =>
          guard(() =>
            newCheck({
              change: { id: current.id, name: current.name },
              way: "describe",
            }),
          )
        }
        onEditYourself={() => setDraft(editable(current))}
        onDuplicate={duplicate}
        onDraft={setDraft}
        onDelete={askDelete}
        onOpenUse={(r) =>
          guard(
            () => r.workspace && onOpenBotsView && onOpenBotsView(r.workspace),
          )
        }
        onPick={pick}
        onUninstall={askUninstall}
      />
    </div>
  ) : (
    <div
      className="flex flex-col items-start gap-3 px-7 pt-6"
      style={{ maxWidth: 560 }}
      data-testid="checks-empty"
    >
      <CheckIcon large />
      <h2 className="text-lg font-semibold">No checks of yours yet</h2>
      <span className="text-sm">
        A check makes sure a step&apos;s work is right before the job goes on:
        &quot;the ticket has a size&quot;, &quot;lint passes&quot;, &quot;the
        summary is under five lines&quot;. Keep checks here, then pick one on
        any workflow&apos;s check step.
      </span>
      <Caption>
        Describe one in your own words and AI writes it once. You read it before
        it&apos;s saved, and it runs without AI, unless you ask a bot to judge
        each time. The checks from packages and the built-in ones on the left
        are ready to use now.
      </Caption>
      {newButton}
    </div>
  );

  return (
    <ManageLayout
      layout="columns"
      testId="checks-page"
      heading="Workflow checks"
      headingAction={newButton}
      toolbar={
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search checks"
          ariaLabel="Search checks"
        />
      }
      listLabel="Workflow checks"
      detailLabel="Check"
      detailTestId="check-detail-pane"
      detailFlush
      list={list}
      detail={
        <div className="flex flex-col flex-1 min-h-0">
          {detail}
          <SettingsSaveBar
            note={SAVE_NOTE}
            dirty={dirty}
            saving={saving}
            onSave={save}
            onDiscard={() => setDraft(null)}
            // Edit opened, nothing changed: Discard still leaves the edit
            // (John, 2026-12-20).
            canDiscard={!!draft}
            testId="check-save-bar"
            statusTestId="check-changes"
          />
        </div>
      }
    >
      {ask ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setAsk(null)}
          title={ask.title}
          message={ask.message}
          confirmLabel={ask.confirmLabel}
          variant="danger"
          onConfirm={ask.onConfirm}
          onCancel={() => setAsk(null)}
        />
      ) : null}
    </ManageLayout>
  );
};

export default ChecksPage;
