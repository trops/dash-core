import React, { useState, useEffect } from "react";
import {
  Button,
  Button2,
  Button3,
  ConfirmationModal,
  Field,
  HelpTip,
  InputText,
  SelectInput,
  StatusBadge,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import {
  AppSettingsPage,
  SettingRow,
  SettingsSection,
  useDraftPart,
} from "../AppSettingsPage";

// The ⓘ beside a package's Visibility (John, 2026-12-20).
export const VISIBILITY_HELP =
  "Public: anyone can find and install it from the registry. Private: the registry hides it, so other people can't find or open it.";

// What an account is for (John, 2027-01-01; PRD registry-account.md).
export const WHY_SIGN_IN = [
  "Publish what you make",
  "Install private packages, yours or shared with you",
  "Keep a profile in your account and load it on another computer",
  "Export a dashboard or team to a file",
];

const WhySignIn = () => (
  <HelpTip title="Why sign in" testId="why-sign-in">
    <span className="flex flex-col gap-1">
      <span>A free account lets you:</span>
      {WHY_SIGN_IN.map((line) => (
        <span key={line} className="flex flex-row gap-2">
          <span aria-hidden="true">•</span>
          <span>{line}</span>
        </span>
      ))}
    </span>
  </HelpTip>
);

// "Check for updates" lives in the sidebar account popover
// (DashSidebar's FooterPopover), next to Settings / Light Mode / Do Not
// Disturb / Sign In.

/**
 * Settings › Account (DASH-305): the registry account as flat sections —
 * Profile (display name, Sign Out) and Published packages (each a row with
 * Edit; the one being edited opens under it). The display name and a
 * package's details wait for the page's Save.
 */
export const AccountSection = ({
  authStatus,
  authProfile,
  onSignIn,
  onSignOut,
  onProfileUpdated,
}) => (
  <AppSettingsPage title="Account" testId="account-page" drafts>
    {authStatus !== "authenticated" || !authProfile ? (
      <SettingsSection title="Registry account">
        <SettingRow
          label={
            <span className="inline-flex items-center gap-1.5">
              Not signed in
              <WhySignIn />
            </span>
          }
          description="You can use Dash without an account."
        >
          <Button title="Sign In" onClick={onSignIn} />
        </SettingRow>
      </SettingsSection>
    ) : (
      <AuthenticatedView
        profile={authProfile}
        onSignOut={onSignOut}
        onProfileUpdated={onProfileUpdated}
      />
    )}
  </AppSettingsPage>
);

const pkgKey = (pkg) => `${pkg.scope}/${pkg.name}`;

const AuthenticatedView = ({ profile, onSignOut, onProfileUpdated }) => {
  const [packages, setPackages] = useState([]);
  const [loadingPackages, setLoadingPackages] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadPackages() {
      try {
        const result = await window.mainApi?.registryAuth?.getPackages();
        if (!cancelled && result?.packages) setPackages(result.packages);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingPackages(false);
      }
    }
    loadPackages();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <ProfileSection
        profile={profile}
        onSignOut={onSignOut}
        onProfileUpdated={onProfileUpdated}
      />
      <PackagesSection
        packages={packages}
        loading={loadingPackages}
        onPackageUpdated={(updated) =>
          setPackages((prev) =>
            prev.map((p) =>
              pkgKey(p) === pkgKey(updated) ? { ...p, ...updated } : p,
            ),
          )
        }
        onPackageDeleted={(deleted) =>
          setPackages((prev) =>
            prev.filter((p) => pkgKey(p) !== pkgKey(deleted)),
          )
        }
      />
    </>
  );
};

