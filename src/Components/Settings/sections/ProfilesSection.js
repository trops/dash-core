import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  ConfirmationModal,
  FontAwesomeIcon,
  InputText,
  ListRow,
  Tag3,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ManageLayout, OverflowMenu } from "../../AppPages/ManageLayout";
import { SettingsSection } from "../AppSettingsPage";
import {
  SaveProfileModal,
  savedNoticeText,
  savedWhenText,
  leftOutSummary,
  leftOutLines,
} from "./SaveProfileModal";
import { AccountProfilesModal } from "./AccountProfilesModal";
import { AutoSaveSetting } from "./AutoSaveSetting";
import { takeProfileIntent } from "./profileIntent";
import { LoadProfileModal } from "./LoadProfileModal";
import { LoadProfileV2Modal } from "./LoadProfileV2Modal";
import { ContentsGroup, SEARCH_AFTER } from "./ProfileContentsGroup";
import {
  SwitchingProfile,
  switchProfile,
} from "../../Navigation/SwitchingProfile";

// What a profile holds, in the order the detail pane shows it.
const KINDS = [
  { kind: "dashboards", title: "Dashboards", noun: "dashboard" },
  { kind: "bots", title: "Bots", noun: "bot" },
  { kind: "folders", title: "Folders", noun: "folder" },
  { kind: "themes", title: "Themes", noun: "theme" },
];

const profilesApi = () => window.mainApi?.profiles;

const plural = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Settings › Profiles (dash-profiles PRD, PR 3): the profiles on this
 * computer, which one is active, and what each holds. A list page on
 * ManageLayout's columns, the profile's sections flat (DASH-305). A profile is a list
 * of dashboards, bots, folders and themes — an item can be in several.
 */
