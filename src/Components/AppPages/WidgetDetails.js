import React, { useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  FontAwesomeIcon,
  SectionLabel,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { WidgetCodeModal } from "../Dashboard/WidgetCodeModal";
import { builtText, useWidgetSources } from "../Dashboard/useWidgetSources";
import { ComponentManager } from "../../ComponentManager";
import { resolveIcon } from "../../utils/resolveIcon";
import { getUserConfigurableProviders } from "../../utils/providerUtils";
import { normalizeUserConfig } from "../../utils/userConfigFields";
import { WidgetPreview } from "./WidgetPreview";
import { packageLabel, widgetTitle } from "./widgetSummary";
import { providerShort, providerStatus } from "./providerSummary";
import { DetailSection, OverflowMenu } from "./ManageLayout";

/**
 * WidgetDetails — the two details of Settings › Widgets (DASH-300, the
 * mockup): a package (its header with the one thing to do and the rest in
 * a ··· menu, then flat sections) and one widget (its preview, where it's
 * used and the settings it takes). Nothing here is edited in place.
 */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Registered widget config (userConfig defaults for the live preview).
const getWidgetConfig = (name) =>
  (name && ComponentManager.config && ComponentManager.config(name)) || null;

/**
 * A widget's title as Settings › Widgets' list shows it: its registered
 * display name ("Open tickets"), else widgetTitle.
 */
export const shownTitle = (widget) => {
  const config = getWidgetConfig(widget && widget.name);
  return (config && config.displayName) || widgetTitle(widget);
};

/** True when an installed package didn't pass its checks (Phase 1a-2). */
export const failedChecks = (pkg) =>
  !pkg.isBuiltIn && !pkg.isDraft && !!pkg.checks && pkg.checks.ok === false;

/** Where a widget is used, short: "On 2" / "Not used" (the mockup). */
export const usedText = (pkg, widget) => {
  const n = ((pkg.widgetUsage || {})[widget.name] || []).length;
  return n ? `On ${n}` : "Not used";
};

/** A package's name as the mockup writes it: its full id, in monospace. */
export const packageName = (pkg) =>
  pkg.isBuiltIn || pkg.isDraft ? packageLabel(pkg) : pkg.id;

export const openBuilder = (detail) =>
  window.dispatchEvent(
    detail
      ? new CustomEvent("dash:open-widget-builder", { detail })
      : new Event("dash:open-widget-builder"),
  );

/**
 * A widget's way to be changed: Change with AI (a Dash Lead conversation
 * about it, consolidation Phase 3P) or Edit the code yourself (the Widget
 * Builder by hand, lead-workspace 6c). "<package>/<component>": not on a
 * dashboard, so nothing is swapped or placed when it's done.
 */
const widgetEvent = (event, widget, pkg, extra = {}) => {
  const component =
    ((widget && widget.componentNames) || []).find(
      (n) => n && !String(n).startsWith("@"),
    ) ||
    (widget && widget.name);
  window.dispatchEvent(
    new CustomEvent(event, {
      detail: {
        widgetComponentName: component,
        sourcePackage: pkg.id,
        widgetId: `${pkg.id}/${component}`,
        ...extra,
      },
    }),
  );
};

/** The package mark: an outlined box. */
export const PackageIcon = ({ large = false }) => {
  const { hairline } = useConfigTokens();
  return (
    <span
      aria-hidden="true"
      className={`flex items-center justify-center flex-shrink-0 border ${hairline} ${
        large ? "h-10 w-10 rounded-lg" : "h-6 w-6 rounded-md"
      }`}
    >
      <FontAwesomeIcon icon="box" className={large ? "h-4 w-4" : "h-3 w-3"} />
    </span>
  );
};

/** A widget's mark: its icon in the accent colour on a soft accent square. */
export const WidgetIcon = ({ widget, large = false }) => {
  const { accent, accentSoft } = useDashTokens();
  return (
    <span
      aria-hidden="true"
      data-testid="widget-icon"
      className={`flex items-center justify-center flex-shrink-0 ${accentSoft} ${accent} ${
        large ? "h-10 w-10 rounded-lg" : "h-5 w-5 rounded"
      }`}
    >
      <FontAwesomeIcon
        icon={resolveIcon(widget && widget.icon)}
        className={large ? "h-4 w-4" : "h-2.5 w-2.5"}
      />
    </span>
  );
};

/**
 * A header's secondary actions (John's rule): one or two are icon buttons
 * with tooltips; three or more go in a ··· menu.
 */
const HeaderActions = ({ items }) => {
  if (items.length >= 3) return <OverflowMenu items={items} />;
  return items.map((b) => (
    <ButtonIcon3
      key={b.label}
      icon={b.icon}
      variant="outline"
      ariaLabel={b.label}
      tooltip={b.label}
      danger={!!b.danger}
      onClick={b.onClick}
    />
  ));
};

/**
 * A detail's header: its mark, kicker and name, then its actions. A
 * `kicker` that isn't a string (the widget's "Widget · from <package>"
 * with its package link) is shown as given.
 */
const DetailHeader = ({ icon, kicker, name, mono = false, children }) => (
  <div
    className="flex flex-row items-center gap-3 pb-4 min-w-0"
    data-testid="widgets-detail-header"
  >
    {icon}
    <div className="flex-1 min-w-0 flex flex-col">
      {typeof kicker === "string" ? <SectionLabel text={kicker} /> : kicker}
      <h1
        className={`text-xl font-semibold truncate ${mono ? "font-mono" : ""}`}
        title={name}
      >
        {name}
      </h1>
    </div>
    {children}
  </div>
);

/** A row of a flat list: a name, a muted note, an action. */
const Line = ({ name, note, noteClass, action, testId, first = false }) => {
  const { muted, hairline } = useConfigTokens();
  // A thin line between rows only: the section's own line is above them.
  return (
    <div
      data-testid={testId}
      className={`flex flex-row items-center gap-3 py-2 text-sm ${
        first ? "" : `border-t ${hairline}`
      }`}
    >
      <span className="flex-1 min-w-0 truncate">{name}</span>
      {note ? (
        <span className={`text-xs whitespace-nowrap ${noteClass || muted}`}>
          {note}
        </span>
      ) : null}
      {action}
    </div>
  );
};

/** Who built the code it runs (consolidation Phase 1a-2). */
const buildNote = (pkg) => {
  if (pkg.build !== "developer") return null;
  if (pkg.checks && pkg.checks.sourceChecked === false)
    return "Runs the code its developer packaged — it came without its source, so Dash couldn't check it.";
  if (pkg.checks && pkg.checks.rebuildError)
    return "Runs the code its developer packaged — Dash checked its source but couldn't build it here. Its developer can republish it so Dash can build it.";
  return "Runs the code its developer packaged — Dash checked the source that came with it.";
};

/** The providers its widgets need, each once, with its class. */
const neededProviders = (pkg) => {
  const out = [];
  for (const w of pkg.widgets || []) {
    for (const p of getUserConfigurableProviders(w.providers)) {
      if (p.type && !out.some((o) => o.type === p.type)) {
        out.push({ type: p.type, providerClass: p.providerClass || null });
      }
    }
  }
  return out;
};

/**
 * PackageDetail — a package: "Package · version · source" and its name;
 * the one thing to do (Update / Resume / Publish) as the main button, the
 * rest (View code, Open in Finder, Uninstall or Delete) in ···; then
 * Checks (every installed package: passed, or what to fix), About,
 * Widgets in it, Needs providers and Permissions. A package from the
 * registry always has its Update button: "Up to date", off, when there's
 * no newer version (DASH-345, 49).
 */
export const PackageDetail = ({
  pkg,
  appProviders = {},
  updateError,
  isUpdating,
  identity,
  onOpenWidget,
  onOpenProvider,
  onOpenPrivacySettings,
  onUpdate,
  onPublish,
  onRemove,
}) => {
  const { muted } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const first = pkg.widgets[0] || {};
  const installed = !pkg.isBuiltIn && !pkg.isDraft;
  // View code: the code it runs now (read when asked).
  const [codeOpen, setCodeOpen] = useState(false);
  const sources = useWidgetSources(codeOpen ? pkg.id : null, null);
  // The user's own package (their scope, or local AI-built): they can
  // publish it — always under their own username.
  const own = pkg.mine && !pkg.isBuiltIn;
  // A draft saved before its first build has nothing to publish yet.
  const unbuilt = pkg.isDraft && first.source === "draft";
  const signedIn = !!(identity && identity.signedIn);
  const published = own && identity ? identity.publishedVersion(pkg.id) : null;
  // From the registry (not the user's own, not from their folder): it
  // always shows Update.
  const fromRegistry =
    installed && !own && !pkg.loadedInPlace && !pkg.copiedFromFolder;

  const source = pkg.isBuiltIn
    ? "built-in"
    : pkg.isDraft
      ? "draft"
      : own
        ? !signedIn
          ? "yours"
          : published
            ? "yours · published"
            : "yours · not published"
        : pkg.loadedInPlace || pkg.copiedFromFolder
          ? "from a folder"
          : "installed";
  const kicker = [
    "Package",
    pkg.version ? `v${pkg.version}` : null,
    source,
    builtText(pkg.builtAt) || null,
  ]
    .filter(Boolean)
    .join(" · ");

  // What there is to do, most pressing first: the first is the main
  // button, the others join the ··· menu.
  const todo = [
    installed && pkg.update
      ? {
          label: isUpdating
            ? "Updating…"
            : `Update to v${pkg.update.latestVersion}`,
          icon: "arrow-up",
          disabled: !!isUpdating,
          onClick: () => onUpdate(pkg),
        }
      : fromRegistry
        ? {
            label: "Up to date",
            icon: "arrow-up",
            disabled: true,
            tooltip: "No newer version in the registry",
            onClick: () => {},
          }
        : null,
    pkg.isDraft
      ? {
          label: "Resume",
          icon: "play",
          disabled: !first.draftId,
          onClick: () => openBuilder({ resumeDraftId: first.draftId }),
        }
      : null,
    own && signedIn && !unbuilt
      ? {
          label: published ? "Publish new version…" : "Publish…",
          icon: "upload",
          onClick: () => onPublish(pkg),
        }
      : null,
  ].filter(Boolean);
  const main = todo[0] || null;
  const more = [
    installed
      ? { label: "View code", icon: "code", onClick: () => setCodeOpen(true) }
      : null,
    !pkg.isBuiltIn && first.path
      ? {
          label: "Open in Finder",
          icon: "folder-open",
          onClick: () => window.mainApi?.shell?.openPath(first.path),
        }
      : null,
    ...todo.slice(1),
    pkg.isBuiltIn
      ? null
      : {
          label: pkg.isDraft ? "Delete package…" : "Uninstall package…",
          icon: "trash",
          danger: true,
          onClick: () => onRemove(pkg),
        },
  ].filter(Boolean);

  const problems = (pkg.checks && pkg.checks.problems) || [];
  // The widget a problem names (its component, e.g. "Bar: line 3…"),
  // else the package's first.
  const failing =
    pkg.widgets.find((w) => {
      // Its component's last segment ("acme.chart.Bar" → "Bar").
      const short = String(
        (w.componentNames || []).find((n) => n && !String(n).startsWith("@")) ||
          w.name ||
          "",
      )
        .split(".")
        .pop();
      return short && problems.some((p) => String(p).includes(short));
    }) || first;
  const fixWithAi = () =>
    widgetEvent("dash:edit-widget-with-ai", failing, pkg, {
      error: `It didn't pass its checks:\n${problems.join("\n")}`,
    });
  const note = buildNote(pkg);
  const providers = neededProviders(pkg);
  const toneClass = (tone) =>
    tone === "warning"
      ? `${statusTokens.warning.text} font-semibold`
      : tone === "error"
        ? statusTokens.error.text
        : tone === "success"
          ? statusTokens.success.text
          : muted;

  return (
    <div className="flex flex-col" data-testid="package-detail">
      <DetailHeader
        icon={<PackageIcon large />}
        kicker={kicker}
        name={packageName(pkg)}
        mono={!pkg.isBuiltIn && !pkg.isDraft}
      >
        {main ? (
          <Button
            title={main.label}
            size="sm"
            disabled={main.disabled}
            tooltip={main.tooltip}
            onClick={main.onClick}
          />
        ) : null}
        <HeaderActions items={more} />
      </DetailHeader>
      {updateError && installed && pkg.update ? (
        <div className="pb-3">
          <AlertBanner variant="error" size="compact" message={updateError} />
        </div>
      ) : null}
      <WidgetCodeModal
        isOpen={codeOpen}
        onClose={() => setCodeOpen(false)}
        name={packageLabel(pkg)}
        sources={sources}
      />

      {/* Every installed package has Checks (49): passed, or what to fix. */}
      {installed ? (
        <DetailSection
          title="Checks"
          testId="package-checks"
          help={
            failedChecks(pkg) ? (
              <span className={statusTokens.warning.text}>
                Didn&apos;t pass its checks. It still works, but these need
                fixing:
              </span>
            ) : null
          }
        >
          {failedChecks(pkg) ? (
            <>
              <ul className="flex flex-col gap-0.5">
                {problems.map((p, i) => (
                  <li key={i} className="text-sm whitespace-pre-wrap">
                    {p}
                  </li>
                ))}
              </ul>
              <div>
                <Button2 title="Fix with AI" size="sm" onClick={fixWithAi} />
              </div>
            </>
          ) : (
            <span className="text-sm">Passed its checks.</span>
          )}
        </DetailSection>
      ) : null}

      <DetailSection title="About" testId="package-about">
        <span className="text-sm">
          {pkg.description || <span className={muted}>No description.</span>}
        </span>
        {installed && note ? (
          <span className={`text-xs ${muted}`}>{note}</span>
        ) : null}
        {installed &&
        pkg.build === "developer" &&
        pkg.checks &&
        pkg.checks.rebuildError ? (
          <span className={`text-xs whitespace-pre-wrap ${muted}`}>
            Why: {pkg.checks.rebuildError}
          </span>
        ) : null}
        {own && !unbuilt ? (
          <span className={`text-xs ${muted}`}>
            {!signedIn
              ? "Sign in to the registry to publish."
              : published
                ? `Published v${published} · installed v${pkg.version || "?"}`
                : "Not published yet"}
          </span>
        ) : null}
      </DetailSection>

      <DetailSection title="Widgets in it" testId="package-widgets">
        <div className="flex flex-col">
          {pkg.widgets.map((w, i) => (
            <Line
              key={w.name}
              first={!i}
              testId="package-widget"
              name={widgetTitle(w)}
              note={usedText(pkg, w)}
              action={
                <Button3
                  title="Open"
                  size="sm"
                  ariaLabel={`Open ${widgetTitle(w)}`}
                  onClick={() => onOpenWidget(pkg, w)}
                />
              }
            />
          ))}
        </div>
      </DetailSection>

      <DetailSection title="Needs connections" testId="needs-providers">
        {providers.length ? (
          <div className="flex flex-col">
            {providers.map(({ type, providerClass }, i) => {
              const found = Object.entries(appProviders || {}).find(
                ([, p]) => p && p.type === type,
              );
              const short = found
                ? providerShort(providerStatus(found[1]))
                : { text: "Not set up", tone: "warning" };
              return (
                <Line
                  key={type}
                  first={!i}
                  testId="needed-provider"
                  name={type}
                  note={short.text}
                  noteClass={toneClass(short.tone)}
                  action={
                    found ? (
                      onOpenProvider ? (
                        <Button3
                          title="Open"
                          size="sm"
                          ariaLabel={`Open ${found[0]}`}
                          onClick={() => onOpenProvider(found[0])}
                        />
                      ) : null
                    ) : (
                      <Button3
                        title="Set up"
                        size="sm"
                        ariaLabel={`Set up ${type}`}
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent(
                              "dash:open-settings-create-provider",
                              { detail: { type, providerClass } },
                            ),
                          )
                        }
                      />
                    )
                  }
                />
              );
            })}
          </div>
        ) : (
          <span className={`text-sm ${muted}`}>None</span>
        )}
      </DetailSection>

      {pkg.isBuiltIn ? null : (
        <DetailSection
          title="Permissions"
          testId="package-permissions"
          action={
            onOpenPrivacySettings ? (
              <Button3
                title="Manage in Permissions & approvals"
                size="sm"
                onClick={onOpenPrivacySettings}
              />
            ) : null
          }
        >
          <span className="text-sm">
            {providers.length
              ? `Reaches ${providers.map((p) => p.type).join(", ")} through ${
                  providers.length === 1 ? "its connection" : "its connections"
                }. What its widgets may use there is set in Permissions & approvals.`
              : "It doesn't use any connections."}
          </span>
        </DetailSection>
      )}
    </div>
  );
};