const ProfileSection = ({ profile, onSignOut, onProfileUpdated }) => {
  const { muted, selectedBg } = useConfigTokens();
  const savedName = profile.displayName || "";
  const [displayName, setDisplayName] = useState(savedName);
  useEffect(() => setDisplayName(savedName), [savedName]);

  useDraftPart("account-profile", {
    dirty: displayName.trim() !== savedName && displayName.trim() !== "",
    discard: () => setDisplayName(savedName),
    save: async () => {
      const result = await window.mainApi?.registryAuth?.updateProfile({
        displayName: displayName.trim(),
      });
      if (!result) throw new Error("Your display name didn't save.");
      onProfileUpdated?.();
    },
  });

  const initial = (profile.displayName || profile.username || "?")
    .charAt(0)
    .toUpperCase();
  const memberSince = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
      })
    : null;

  return (
    <SettingsSection title="Profile" testId="account-profile">
      <div className="flex flex-row items-center gap-3">
        <div
          aria-hidden="true"
          className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-base font-semibold ${selectedBg}`}
        >
          {initial}
        </div>
        <div className="flex flex-col min-w-0">
          <span className="text-sm font-medium">
            {profile.displayName || profile.username}
          </span>
          <span className={`text-sm ${muted}`}>
            @{profile.username}
            {memberSince ? ` · Member since ${memberSince}` : ""}
          </span>
        </div>
      </div>
      <div className="max-w-sm">
        <InputText
          label="Display name"
          ariaLabel="Display name"
          value={displayName}
          onChange={setDisplayName}
        />
      </div>
      <div className="flex flex-col">
        <SettingRow
          label="Sign out"
          description="Signs this computer out of your registry account."
        >
          <Button2 title="Sign Out" onClick={onSignOut} />
        </SettingRow>
      </div>
    </SettingsSection>
  );
};

const PackagesSection = ({
  packages,
  loading,
  onPackageUpdated,
  onPackageDeleted,
}) => {
  const { muted } = useConfigTokens();
  const [editingKey, setEditingKey] = useState(null);
  const [editDirty, setEditDirty] = useState(false);
  return (
    <SettingsSection title="Published packages" testId="account-packages">
      {loading ? (
        <span className={`text-sm ${muted}`}>Loading…</span>
      ) : packages.length === 0 ? (
        <span className={`text-sm ${muted}`}>No published packages yet.</span>
      ) : (
        <div className="flex flex-col">
          {packages.map((pkg) => (
            <PackageItem
              key={pkgKey(pkg)}
              pkg={pkg}
              isEditing={editingKey === pkgKey(pkg)}
              // Another package's unsaved edits: Save or Discard first.
              canEdit={!editDirty}
              onEdit={() => setEditingKey(pkgKey(pkg))}
              onClose={() => {
                setEditingKey(null);
                setEditDirty(false);
              }}
              onDirtyChange={setEditDirty}
              onSaved={(updated) => onPackageUpdated(updated)}
              onDeleted={() => {
                setEditingKey(null);
                setEditDirty(false);
                onPackageDeleted(pkg);
              }}
            />
          ))}
        </div>
      )}
    </SettingsSection>
  );
};

const formOf = (pkg) => ({
  displayName: pkg.displayName || "",
  description: pkg.description || "",
  category: pkg.category || "",
  tags: (pkg.tags || []).join(", "),
  visibility: pkg.visibility || "public",
});

const PackageItem = ({
  pkg,
  isEditing,
  canEdit,
  onEdit,
  onClose,
  onDirtyChange,
  onSaved,
  onDeleted,
}) => {
  const { muted, hairline } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const [form, setForm] = useState(() => formOf(pkg));
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Last delete-attempt error, shown by the package so a failed attempt
  // says why (auth expired, 404, server 500, network).
  const [deleteError, setDeleteError] = useState(null);
  const saved = formOf(pkg);
  const dirty =
    isEditing && Object.keys(saved).some((k) => form[k] !== saved[k]);
  useEffect(() => {
    if (isEditing) onDirtyChange(dirty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, isEditing]);

  useDraftPart(`account-package-${pkgKey(pkg)}`, {
    dirty,
    discard: () => {
      setForm(formOf(pkg));
      onClose();
    },
    save: async () => {
      const updates = {
        displayName: form.displayName,
        description: form.description,
        category: form.category,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        visibility: form.visibility,
      };
      const result = await window.mainApi?.registryAuth?.updatePackage(
        pkg.scope,
        pkg.name,
        updates,
      );
      if (!result) throw new Error(`${pkg.name} didn't save.`);
      onSaved({ ...pkg, ...updates });
      onClose();
    },
  });

  async function handleDelete() {
    setConfirmingDelete(false);
    setDeleteError(null);
    try {
      const result = await window.mainApi?.registryAuth?.deletePackage(
        pkg.scope,
        pkg.name,
      );
      if (result?.success) {
        onDeleted?.();
        return;
      }
      // `{ success, error, status }`: the server's reason.
      setDeleteError(
        result?.error ||
          (result?.status
            ? `Delete failed (${result.status})`
            : "Delete failed — no response from registry."),
      );
    } catch (err) {
      setDeleteError(`Unexpected error: ${err?.message || String(err)}`);
    }
  }

  function openAccessPage() {
    // The registry's web page for the package's access.
    const url = `https://main.d919rwhuzp7rj.amplifyapp.com/package/${encodeURIComponent(
      pkg.scope,
    )}/${encodeURIComponent(pkg.name)}/access`;
    window.mainApi?.shell?.openExternal(url);
  }

  const isPrivate = pkg.visibility === "private";
  const updatedAt = pkg.updatedAt
    ? new Date(pkg.updatedAt).toLocaleDateString()
    : null;
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <div
      className={`flex flex-col border-b last:border-b-0 ${hairline}`}
      data-testid={`account-package-${pkg.name}`}
    >
      <div className="flex flex-row items-center gap-4 py-2">
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="flex flex-row items-center gap-2 min-w-0">
            <span className="text-sm truncate">
              {pkg.displayName || pkg.name}
            </span>
            {pkg.version ? (
              <span className={`text-xs ${muted}`}>v{pkg.version}</span>
            ) : null}
            <StatusBadge
              size="xs"
              state={isPrivate ? "warning" : "success"}
              label={pkg.visibility || "public"}
            />
          </span>
          {pkg.description ? (
            <span className={`text-sm truncate ${muted}`}>
              {pkg.description}
            </span>
          ) : null}
          {updatedAt ? (
            <span className={`text-xs ${muted}`}>Updated {updatedAt}</span>
          ) : null}
        </div>
        <div className="flex flex-row items-center gap-2 flex-shrink-0">
          {isPrivate ? (
            <Button3
              title="Manage access"
              size="sm"
              tooltip="Open the access page in your browser"
              onClick={openAccessPage}
            />
          ) : null}
          {/* Edit opens the details; open and unchanged, Hide closes them.
              With edits, the footer's Save / Discard are the way out. */}
          {isEditing && dirty ? null : (
            <Button2
              title={isEditing ? "Hide" : "Edit"}
              ariaLabel={`${isEditing ? "Hide" : "Edit"} ${pkg.displayName || pkg.name}`}
              disabled={!isEditing && !canEdit}
              onClick={isEditing ? onClose : onEdit}
            />
          )}
        </div>
      </div>
      {deleteError ? (
        <span
          className={`text-sm pb-2 ${statusTokens.error.text}`}
          role="alert"
        >
          {deleteError}
        </span>
      ) : null}
      {isEditing ? (
        <div
          className="flex flex-col gap-3 pb-3 max-w-md"
          data-testid="account-package-editor"
        >
          <InputText
            label="Display name"
            value={form.displayName}
            onChange={set("displayName")}
          />
          <InputText
            label="Description"
            value={form.description}
            onChange={set("description")}
          />
          <InputText
            label="Category"
            value={form.category}
            onChange={set("category")}
          />
          <InputText
            label="Tags (comma-separated)"
            value={form.tags}
            onChange={set("tags")}
          />
          <Field label="Visibility" help={VISIBILITY_HELP}>
            <SelectInput
              ariaLabel="Visibility"
              value={form.visibility}
              onChange={set("visibility")}
              options={[
                { value: "public", label: "Public" },
                { value: "private", label: "Private" },
              ]}
            />
          </Field>
          <div className="flex flex-row gap-2">
            <Button3
              title="Delete package"
              size="sm"
              danger
              onClick={() => {
                setDeleteError(null);
                setConfirmingDelete(true);
              }}
            />
          </div>
        </div>
      ) : null}
      {confirmingDelete ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirmingDelete(false)}
          title={`Delete ${pkg.displayName || pkg.name}?`}
          message="It's removed from the registry."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDelete}
          onCancel={() => setConfirmingDelete(false)}
        />
      ) : null}
    </div>
  );
};
