import React, { useContext, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  ConfirmationModal,
  ListRow,
  StatusBadge,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { AppContext } from "../../Context/App/AppContext";
import { Sections } from "./CreateDetail";
import { CreateScreen } from "./CreateScreens";
import { useWidgetInstall } from "../AppPages/useWidgetInstall";
import { cleanIpcError } from "../../utils/errorUtils";
import { dashboardPackageSections } from "./createModel";

/**
 * CreateFile — Create's file ways (lead-workspace release 8, mark 73): a
 * chosen file shows what it brings before Import.
 */

const api = () => (typeof window !== "undefined" && window.mainApi) || {};

// ---- A file (mark 73) -----------------------------------------------------

/** "my-day.zip" from a path. */
const baseName = (p) =>
  String(p || "")
    .split(/[\\/]/)
    .filter(Boolean)
    .pop() || "";

/**
 * A file way: choose it, see what it brings, then Import. A dashboard file
 * (selectDashboardFile → importDashboardConfig) and a skill folder
 * (skills.previewFolder → importFolder). A bot file and a widget package
 * have their own screens (BotFileWay in CreateWindow, WidgetFileWay).
 */
export const FileWay = ({
  kind,
  title,
  onBack,
  onAskAi,
  menuId = 1,
  onMade,
}) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const { credentials } = useContext(AppContext) || {};
  const [file, setFile] = useState(null); // { path, name, sections, problems, dashboardConfig?, skill? }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const choose = async () => {
    setError(null);
    const m = api();
    try {
      if (kind === "dashboard") {
        const dc = m.dashboardConfig;
        if (!dc || !dc.selectDashboardFile) return;
        const r = await dc.selectDashboardFile();
        if (!r || r.canceled) return;
        if (!r.success) {
          setError(
            `Couldn't read that file: ${r.error || "it isn't a dashboard ZIP"}.`,
          );
          return;
        }
        const cfg = r.dashboardConfig || {};
        setFile({
          path: r.filePath,
          name: baseName(r.filePath),
          dashboardConfig: cfg,
          desc: cfg.description || "",
          sections: dashboardPackageSections(cfg, {
            widgets: cfg.widgets || [],
            providers: cfg.providers || [],
          }),
          problems: [],
        });
        return;
      }
      // A skill folder.
      if (!m.dialog || !m.dialog.chooseFile) return;
      const dir = await m.dialog.chooseFile(false);
      if (!dir) return;
      const s = m.skills || {};
      const p = s.previewFolder ? await s.previewFolder(dir) : null;
      const sections = [];
      if (p && p.skill) {
        sections.push(["Name", [p.skill.name]]);
        if (p.skill.description)
          sections.push(["When to use it", [p.skill.description]]);
      }
      if (p && p.files && p.files.length) sections.push(["Files", p.files]);
      setFile({
        path: dir,
        name: `${baseName(dir)}/`,
        sections,
        problems: (p && p.problems) || [],
        skill: p && p.skill,
      });
    } catch (e) {
      setError(
        `Couldn't open it: ${cleanIpcError((e && e.message) || String(e))}.`,
      );
    }
  };
  const importIt = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    const m = api();
    try {
      if (kind === "dashboard") {
        const cfg = file.dashboardConfig || {};
        const r = await m.dashboardConfig.importDashboardConfig(
          credentials && credentials.appId,
          {
            filePath: file.path,
            name: String(
              cfg.name || (cfg.workspace && cfg.workspace.name) || "",
            ).trim(),
            menuId: (cfg.workspace && cfg.workspace.menuId) || menuId,
            themeKey: (cfg.workspace && cfg.workspace.themeKey) || null,
          },
        );
        if (!r || !r.success) {
          setError(
            `The dashboard wasn't imported: ${(r && r.error) || "no reason given"}.`,
          );
          return;
        }
        onMade({
          name: (r.workspace && r.workspace.name) || cfg.name || file.name,
          installed: true,
          workspace: r.workspace || null,
        });
        return;
      }
      const r = await m.skills.importFolder(file.path);
      if (r && r.problems) {
        setError(r.problems.join(" "));
        return;
      }
      onMade({
        name: (r && r.skill && r.skill.name) || file.name,
        installed: true,
      });
    } catch (e) {
      setError(
        `It wasn't imported: ${cleanIpcError((e && e.message) || String(e))}.`,
      );
    } finally {
      setBusy(false);
    }
  };
  const what =
    kind === "dashboard"
      ? "A dashboard file someone shared with you."
      : "A skill folder: its SKILL.md and anything it uses.";
  return (
    <CreateScreen
      title={title}
      onBack={onBack}
      onAskAi={onAskAi}
      testId={`create-file-${kind}`}
      footer={
        <Button
          size="sm"
          title={busy ? "Importing…" : "Import"}
          disabled={
            !file || busy || (file.problems && file.problems.length > 0)
          }
          onClick={importIt}
        />
      }
    >
      <span className={`text-sm ${muted}`}>{what}</span>
      {error ? (
        <span className={`text-sm ${status.error.text}`} role="alert">
          {error}
        </span>
      ) : null}
      {file ? (
        <>
          <Card variant="outline" padding="p-2">
            <ListRow
              title={file.name}
              meta={
                file.problems && file.problems.length
                  ? file.problems.join(" ")
                  : "Checked: ready to import"
              }
              control={
                <Button3 size="sm" title="Choose another…" onClick={choose} />
              }
            />
          </Card>
          {file.desc ? (
            <span className={`text-sm ${muted}`}>{file.desc}</span>
          ) : null}
          <Sections sections={file.sections} />
        </>
      ) : (
        <div>
          <Button2
            size="sm"
            title={kind === "skill" ? "Choose a folder…" : "Choose a file…"}
            onClick={choose}
          />
        </div>
      )}
    </CreateScreen>
  );
};