export const ProfilesSection = ({ onReloadContents = null }) => {
  const appContext = useContext(AppContext);
  const appId = appContext?.credentials?.appId;
  const { muted } = useConfigTokens();

  const [profiles, setProfiles] = useState([]);
  const [activeId, setActiveId] = useState("default");
  const [selectedId, setSelectedId] = useState("default");
  const [contents, setContents] = useState(null);
  const [hasProfiles, setHasProfiles] = useState(false);
  const [error, setError] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  // "create" | "rename" | "duplicate" — the name form in the detail pane.
  const [nameForm, setNameForm] = useState(null);
  const [nameDraft, setNameDraft] = useState("");
  // { type: "delete" | "switch" | "untick", ... } — at most one confirm.
  const [confirm, setConfirm] = useState(null);
  // The profile being saved to a file, and the last save's result.
  const [saving, setSaving] = useState(null);
  // Where it's being saved: "file" or "account".
  const [saveTo, setSaveTo] = useState("file");
  // "Load from my account…" is open.
  const [accountOpen, setAccountOpen] = useState(false);
  // Saving over the account's newer copy (from the updates dialog).
  const [saveReplace, setSaveReplace] = useState(null);
  // What the updates dialog asked for (profileIntent.js), done once the
  // profiles are listed.
  const [intent, setIntent] = useState(() => takeProfileIntent());
  const [notice, setNotice] = useState(null);
  // What the last save left out, listed under "Show which" in that save's
  // notice (only while that notice shows).
  const [leftOut, setLeftOut] = useState(null);
  const [showLeftOut, setShowLeftOut] = useState(false);
  // What loading the picked file would do (the Load dialog is open).
  const [loadPreview, setLoadPreview] = useState(null);
  // A v2 profile (packages from the registry) has its own preview.
  const LoadModal =
    loadPreview && loadPreview.schemaVersion >= 2
      ? LoadProfileV2Modal
      : LoadProfileModal;

  const loadProfiles = useCallback(async () => {
    if (!appId || !profilesApi()) return;
    const res = await profilesApi().list(appId);
    if (!res || !res.success) {
      setError(res?.error || "Couldn't load profiles.");
      return;
    }
    setProfiles(res.profiles || []);
    setActiveId(res.activeProfileId);
  }, [appId]);

  const loadContents = useCallback(
    async (profileId) => {
      if (!appId || !profilesApi()) return;
      const res = await profilesApi().listContents(appId, profileId);
      if (!res || !res.success) {
        setError(res?.error || "Couldn't load what this profile holds.");
        return;
      }
      setContents(res.contents);
      setHasProfiles(!!res.hasProfiles);
    },
    [appId],
  );

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  // Already open when the updates dialog asks: take it now.
  useEffect(() => {
    const onAsk = () => {
      const next = takeProfileIntent();
      if (next) setIntent(next);
    };
    window.addEventListener("dash:open-profile-sync", onAsk);
    return () => window.removeEventListener("dash:open-profile-sync", onAsk);
  }, []);

  useEffect(() => {
    if (!intent || !profiles.length) return;
    const asked = intent;
    setIntent(null);
    if (asked.action === "pick") {
      setAccountOpen(true);
      return;
    }
    const p = profiles.find((x) => x.id === asked.profileId);
    if (!p) {
      setError("That profile isn't on this computer any more.");
      return;
    }
    setNameForm(null);
    setSelectedId(p.id);
    setNotice(null);
    if (asked.action === "save") {
      setSaveTo("account");
      setSaveReplace(asked.replaceRevision ?? null);
      setSaving(p);
    } else if (asked.accountId) {
      loadFromAccount(asked.accountId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent, profiles]);

  // The Load preview for a profile in the account (as "Load from my
  // account…" does after picking it).
  async function loadFromAccount(accountId) {
    setError(null);
    let res;
    try {
      res = await profilesApi()?.previewLoadFromAccount?.(appId, accountId);
    } catch (e) {
      res = { success: false, error: e?.message };
    }
    if (res && res.success) setLoadPreview(res);
    else
      setError(res?.error || "Couldn't load that profile from your account.");
  }

  useEffect(() => {
    if (selectedId) loadContents(selectedId);
  }, [selectedId, loadContents]);

  const selected = profiles.find((p) => p.id === selectedId) || null;
  const isActive = selected && selected.id === activeId;
  const isDefault = selected && selected.id === "default";

  function openNameForm(kind) {
    setError(null);
    setNameForm(kind);
    setNameDraft(
      kind === "rename"
        ? selected?.name || ""
        : kind === "duplicate"
          ? `${selected?.name || "Profile"} copy`
          : "",
    );
  }

  async function submitName() {
    const name = nameDraft.trim();
    if (!name) return;
    setError(null);
    let res;
    if (nameForm === "create") res = await profilesApi().create(appId, name);
    if (nameForm === "rename")
      res = await profilesApi().rename(appId, selectedId, name);
    if (nameForm === "duplicate")
      res = await profilesApi().duplicate(appId, selectedId, name);
    if (!res || !res.success) {
      setError(res?.error || "That didn't work.");
      return;
    }
    setNameForm(null);
    await loadProfiles();
    if (res.profile) setSelectedId(res.profile.id);
    else loadContents(selectedId);
  }

  const [switchingTo, setSwitchingTo] = useState(null);

  async function askSwitch() {
    let running = [];
    try {
      running = (await window.mainApi?.bots?.listRunning?.()) || [];
    } catch (_e) {
      running = [];
    }
    if (running.length) setConfirm({ type: "switch", running });
    else doSwitch();
  }

  async function doSwitch() {
    setConfirm(null);
    setSwitchingTo(selected?.name || "this profile");
    const res = await switchProfile(appId, selectedId);
    // On success the window reloads into the new profile.
    if (res.success) return;
    setSwitchingTo(null);
    setError(res.error || "Couldn't switch.");
  }

  async function doDelete() {
    const target = confirm?.profile;
    setConfirm(null);
    if (!target) return;
    const res = await profilesApi().delete(appId, target.id);
    if (!res || !res.success) {
      setError(res?.error || "Couldn't delete the profile.");
      return;
    }
    setSelectedId(activeId);
    loadProfiles();
  }

  function onToggle(kind) {
    return (item, checked) => {
      // Taking out the last profile that holds it: say so first.
      if (!checked && (!item.alsoIn || item.alsoIn.length === 0)) {
        setConfirm({ type: "untick", kind, item });
        return;
      }
      setMembership(kind, item, checked);
    };
  }

  async function setMembership(kind, item, include) {
    setConfirm(null);
    setError(null);
    setBusyKey(String(item.id));
    const res = await profilesApi().setMembership(
      appId,
      selectedId,
      kind,
      item.id,
      include,
    );
    setBusyKey(null);
    if (!res || !res.success) {
      setError(res?.error || "Couldn't change the profile.");
      return;
    }
    // A dashboard brings its folder, so it isn't "Uncategorized" there.
    if (include && kind === "dashboards" && item.menuId != null) {
      const folder = (contents?.folders || []).find(
        (f) => String(f.id) === String(item.menuId),
      );
      if (folder && !folder.inProfile) {
        await profilesApi().setMembership(
          appId,
          selectedId,
          "folders",
          folder.id,
          true,
        );
      }
    }
    await afterChange();
  }

  // Pick a .dashprofile (the system dialog) and preview loading it.
  async function openFileToLoad() {
    setError(null);
    setNotice(null);
    let res;
    try {
      res = await profilesApi()?.previewLoad?.(appId);
    } catch (e) {
      res = { success: false, error: e?.message };
    }
    if (!res || res.canceled) return;
    if (!res.success) {
      setError(res.error || "Couldn't open the file.");
      return;
    }
    setLoadPreview(res);
  }

  async function afterChange() {
    await loadContents(selectedId);
    loadProfiles();
    // The sidebar and lists show the active profile — refresh them.
    if (selectedId === activeId && onReloadContents) onReloadContents();
  }

  // 5: everything of one kind into this profile (adding never needs asking).
  async function tickAll(kind) {
    setError(null);
    const missing = (contents?.[kind] || []).filter((i) => !i.inProfile);
    setBusyKey("all");
    for (const item of missing) {
      const res = await profilesApi().setMembership(
        appId,
        selectedId,
        kind,
        item.id,
        true,
      );
      if (!res || !res.success) {
        setError(res?.error || "Couldn't change the profile.");
        break;
      }
    }
    setBusyKey(null);
    await afterChange();
  }

  const headingAction = (
    <div className="flex flex-row items-center gap-1.5">
      <ButtonIcon3
        icon="file-import"
        ariaLabel="Load from file…"
        tooltip="Load from file…"
        onClick={openFileToLoad}
        testId="profiles-load"
      />
      <ButtonIcon3
        icon="cloud-arrow-down"
        ariaLabel="Load from my account…"
        tooltip="Load from my account…"
        onClick={() => {
          setError(null);
          setNotice(null);
          setAccountOpen(true);
        }}
        testId="profiles-load-account"
      />
      <Button
        title="+ New profile"
        size="sm"
        onClick={() => {
          setSelectedId(null);
          openNameForm("create");
        }}
        testId="profiles-new"
      />
    </div>
  );

  const list = profiles.map((p) => {
    const counts = p.items
      ? `${plural(p.items.dashboards.length, "dashboard")} · ${plural(
          p.items.bots.length,
          "bot",
        )}`
      : null;
    return (
      <ListRow
        key={p.id}
        size="sm"
        icon={<FontAwesomeIcon icon="user" className="h-3.5 w-3.5" />}
        title={p.name}
        meta={
          p.id === activeId
            ? `Active${hasProfiles && counts ? ` · ${counts}` : ""}`
            : hasProfiles
              ? counts
              : null
        }
        selected={p.id === selectedId && !nameForm}
        onClick={() => {
          setNameForm(null);
          setError(null);
          setSelectedId(p.id);
        }}
        testId={`profile-row-${p.id}`}
      />
    );
  });

  // The page's notices: an error, or what a save or load did.
  const notices =
    error || notice ? (
      <div className="flex flex-col gap-2 pb-3">
        {error ? (
          <AlertBanner variant="error" size="compact" message={error} />
        ) : null}
        {notice ? (
          <AlertBanner
            variant="success"
            size="compact"
            message={notice}
            onClose={() => setNotice(null)}
          >
            {leftOut && leftOut.notice === notice ? (
              <div
                className="flex flex-col gap-1"
                data-testid="profile-left-out"
              >
                <div className="flex flex-row">
                  <Button3
                    title={showLeftOut ? "Hide" : "Show which"}
                    size="sm"
                    onClick={() => setShowLeftOut((v) => !v)}
                  />
                </div>
                {showLeftOut
                  ? leftOut.lines.map((line, i) => (
                      <span key={i}>{`• ${line}`}</span>
                    ))
                  : null}
              </div>
            ) : null}
          </AlertBanner>
        ) : null}
      </div>
    ) : null;

  let detailContent = null;
  if (nameForm === "create") {
    detailContent = (
      <>
        <h1 className="text-xl font-semibold pb-4">New profile</h1>
        <SettingsSection title="Details">
          <span className={`text-sm ${muted} max-w-prose`}>
            A profile is its own set of dashboards, bots, folders and themes. It
            starts empty — choose what it holds after you create it, or use
            Duplicate on an existing profile to start from a copy. Connections
            and their keys are shared by every profile.
          </span>
          <div className="max-w-sm">
            <InputText
              label="Name"
              value={nameDraft}
              onChange={setNameDraft}
              placeholder="e.g. Mac Mini"
              autoFocus
            />
          </div>
          <div className="flex flex-row gap-2">
            <Button2 title="Create profile" onClick={submitName} />
            <Button3 title="Cancel" onClick={() => setNameForm(null)} />
          </div>
        </SettingsSection>
      </>
    );
  } else if (selected) {
    const deleteWhy = isDefault
      ? "The Default profile can't be deleted."
      : isActive
        ? "Switch to another profile before deleting this one."
        : "Delete profile";
    detailContent = (
      <>
        <div className="flex flex-row items-start justify-between gap-4 pb-4">
          {nameForm === "rename" || nameForm === "duplicate" ? (
            <div className="flex flex-row items-end gap-2 flex-1 min-w-0">
              <InputText
                label={
                  nameForm === "rename" ? "Profile name" : "Name of the copy"
                }
                value={nameDraft}
                onChange={setNameDraft}
                autoFocus
              />
              <Button2
                title={nameForm === "rename" ? "Save name" : "Duplicate"}
                onClick={submitName}
              />
              <Button3 title="Cancel" onClick={() => setNameForm(null)} />
            </div>
          ) : (
            // The name, then where it's saved on one line under it.
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-row items-center gap-2 min-w-0">
                <h1 className="text-xl font-semibold truncate">
                  {selected.name}
                </h1>
                {isActive ? <Tag3 text="Active" /> : null}
              </div>
              {selected.account ? (
                <span
                  className={`text-xs ${muted}`}
                  data-testid="profile-account-status"
                >
                  {`In your account${
                    savedWhenText(selected.account)
                      ? ` · saved ${savedWhenText(selected.account)}`
                      : ""
                  }`}
                </span>
              ) : null}
            </div>
          )}
          {nameForm ? null : (
            <div className="flex flex-row items-center gap-1.5 flex-shrink-0">
              {!isActive ? (
                <Button2
                  title="Switch to this profile"
                  onClick={askSwitch}
                  testId="profile-switch"
                />
              ) : null}
              <OverflowMenu
                items={[
                  {
                    label: "Save to my account",
                    icon: "cloud-arrow-up",
                    onClick: () => {
                      setNotice(null);
                      setSaveTo("account");
                      setSaveReplace(null);
                      setSaving(selected);
                    },
                  },
                  {
                    label: "Save to file…",
                    icon: "file-export",
                    onClick: () => {
                      setNotice(null);
                      setSaveTo("file");
                      setSaving(selected);
                    },
                  },
                  {
                    label: "Rename",
                    icon: "pen",
                    onClick: () => openNameForm("rename"),
                  },
                  {
                    label: "Duplicate",
                    icon: "copy",
                    onClick: () => openNameForm("duplicate"),
                  },
                ]}
              />
              <ButtonIcon3
                icon="trash"
                variant="outline"
                ariaLabel="Delete profile"
                tooltip={deleteWhy}
                danger
                disabled={isDefault || isActive}
                onClick={() =>
                  setConfirm({ type: "delete", profile: selected })
                }
                testId="profile-delete"
              />
            </div>
          )}
        </div>

        {notices}

        {selected.account && !nameForm ? (
          <SettingsSection title="Your account" testId="profile-auto-save">
            <AutoSaveSetting
              appId={appId}
              profile={selected}
              onChanged={() => loadProfiles()}
            />
          </SettingsSection>
        ) : null}

        {!hasProfiles ? (
          <SettingsSection title="What it holds">
            <span className={`text-sm ${muted} max-w-prose`}>
              Default holds everything on this computer. Create another profile
              — for example, one for a computer that only runs your home
              dashboard — and you can choose what each one holds.
            </span>
          </SettingsSection>
        ) : contents ? (
          <>
            <span className={`block text-sm pb-3 ${muted} max-w-prose`}>
              Ticked items are in {selected.name}. One dashboard or bot can be
              in several profiles; unticking takes it out of this one only.
            </span>
            {KINDS.map(({ kind, title }) => (
              <ContentsGroup
                key={`${selectedId}-${kind}`}
                title={title}
                items={contents[kind] || []}
                onToggle={onToggle(kind)}
                onTickAll={() => tickAll(kind)}
                busyKey={busyKey}
                startOpen={
                  kind === "dashboards" ||
                  (contents[kind] || []).length <= SEARCH_AFTER
                }
              />
            ))}
          </>
        ) : null}
      </>
    );
  } else {
    detailContent = (
      <>
        {notices}
        <span className={`text-sm ${muted}`}>Select a profile.</span>
      </>
    );
  }

  const untickNoun =
    confirm?.type === "untick"
      ? KINDS.find((k) => k.kind === confirm.kind)?.noun || "item"
      : "";

  return (
    <ManageLayout
      layout="columns"
      testId="profiles-page"
      heading="Profiles"
      headingAction={headingAction}
      listLabel="Profiles"
      list={list}
      detailLabel="Profile"
      detailTestId="profile-detail"
      detail={
        nameForm === "create" ? (
          <>
            {notices}
            {detailContent}
          </>
        ) : (
          detailContent
        )
      }
    >
      {/* Inside the Settings modal: mount confirms only while open, or
          they open beneath it. */}
      {loadPreview ? (
        <LoadModal
          appId={appId}
          preview={loadPreview}
          onClose={() => setLoadPreview(null)}
          onLoaded={(res) => {
            setLoadPreview(null);
            const c = res.counts || {};
            const parts = [
              c.added ? `${c.added} added` : null,
              c.updated ? `${c.updated} updated` : null,
              (res.widgetsInstalled || []).length
                ? `${plural(res.widgetsInstalled.length, "widget")} installed`
                : null,
            ].filter(Boolean);
            setNotice(
              `${res.replaced ? "Replaced" : "Loaded"} "${res.profile.name}"${
                parts.length ? ` · ${parts.join(", ")}` : ""
              }.${
                (res.providersAdded || []).length
                  ? ` ${plural(res.providersAdded.length, "connection")} added without ${
                      res.providersAdded.length === 1 ? "its key" : "their keys"
                    } — Connections shows what each needs.`
                  : ""
              }${
                (res.secretsToEnter || []).length
                  ? ` Add ${plural(res.secretsToEnter.length, "key")} in widget settings.`
                  : ""
              }`,
            );
            if ((res.botsPaused || []).length) {
              setNotice(
                (n) =>
                  `${n} ${plural(res.botsPaused.length, "bot")} arrived paused — turn them on when you're ready.`,
              );
            }
            for (const w of res.botsWaiting || []) {
              setNotice(
                (n) =>
                  `${n} ${w.bot}: add ${w.providers.join(", ")} to it once ${
                    w.providers.length === 1 ? "it's" : "they're"
                  } set up here.`,
              );
            }
            if ((res.problems || []).length) setError(res.problems.join(" "));
            setSelectedId(res.profile.id);
            loadProfiles();
            loadContents(res.profile.id);
            // Records are shared: one changed by the load may be on screen
            // in the active profile too.
            if (onReloadContents) onReloadContents();
          }}
        />
      ) : null}
      {accountOpen ? (
        <AccountProfilesModal
          appId={appId}
          onClose={() => setAccountOpen(false)}
          onPreview={(res) => {
            setAccountOpen(false);
            setLoadPreview(res);
          }}
        />
      ) : null}
      {saving ? (
        <SaveProfileModal
          appId={appId}
          profile={saving}
          to={saveTo}
          replaceRevision={saveTo === "account" ? saveReplace : null}
          onClose={() => setSaving(null)}
          onSaved={(res) => {
            setSaving(null);
            // An older error is over once a save goes through.
            setError(null);
            // What didn't go in: one sentence in the notice (the dialog
            // showed it already), the names under "Show which".
            const left = leftOutSummary(res);
            const text = left
              ? `${savedNoticeText(res)} ${left}`
              : savedNoticeText(res);
            setNotice(text);
            setLeftOut(
              left ? { notice: text, lines: leftOutLines(res) } : null,
            );
            setShowLeftOut(false);
            loadProfiles();
          }}
        />
      ) : null}
      {confirm?.type === "delete" ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirm(null)}
          title="Delete profile"
          message={`Delete "${confirm.profile.name}"? Its dashboards, bots, folders and themes stay on this computer — they just won't be in this profile.`}
          confirmLabel="Delete profile"
          variant="danger"
          onConfirm={doDelete}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      <SwitchingProfile name={switchingTo} />
      {confirm?.type === "switch" ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirm(null)}
          title={`Switch to ${selected?.name || "this profile"}`}
          message={`${confirm.running.length} bot${
            confirm.running.length === 1 ? " is" : "s are"
          } running. Switching stops ${
            confirm.running.length === 1 ? "it" : "them"
          } unless ${
            confirm.running.length === 1 ? "it's" : "they're"
          } also in ${selected?.name || "the new profile"}.`}
          confirmLabel="Switch"
          onConfirm={doSwitch}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      {confirm?.type === "untick" ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirm(null)}
          title={`Take "${confirm.item.name}" out of ${selected?.name}`}
          message={`This ${untickNoun} isn't in any other profile, so it won't show anywhere. It stays on this computer, and you can tick it again here any time.`}
          confirmLabel="Take it out"
          onConfirm={() => setMembership(confirm.kind, confirm.item, false)}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </ManageLayout>
  );
};
