import React, { useContext, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  Checkbox,
  InputText,
  Modal,
  SegmentedControl,
  SettingsModal,
  SelectInput,
  StatusBadge,
  ThemeContext,
  useDashTokens,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { ComponentManager } from "../../../ComponentManager";
import { BOT_WIDGET_CONFIGS } from "../../../Widgets/Bots";
import { WidgetPreview } from "../../AppPages/WidgetPreview";
import { widgetTitle } from "../../Navigation/WidgetSidebar";
import { ADD_WINDOW_HEIGHT, ADD_WINDOW_WIDTH } from "./AddGallery";
import {
  defaultCell,
  listenSuggestion,
  liveTitle,
  settingFields,
  sizeOptions,
  slotMap,
  startSettings,
} from "./addFlows";

const DASH_IDS = new Set(BOT_WIDGET_CONFIGS.map((c) => c.id));
// A select with this many choices or fewer shows them as one row of
// buttons (the board's "Show"); more is a dropdown.
const MAX_INLINE_CHOICES = 4;

/** One of its settings, as the board draws it: a label over its control. */
const SettingField = ({ field, value, onChange }) => {
  const t = useDashTokens();
  let control;
  if (field.type === "boolean") {
    return (
      <Checkbox
        label={field.label}
        checked={!!value}
        onChange={(v) => onChange(!!v)}
      />
    );
  }
  if (field.type === "select" && field.options.length <= MAX_INLINE_CHOICES) {
    control = (
      <SegmentedControl
        ariaLabel={field.label}
        value={value == null ? null : value}
        onChange={onChange}
        options={field.options.map((o) => ({
          value: o.value,
          label: o.displayName,
        }))}
      />
    );
  } else if (field.type === "select") {
    control = (
      <SelectInput
        ariaLabel={field.label}
        value={value == null ? "" : value}
        onChange={(v) => onChange(v && v.target ? v.target.value : v)}
        options={field.options.map((o) => ({
          value: o.value,
          label: o.displayName,
        }))}
      />
    );
  } else {
    control = (
      <InputText
        ariaLabel={field.label}
        type={field.type === "number" ? "number" : "text"}
        value={value == null ? "" : String(value)}
        onChange={(v) => {
          const raw = v && v.target ? v.target.value : v;
          onChange(field.type === "number" && raw !== "" ? Number(raw) : raw);
        }}
      />
    );
  }
  return (
    <div className="flex flex-col gap-1.5" data-testid="add-configure-field">
      <span className={`text-sm font-medium ${t.text}`}>{field.label}</span>
      <div>{control}</div>
    </div>
  );
};

/**
 * AddConfigure — Try with your data, then place it (DASH-315, the
 * AddConfigure board): ← All widgets, the widget's name and the steps (1
 * Choose › 2 Try with your data › 3 Place). Left: the widget running with
 * your data (its name and picked choices, Live while it runs), its
 * settings, and "Listen to <widget>?" when one on the dashboard sends what
 * it takes. Right: 3 · Where it goes (the dashboard's cells; pick an empty
 * one), Size (the empty cells it can span) and Add to <dashboard>.
 *
 * @param {object} dashboard
 * @param {object} page  the shown page as a workspace ({ ...dashboard,
 *   layout })
 * @param {{ widgetKey, cell?, settings? }} request
 * @param {(o) => void} onAdd  { widgetKey, config, cell, cols, rows,
 *   settings, listen } — the caller places and saves it
 * @param {() => void} onBack  All widgets
 * @param {() => void} onClose
 * @param {(type) => void} onConnect
 */
export const AddConfigure = ({
  dashboard,
  page,
  request,
  onAdd,
  onBack,
  onClose,
  onConnect = null,
}) => {
  const t = useDashTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const app = useContext(AppContext) || {};
  const key = request.widgetKey;
  const config = useMemo(() => ComponentManager.config(key) || {}, [key]);
  const name = widgetTitle(key, config);
  const dashName = (dashboard && dashboard.name) || "the dashboard";
  const fields = useMemo(() => settingFields(config), [config]);
  const [settings, setSettings] = useState(() =>
    startSettings(config, request.settings || {}),
  );
  const [state, setState] = useState("idle");
  const [cell, setCell] = useState(() =>
    defaultCell(page, request.cell ? request.cell.cellNumber : null),
  );
  const sizes = sizeOptions(page, cell);
  const [size, setSize] = useState("1x1");
  const picked = sizes.find((s) => s.value === size) || sizes[0];
  const slots = slotMap(page, cell, name);
  const suggestion = useMemo(
    () => listenSuggestion(page, config),
    [page, config],
  );
  // null: not decided · true: Listen · false: Not now.
  const [listen, setListen] = useState(null);
  const builtIn = DASH_IDS.has(key);
  const previewWidget = {
    name: key,
    packageId: config._sourcePackage || config.packageId || null,
    componentNames: [key],
    providers: config.providers || [],
    source: builtIn ? "builtin" : undefined,
  };
  const set = (k) => (v) => setSettings((cur) => ({ ...cur, [k]: v }));
  const step = (n, label, on) =>
    on ? (
      <b className={t.text}>{`${n} ${label}`}</b>
    ) : (
      <span>{`${n} ${label}`}</span>
    );

  return (
    <Modal
      isOpen
      setIsOpen={(open) => {
        if (!open) onClose();
      }}
      width={ADD_WINDOW_WIDTH}
      height={ADD_WINDOW_HEIGHT}
    >
      <div
        className="flex flex-col h-full w-full min-h-0"
        role="dialog"
        aria-label={`Add ${name}`}
        data-testid="add-configure"
      >
        <SettingsModal inline>
          <div
            className={`flex flex-row flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b ${t.hairline}`}
          >
            <div className="flex flex-row items-center gap-3.5 min-w-0">
              <Button3 title="← All widgets" onClick={onBack} />
              <h2 className={`dr-heading text-lg font-semibold ${t.text}`}>
                {name}
              </h2>
            </div>
            <div
              className={`flex flex-row items-center gap-1.5 text-xs ${t.muted}`}
              aria-label="Steps"
            >
              {step(1, "Choose", false)}
              <span aria-hidden="true">›</span>
              {step(2, "Try with your data", true)}
              <span aria-hidden="true">›</span>
              {step(3, "Place", false)}
            </div>
          </div>
          <div className="flex flex-row flex-1 min-h-0">
            <section className="flex-1 min-w-0 box-border flex flex-col gap-3.5 px-5 py-5 overflow-y-auto">
              <div
                className={`flex flex-col gap-2 rounded-xl border-2 px-4 py-3.5 ${
                  currentTheme["border-primary-medium"] || ""
                } ${t.surface}`}
                data-testid="add-configure-live"
              >
                <div className="flex flex-row items-center justify-between gap-2">
                  <strong className={`text-sm ${t.text}`}>
                    {liveTitle(name, config, settings)}
                  </strong>
                  {state === "running" ? (
                    <StatusBadge
                      dot={false}
                      size="sm"
                      state="success"
                      label="Live"
                    />
                  ) : null}
                </div>
                {builtIn ? (
                  <span className={`text-sm ${t.muted}`}>
                    {`It shows ${dashName}'s own jobs and bots once it's on the dashboard.`}
                  </span>
                ) : (
                  <WidgetPreview
                    widget={previewWidget}
                    appProviders={app.providers || {}}
                    getWidgetConfig={(k) => ComponentManager.config(k)}
                    settings={settings}
                    onState={setState}
                    onSetUpProvider={onConnect}
                  />
                )}
              </div>
              {fields.map((f) => (
                <SettingField
                  key={f.key}
                  field={f}
                  value={settings[f.key]}
                  onChange={set(f.key)}
                />
              ))}
              {suggestion && listen !== false ? (
                <Card
                  variant="outline"
                  padding="px-3 py-2.5"
                  rounded="rounded-xl"
                  className={t.accentSoft}
                  testId="add-configure-listen"
                >
                  <div className="flex flex-col gap-1.5">
                    <strong className={`text-sm ${t.text}`}>
                      {listen
                        ? `It will listen to ${suggestion.source.name}.`
                        : `Listen to ${suggestion.source.name}?`}
                    </strong>
                    <div className="flex flex-row items-center gap-2">
                      {listen ? null : (
                        <Button
                          size="sm"
                          title="Listen"
                          onClick={() => setListen(true)}
                        />
                      )}
                      <Button2
                        size="sm"
                        title="Not now"
                        onClick={() => setListen(false)}
                      />
                    </div>
                  </div>
                </Card>
              ) : null}
            </section>
            <aside
              className={`flex-shrink-0 box-border flex flex-col gap-4 p-5 border-l ${t.hairline} ${t.surface}`}
              aria-label="Where it goes"
              // The board's 340px column (no fixed-width class in the app's CSS).
              style={{ width: 340 }}
            >
              <h3 className={`dr-heading text-sm font-semibold ${t.text}`}>
                3 · Where it goes
              </h3>
              {slots.length ? (
                <div
                  className="grid grid-cols-3 gap-1.5"
                  data-testid="add-configure-map"
                >
                  {slots.map((s) => (
                    <button
                      key={s.cell}
                      type="button"
                      disabled={!s.empty}
                      aria-pressed={s.picked ? "true" : "false"}
                      className={`h-[46px] rounded-md text-[11px] text-center px-1 truncate ${
                        s.picked
                          ? `border-2 border-dashed ${currentTheme["border-primary-medium"] || ""} ${t.accentSoft} ${t.text}`
                          : `border ${t.hairline} ${t.well} ${t.muted} ${s.empty ? "cursor-pointer" : "cursor-default"}`
                      }`}
                      onClick={() => {
                        if (!s.empty) return;
                        setCell(s.cell);
                        setSize("1x1");
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {!cell ? (
                <span className={`text-xs ${t.muted}`}>
                  No empty spot: it goes on a new row.
                </span>
              ) : null}
              <SelectInput
                label="Size"
                value={picked.value}
                onChange={(v) => setSize(v && v.target ? v.target.value : v)}
                options={sizes.map((o) => ({ value: o.value, label: o.label }))}
              />
              <div className="mt-auto flex flex-col">
                <Button
                  block
                  title={`Add to ${dashName}`}
                  onClick={() =>
                    onAdd({
                      widgetKey: key,
                      config,
                      cell,
                      cols: picked.cols,
                      rows: picked.rows,
                      settings,
                      listen: listen === true ? suggestion : null,
                    })
                  }
                />
              </div>
            </aside>
          </div>
        </SettingsModal>
      </div>
    </Modal>
  );
};

export default AddConfigure;
