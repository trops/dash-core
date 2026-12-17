import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Card,
  ListRow,
  SearchInput,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { AppContext } from "../../Context/App/AppContext";
import { CreateDetail, RowSwatches } from "./CreateDetail";
import { CreateScreen } from "./CreateScreens";
import { duplicateTheme } from "../AppPages/themeSummary";
import { copyCandidates } from "../Bots/botCopy";
import { copyDashboardWithTeam } from "../../utils/dashboardTeamCopy";
import { scheduleLabel } from "./planChecklist";
import {
  botCopySections,
  dashboardCopySections,
  themeCopySections,
  themeSwatches,
} from "./createModel";

import { isOnTeam } from "../Bots/teamUtils";
/**
 * CreateCopy — Create's copy way (lead-workspace release 8, mark 72): a
 * list of yours, then what the copy holds, then Copy.
 */

// ---- Copy one of yours (mark 72) ------------------------------------------

/** The list to copy from: search, groups of rows, Copy on each. */
const CopyList = ({
  intro,
  searchLabel,
  query,
  onQuery,
  groups,
  onOpen,
  onCopy,
  note = null,
  empty,
  busy = null,
}) => {
  const { muted } = useConfigTokens();
  const shown = groups.filter((g) => g.items.length);
  return (
    <>
      <span className={`text-sm ${muted}`}>{intro}</span>
      <SearchInput
        value={query}
        onChange={onQuery}
        placeholder={searchLabel}
        ariaLabel={searchLabel}
      />
      {shown.length ? (
        <Card variant="outline" padding="p-2">
          {shown.map((g) => (
            <div key={g.label || "all"} className="flex flex-col gap-1">
              {g.label ? (
                <span className={`px-2 pt-2 text-xs ${muted}`}>{g.label}</span>
              ) : null}
              {g.items.map((it) => (
                <ListRow
                  key={it.id}
                  testId="create-copy-row"
                  title={it.title}
                  meta={it.meta}
                  icon={
                    it.swatches ? (
                      <RowSwatches swatches={it.swatches} />
                    ) : undefined
                  }
                  onClick={() => onOpen(it.id)}
                  control={
                    <Button2
                      size="sm"
                      title={busy === it.id ? "Copying…" : "Copy"}
                      ariaLabel={`Copy ${it.title}`}
                      disabled={!!busy}
                      onClick={() => onCopy(it.id)}
                    />
                  }
                />
              ))}
            </div>
          ))}
        </Card>
      ) : (
        <span className={`text-sm ${muted}`}>{empty}</span>
      )}
      {note ? <span className={`text-xs ${muted}`}>{note}</span> : null}
    </>
  );
};