/**
 * WidgetDetail — one widget: "Widget · from <package>" (the package a link
 * that opens it, DASH-345, 47) and its name, with a ··· (Change with AI,
 * Edit the code yourself, Uninstall package…; John, 2026-12-26); then its live Preview, Used on (each
 * dashboard with Open) and the Settings it takes.
 */
export const WidgetDetail = ({
  pkg,
  widget,
  workspaces = [],
  appProviders = {},
  onOpenWorkspace,
  onOpenPackage = null,
  onRemove = null,
}) => {
  const { muted } = useConfigTokens();
  const usage = (pkg.widgetUsage || {})[widget.name] || [];
  const config = getWidgetConfig(widget.name);
  const settings = Object.entries(
    normalizeUserConfig((config && config.userConfig) || widget.userConfig),
  ).map(([key, f]) => (f && f.displayName) || key);
  // Anyone's widget can be changed — someone else's is saved as a new
  // widget. Built-ins ship with Dash; a draft resumes in the builder.
  const changeable = !pkg.isBuiltIn && !pkg.isDraft;
  return (
    <div className="flex flex-col" data-testid="widget-page">
      <DetailHeader
        icon={<WidgetIcon widget={widget} large />}
        kicker={
          onOpenPackage ? (
            <span
              className={`flex flex-row items-center gap-1 text-xs font-semibold ${muted}`}
            >
              Widget · from{" "}
              <button
                type="button"
                onClick={() => onOpenPackage(pkg)}
                aria-label={`Open the ${packageName(pkg)} package`}
                className="underline hover:underline"
              >
                {packageName(pkg)}
              </button>
            </span>
          ) : (
            `Widget · from ${packageName(pkg)}`
          )
        }
        name={shownTitle(widget)}
      >
        {changeable ? (
          <HeaderActions
            items={[
              {
                label: "Change with AI",
                icon: "wand-magic-sparkles",
                onClick: () =>
                  widgetEvent("dash:edit-widget-with-ai", widget, pkg),
              },
              {
                label: "Edit the code yourself",
                icon: "code",
                onClick: () =>
                  widgetEvent("dash:edit-widget-code", widget, pkg),
              },
              // Uninstall is package-level: the ask names every widget
              // that goes.
              onRemove
                ? {
                    label: "Uninstall package…",
                    icon: "trash",
                    danger: true,
                    onClick: () => onRemove(pkg, widget),
                  }
                : null,
            ].filter(Boolean)}
          />
        ) : null}
      </DetailHeader>
      {widget.description ? (
        <p className={`text-sm pb-4 ${muted}`}>{widget.description}</p>
      ) : null}

      <DetailSection title="Preview" testId="widget-preview-section" heading>
        <WidgetPreview
          // A fresh preview per widget: a running one never carries over
          // (and a server widget's Start preview is never skipped).
          key={`${widget.packageId || pkg.id}|${widget.name}`}
          widget={widget}
          appProviders={appProviders}
          getWidgetConfig={getWidgetConfig}
          // A provider create flow for the missing type (Providers page).
          onSetUpProvider={(type, providerClass) =>
            window.dispatchEvent(
              new CustomEvent("dash:open-settings-create-provider", {
                detail: { type, providerClass },
              }),
            )
          }
        />
      </DetailSection>

      <DetailSection title="Used on" testId="widget-used-on" heading>
        {usage.length ? (
          <div className="flex flex-col">
            {usage.map((u, i) => {
              const ws = workspaces.find((w) => w.id === u.workspaceId);
              return (
                <Line
                  key={u.workspaceId}
                  first={!i}
                  name={u.workspaceName}
                  note={u.count > 1 ? `${plural(u.count, "time")}` : null}
                  // Always there (the screen map); off when this
                  // dashboard can't be opened from here.
                  action={
                    <Button3
                      title="Open"
                      size="sm"
                      ariaLabel={`Open ${u.workspaceName}`}
                      disabled={!ws || !onOpenWorkspace}
                      tooltip={
                        ws && onOpenWorkspace
                          ? undefined
                          : "This dashboard can't be opened from here"
                      }
                      onClick={() =>
                        ws && onOpenWorkspace && onOpenWorkspace(ws)
                      }
                    />
                  }
                />
              );
            })}
          </div>
        ) : (
          <span className={`text-sm ${muted}`}>Not on a dashboard yet.</span>
        )}
      </DetailSection>

      <DetailSection
        title="Settings it takes"
        testId="widget-settings"
        heading
        help="Set per dashboard, in that dashboard's settings."
      >
        <span className="text-sm">
          {settings.length ? settings.join(", ") : "None"}
        </span>
      </DetailSection>
    </div>
  );
};