/**
 * A widget package from a .zip file or a folder: the install window's own
 * steps (useWidgetInstall), here — then Installation Complete (or Loaded)
 * and Done.
 */
export const WidgetFileWay = ({ title, onBack, onAskAi, onDone }) => {
  const { muted } = useConfigTokens();
  const install = useWidgetInstall(null);
  const p = install.progress;
  const done = p.open && p.complete;
  const loaded = p.action === "load";
  const ok = (p.widgets || []).filter((w) => w.status === "installed").length;
  return (
    <>
      <CreateScreen
        title={
          !p.open
            ? title
            : !done
              ? "Installing…"
              : loaded
                ? "Loaded"
                : "Installation Complete"
        }
        onBack={p.open && !done ? null : onBack}
        onAskAi={p.open ? null : onAskAi}
        testId="create-file-widget"
        footer={
          done ? <Button size="sm" title="Done" onClick={onDone} /> : null
        }
      >
        {!p.open ? (
          <>
            <span className={`text-sm ${muted}`}>
              A widget package: a .zip file or a folder.
            </span>
            <div className="flex flex-row gap-2">
              <Button2
                size="sm"
                title="From a .zip file…"
                onClick={install.installFromZip}
              />
              <Button2
                size="sm"
                title="From a folder…"
                onClick={install.loadFolder}
              />
            </div>
          </>
        ) : (
          <>
            {done ? (
              <Caption block>
                {`${loaded ? "Loaded" : "Installed"} ${ok} of ${(p.widgets || []).length}`}
              </Caption>
            ) : null}
            {(p.widgets || []).map((w, i) => (
              <ListRow
                key={`${w.packageName}-${i}`}
                title={w.displayName || w.packageName}
                meta={w.error || null}
                mono
                control={
                  <StatusBadge
                    dot={false}
                    size="xs"
                    state={
                      w.status === "installed"
                        ? "success"
                        : w.status === "failed"
                          ? "error"
                          : "info"
                    }
                  >
                    {w.status === "installed"
                      ? loaded
                        ? "Loaded"
                        : "Installed"
                      : w.status === "failed"
                        ? "Failed"
                        : "Installing…"}
                  </StatusBadge>
                }
              />
            ))}
            {(p.notes || []).map((n) => (
              <Caption key={n} block>
                {n}
              </Caption>
            ))}
          </>
        )}
      </CreateScreen>
      {install.replace ? (
        <ConfirmationModal
          isOpen
          setIsOpen={(open) => {
            if (!open) install.cancelReplace();
          }}
          title="Replace it?"
          message={`${install.replace.name} is already installed. Replace it with the one in this file? Its widgets on your dashboards will use the new code.`}
          confirmLabel="Replace"
          onConfirm={install.confirmReplace}
          onCancel={install.cancelReplace}
        />
      ) : null}
    </>
  );
};