/** A bot in the copy list: what it does, and when it runs. */
function botLine(b) {
  const what = String((b && b.instructions) || "")
    .replace(/\s+/g, " ")
    .trim();
  const short = what.length > 80 ? `${what.slice(0, 79)}…` : what;
  const cron = b && b.schedules && b.schedules[0] && b.schedules[0].cron;
  return [short, cron ? scheduleLabel(cron) : "when you run it"]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Copy one of yours: the list, then what the copy holds, then Copy. A
 * dashboard is saved as its own (dashboardCopy, through `onDuplicate`); a
 * theme is Duplicate's copy (themeSummary.duplicateTheme); a bot opens
 * the New bot form filled in (`onCopyBot`).
 */
export const CopyWay = ({
  kind,
  title,
  dashboards = [],
  bots = [],
  goesOn = null,
  onBack,
  onAskAi,
  onDuplicate = null,
  onCopyBot = null,
  onMade,
}) => {
  const status = useStatusTokens();
  const { dashApi, credentials } = useContext(AppContext) || {};
  const {
    rawThemes,
    themeKey: appThemeKey,
    changeThemesForApplication,
  } = useContext(ThemeContext) || {};
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);
  // A dashboard's workflow name, for its detail (Workflows).
  const [workflowName, setWorkflowName] = useState("");
  useEffect(() => {
    setWorkflowName("");
    const b = window.mainApi && window.mainApi.bots;
    if (kind !== "dashboard" || !open || !b || !b.getTeamSettings)
      return undefined;
    let gone = false;
    Promise.resolve(b.getTeamSettings(open))
      .then((t) => {
        if (!gone) setWorkflowName((t && t.workflowName) || "");
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [kind, open]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const q = query.trim().toLowerCase();

  const groups = useMemo(() => {
    if (kind === "bot") {
      return copyCandidates(bots, dashboards, query).map((g) => ({
        label: g.label,
        items: g.bots.map((b) => ({
          id: b.id,
          title: b.name,
          meta: botLine(b),
        })),
      }));
    }
    if (kind === "theme") {
      const list = Object.entries(rawThemes || {})
        .map(([key, t]) => ({ key, t, name: (t && t.name) || key }))
        .filter((x) => !q || x.name.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name));
      return [
        {
          label: "",
          items: list.map(({ key, t, name }) => {
            const on = dashboards.filter((d) => d && d.themeKey === key);
            return {
              id: key,
              title: name,
              meta:
                key === appThemeKey
                  ? "The app's theme"
                  : on.length
                    ? `On ${on.map((d) => d.name).join(", ")}`
                    : "",
              swatches: themeSwatches(t),
            };
          }),
        },
      ];
    }
    const bots1 = (d) => bots.filter((b) => b && isOnTeam(b, d.id)).length;
    return [
      {
        label: "",
        items: dashboards
          .filter((d) => d && d.id != null)
          .filter(
            (d) =>
              !q ||
              String(d.name || "")
                .toLowerCase()
                .includes(q),
          )
          .map((d) => ({
            id: String(d.id),
            title: d.name || "Dashboard",
            meta: bots1(d)
              ? `${bots1(d)} bot${bots1(d) === 1 ? "" : "s"}`
              : "No bots",
          })),
      },
    ];
  }, [kind, bots, dashboards, query, q, rawThemes, appThemeKey]);

  const copy = async (id) => {
    if (busy) return;
    setError(null);
    if (kind === "bot") {
      const bot = bots.find((b) => b && b.id === id);
      if (bot && onCopyBot) onCopyBot(bot);
      return;
    }
    if (kind === "theme") {
      const raw = (rawThemes && rawThemes[id]) || {};
      if (!dashApi || !credentials) return;
      const c = duplicateTheme(raw, id);
      setBusy(id);
      dashApi.saveTheme(
        credentials.appId,
        c.key,
        c.theme,
        (e, message) => {
          if (message && message.themes && changeThemesForApplication)
            changeThemesForApplication(message.themes);
          setBusy(null);
          onMade({ name: c.theme.name, installed: false });
        },
        (e, err) => {
          setBusy(null);
          setError(`Couldn't copy it: ${(err && err.message) || String(err)}.`);
        },
      );
      return;
    }
    const ws = dashboards.find((d) => d && String(d.id) === String(id));
    if (!ws || !onDuplicate) return;
    setBusy(id);
    // Its team comes too (mark 72): each bot copied onto the copy, the
    // workflow pointing at the copies; the dashboard saved after.
    let team = null;
    try {
      const b = window.mainApi && window.mainApi.bots;
      team =
        b && b.save
          ? await copyDashboardWithTeam(ws, {
              bots,
              save: b.save,
              getTeamValues: b.getTeamValues,
              setTeamValues: b.setTeamValues,
              getTeamSettings: b.getTeamSettings,
              setWorkflowName: b.setWorkflowName,
            })
          : null;
      const made = await onDuplicate(ws, team ? team.workspace : null);
      onMade({
        name: (made && made.name) || `${ws.name} (Copy)`,
        installed: false,
        workspace: made || null,
      });
    } catch (e) {
      // A dashboard that didn't save takes its copied bots with it.
      const b = window.mainApi && window.mainApi.bots;
      if (team && b && b.delete)
        for (const x of team.bots)
          await Promise.resolve(b.delete(x.id)).catch(() => {});
      setError(
        `${ws.name || "That dashboard"} couldn't be copied: ${(e && e.message) || "try again"}.`,
      );
    } finally {
      setBusy(null);
    }
  };

  const errorLine = error ? (
    <span className={`text-sm ${status.error.text}`} role="alert">
      {error}
    </span>
  ) : null;

  if (open) {
    let d = null;
    let name = "";
    if (kind === "bot") {
      const b = bots.find((x) => x && x.id === open) || {};
      name = b.name || "Bot";
      d = {
        desc: botLine(b),
        note: "The copy gets all of this. It's its own bot, on no dashboard until you put it on one.",
        sections: botCopySections(b, { dashboards }),
      };
    } else if (kind === "theme") {
      const raw = (rawThemes && rawThemes[open]) || {};
      name = raw.name || open;
      d = {
        note: "The copy gets all of this. It's its own theme; changing one never changes the other.",
        swatches: themeSwatches(raw),
        sections: themeCopySections(open, raw, { appThemeKey, dashboards }),
      };
    } else {
      const ws =
        dashboards.find((x) => x && String(x.id) === String(open)) || {};
      name = ws.name || "Dashboard";
      d = {
        desc: (ws.brief && ws.brief.goal) || "",
        note: "The copy gets all of this. It's its own dashboard; changing one never changes the other.",
        sections: dashboardCopySections(ws, {
          themes: rawThemes || {},
          bots,
          workflowName,
        }),
      };
    }
    return (
      <CreateScreen
        title={name}
        onBack={() => setOpen(null)}
        onAskAi={onAskAi}
        goesOn={goesOn}
        testId="create-copy-detail"
        footer={
          <Button
            size="sm"
            title={busy ? "Copying…" : "Copy"}
            ariaLabel={`Copy ${name}`}
            disabled={!!busy}
            onClick={() => copy(open)}
          />
        }
      >
        {errorLine}
        <CreateDetail detail={d} />
      </CreateScreen>
    );
  }

  const words = {
    bot: {
      intro:
        "Open one to see what's in it. The copy is its own bot — changing one never changes the other — and you can change anything before it's saved.",
      empty: "No bots to copy yet.",
      note: "Leads and the Dash team aren't listed — each dashboard has its own lead.",
    },
    theme: {
      intro:
        "Open one to see what's in it. The copy is its own theme; changing one never changes the other.",
      empty: "No themes to copy yet.",
    },
    dashboard: {
      intro:
        "Open one to see what's in it. The copy is its own dashboard; changing one never changes the other.",
      empty: "No dashboards to copy yet.",
    },
  }[kind];
  return (
    <CreateScreen
      title={title}
      onBack={onBack}
      onAskAi={onAskAi}
      goesOn={goesOn}
      testId={`create-copy-${kind}`}
    >
      {errorLine}
      <CopyList
        intro={words.intro}
        searchLabel={`Search your ${kind}s`}
        query={query}
        onQuery={setQuery}
        groups={groups}
        onOpen={setOpen}
        onCopy={copy}
        note={words.note || null}
        empty={words.empty}
        busy={busy}
      />
    </CreateScreen>
  );
};
