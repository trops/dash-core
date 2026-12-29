import React, { Fragment, useEffect, useRef, useState } from "react";
import {
  AlertBanner,
  Button2,
  ButtonIcon3,
  Caption,
  ListRow,
  SelectInput,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { AddWayDialog } from "../../Messages/AddWayDialog";
import { SettingsSection, SwitchRow } from "../AppSettingsPage";

/**
 * Settings › Notifications › All notifications (app-navigation NAV AC22):
 * where Dash reaches you, what it tells you, and when. Its edits are the
 * page's draft, one flat key each; a way is added at once, after its test
 * message went.
 */

const WHEN = [
  ["approval", "A bot needs my OK"],
  ["failed", "A job fails"],
  ["finished", "A job finishes"],
  ["budget", "A budget reaches 80%"],
];
const DAYS = [
  { value: "weekdays", label: "Weekdays" },
  { value: "every", label: "Every day" },
  { value: "weekends", label: "Weekends" },
];
const HOURS = ["on", "days", "from", "to"];
const gone = (id) => `gone:${id}`;
const answers = (id) => `replies:${id}`;

/** "09:00" → "9:00 AM". */
export const clock = (t) => {
  const [h, m] = String(t).split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "AM" : "PM"}`;
};
const times = (now) => {
  const all = [];
  for (let h = 0; h < 24; h++)
    for (const m of ["00", "30"])
      all.push(`${String(h).padStart(2, "0")}:${m}`);
  // One set some other way stays in the list.
  return [...new Set([...all, now])]
    .sort()
    .map((t) => ({ value: t, label: clock(t) }));
};

/** The message settings (messageWays.readSettings) as the draft's keys. */
export const flatMessages = ({ ways, defaultWay, when, hours }) => ({
  defaultWay,
  ...Object.fromEntries(WHEN.map(([k]) => [`when:${k}`, when[k]])),
  ...Object.fromEntries(HOURS.map((k) => [`hours:${k}`, hours[k]])),
  ...Object.fromEntries(
    ways.flatMap((w) => [
      [gone(w.id), false],
      [answers(w.id), !!w.replies],
    ]),
  ),
});

export const isMessageKey = (k) =>
  k === "defaultWay" || /^(when|hours|gone|replies):/.test(k);

/** The ways whose replies were turned on or off: [{ id, on }]. */
export const replyChanges = (changes) =>
  Object.keys(changes)
    .filter((k) => k.startsWith("replies:") && !changes[gone(k.slice(8))])
    .map((k) => ({ id: k.slice(8), on: changes[k] }));

/** What Save sends: each changed setting, whole. `ways`: those saved now. */
export function messagePatch(changes, value, ways) {
  const keys = Object.keys(changes);
  const has = (p) => keys.some((k) => k.startsWith(p));
  const group = (p, names) =>
    Object.fromEntries(names.map((n) => [n, value[`${p}:${n}`]]));
  return {
    ...(has("gone:") ? { ways: ways.filter((w) => !value[gone(w.id)]) } : {}),
    ...(has("defaultWay") ? { defaultWay: value.defaultWay } : {}),
    ...(has("when:")
      ? {
          when: group(
            "when",
            WHEN.map(([k]) => k),
          ),
        }
      : {}),
    ...(has("hours:") ? { hours: group("hours", HOURS) } : {}),
  };
}

const ONLY = { weekdays: ", weekdays only", weekends: ", weekends only" };

const whoGets = (w) =>
  w.kind === "mac"
    ? "A notification on this computer"
    : Object.values(w.to || {})
        .map((x) => x.value)
        .join(" · ") || "To you";

/** What answering from a way does, and whose replies count (AC22a). */
const repliesSay = (w, on) => {
  if (on && w.replies && !w.replies.user)
    return `Almost on: Dash sent a message to ${whoGets(w)}. Reply "ok" to it, so Dash knows which ${w.connection} account is yours.`;
  const say =
    "Reply \"approved\" to Dash's message and the job carries on. Replies also answer a bot's questions.";
  return on && w.replies
    ? `${say} Only replies from ${w.replies.user.name} count.`
    : say;
};

/**
 * @param {object} settings  messageWays.readSettings, as saved
 * @param {object} draft     the page's useDraft
 * @param {() => void} onAdded  a way was added: read what's saved again
 */
export function AllNotifications({ settings, draft, onAdded }) {
  const { muted, strong } = useConfigTokens();
  const [adding, setAdding] = useState(false);
  const v = draft.value;
  // The hours open at the page's end, where Save's bar comes up too.
  const shown = useRef(null);
  const hoursOn = v["hours:on"];
  useEffect(() => {
    if (!hoursOn) return undefined;
    const t = setTimeout(() => {
      const el = shown.current;
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }, 100);
    return () => clearTimeout(t);
  }, [hoursOn]);
  const ways = settings.ways.filter((w) => !v[gone(w.id)]);
  const failing = ways.filter((w) => settings.problems[w.id]);
  const remove = (w) => {
    draft.set(gone(w.id), true);
    if (v.defaultWay === w.id) draft.set("defaultWay", "mac");
  };
  return (
    <>
      <div className="flex flex-col gap-0.5 pb-4">
        <h1 className={`text-xl font-semibold ${strong}`}>All notifications</h1>
        <span className={`text-sm ${muted}`}>
          Everything Dash tells you, and where. For every workflow and widget.
        </span>
      </div>
      {failing.map((w) => (
        <div key={w.id} className="pb-3">
          <AlertBanner
            variant="warning"
            quiet
            animate={false}
            title={`${w.name} didn't take the last message.`}
          >
            <span className="text-xs">
              It showed on this Mac instead. Check it in Settings › Connections,
              or make another way your default. It said:{" "}
              {settings.problems[w.id].error}
            </span>
          </AlertBanner>
        </div>
      ))}
      <SettingsSection
        title="Where Dash reaches you"
        action={
          <Button2
            title="+ Add a way"
            size="sm"
            onClick={() => setAdding(true)}
          />
        }
      >
        <div className="flex flex-col" data-testid="message-ways">
          {ways.map((w) => (
            <Fragment key={w.id}>
              <ListRow
                icon={w.kind === "mac" ? "desktop" : "envelope"}
                title={w.name}
                meta={whoGets(w)}
                testId={`message-way-${w.id}`}
                control={
                  <span className="flex items-center gap-2 pr-2">
                    {v.defaultWay === w.id ? (
                      <StatusBadge
                        dot={false}
                        state="neutral"
                        label="Default"
                      />
                    ) : (
                      <Button2
                        title="Make default"
                        ariaLabel={`Make ${w.name} the default`}
                        size="sm"
                        onClick={() => draft.set("defaultWay", w.id)}
                      />
                    )}
                    {w.kind === "mac" ? null : (
                      <ButtonIcon3
                        icon="xmark"
                        size="sm"
                        ariaLabel={`Remove ${w.name}`}
                        onClick={() => remove(w)}
                      />
                    )}
                  </span>
                }
              />
              {w.kind === "mac" ? null : (
                <div className="pl-9" data-testid={`message-replies-${w.id}`}>
                  <SwitchRow
                    label={`Approve by replying in ${w.connection}`}
                    description={repliesSay(w, v[answers(w.id)])}
                    checked={v[answers(w.id)]}
                    onChange={(on) => draft.set(answers(w.id), on)}
                  />
                </div>
              )}
            </Fragment>
          ))}
          {ways.length < settings.ways.length ? (
            <Caption className="px-4 py-2">
              Steps that sent there go back to your default.
            </Caption>
          ) : null}
        </div>
      </SettingsSection>
      <SettingsSection title="Tell me when">
        <div className="flex flex-col">
          {WHEN.map(([k, label]) => (
            <SwitchRow
              key={k}
              label={label}
              checked={v[`when:${k}`]}
              onChange={(on) => draft.set(`when:${k}`, on)}
            />
          ))}
        </div>
      </SettingsSection>
      <SettingsSection title="When to send">
        <div className="flex flex-col">
          <SwitchRow
            label="Notifications enabled"
            description="The master switch for all notifications."
            checked={v.globalEnabled}
            onChange={(on) => draft.set("globalEnabled", on)}
          />
          <SwitchRow
            label="Do Not Disturb"
            description="Silences every notification for now."
            checked={v.doNotDisturb}
            onChange={(on) => draft.set("doNotDisturb", on)}
          />
          <SwitchRow
            label="Only during set hours"
            description={
              v["hours:on"]
                ? `Anything outside them waits, then comes as one message at ${clock(v["hours:from"])}${ONLY[v["hours:days"]] || ""}. Requests for your OK wait too.`
                : "Off: notifications come at any time."
            }
            checked={v["hours:on"]}
            onChange={(on) => draft.set("hours:on", on)}
          />
          {v["hours:on"] ? (
            <div
              ref={shown}
              className="flex flex-wrap items-center gap-2 px-4 pb-4"
              role="group"
              aria-label="Set hours"
            >
              <SelectInput
                size="sm"
                ariaLabel="Days"
                value={v["hours:days"]}
                options={DAYS}
                onChange={(x) => draft.set("hours:days", x)}
              />
              <Caption>from</Caption>
              <SelectInput
                size="sm"
                ariaLabel="From"
                value={v["hours:from"]}
                options={times(v["hours:from"])}
                onChange={(x) => draft.set("hours:from", x)}
              />
              <Caption>to</Caption>
              <SelectInput
                size="sm"
                ariaLabel="To"
                value={v["hours:to"]}
                options={times(v["hours:to"])}
                onChange={(x) => draft.set("hours:to", x)}
              />
            </div>
          ) : null}
        </div>
      </SettingsSection>
      {adding ? (
        <AddWayDialog
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            onAdded();
          }}
        />
      ) : null}
    </>
  );
}

export default AllNotifications;
