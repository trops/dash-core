/**
 * PrivacySecurityList
 *
 * The list column of Settings › Privacy & Security (DASH-305, ManageLayout's
 * columns): Settings and Help first, then the bots with grants, then the
 * packages — grouped by whether they have grants, or A to Z.
 *
 * Search matches against packageId AND component names within each
 * package, so typing "search" finds the package containing
 * GDriveFileSearch.
 */
import React from "react";
import {
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SegmentedControl,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ListGroupLabel } from "../../AppPages/ManageLayout";
import { botKey } from "./botGrants";

function _matchesQuery(group, query) {
  if (!query) return true;
  const lower = query.toLowerCase();
  if (group.displayName.toLowerCase().includes(lower)) return true;
  // Match against component names within the package — typing
  // "search" surfaces the package containing GDriveFileSearch.
  return group.widgets.some((w) =>
    (w.widgetId || "").toLowerCase().includes(lower),
  );
}

// The two items above the packages, in the same selection as them.
const SETTINGS_KEY = "__settings__";
const HELP_KEY = "__help__";

const icon = (name) => <FontAwesomeIcon icon={name} className="h-3.5 w-3.5" />;

/** The list's search and its Grouped / A-Z. */
export const PrivacySecurityToolbar = ({
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
}) => (
  <>
    <SearchInput
      value={searchQuery}
      onChange={onSearchChange}
      placeholder="Search packages"
    />
    <SegmentedControl
      ariaLabel="Order"
      size="xs"
      value={viewMode}
      onChange={onViewModeChange}
      options={[
        { value: "grouped", label: "Grouped" },
        { value: "alphabetical", label: "A-Z" },
      ]}
    />
  </>
);

export const PrivacySecurityList = ({
  packageGroups,
  selectedPackageKey,
  onSelectPackage,
  searchQuery,
  viewMode,
  // Bots with "Always allow" grants (DASH-96), apart from the widgets.
  botGrants = [],
}) => {
  const { muted } = useConfigTokens();
  const filtered = packageGroups.filter((g) => _matchesQuery(g, searchQuery));
  const shownBots = (botGrants || []).filter(
    (b) =>
      !searchQuery ||
      String(b.name).toLowerCase().includes(searchQuery.toLowerCase()),
  );
  const withGrants = filtered.filter((g) => g.hasAnyGrant);
  const withoutGrants = filtered.filter((g) => !g.hasAnyGrant);

  // packageId can be null (Ungrouped): a key of its own.
  const keyFor = (group) =>
    group.packageId == null ? "__ungrouped__" : group.packageId;

  const row = (key, title, iconName, meta = null) => (
    <ListRow
      key={key}
      size="sm"
      icon={icon(iconName)}
      title={title}
      meta={meta}
      selected={selectedPackageKey === key}
      onClick={() => onSelectPackage(key)}
    />
  );
  const packageRow = (group) =>
    row(
      keyFor(group),
      group.displayName,
      group.hasAnyGrant ? "shield-halved" : "shield",
      group.grantCount ? `${group.grantCount} with grants` : null,
    );

  return (
    <>
      {row(SETTINGS_KEY, "Settings", "gear")}
      {row(HELP_KEY, "Help", "circle-question")}

      {shownBots.length > 0 ? (
        <>
          <div className="flex-shrink-0 pt-2">
            <ListGroupLabel text="Bots" />
          </div>
          {shownBots.map((b) =>
            row(
              botKey(b.botId),
              b.exists ? b.name : `${b.name} (deleted)`,
              b.exists ? "robot" : "triangle-exclamation",
              `${b.servers.length} allowed`,
            ),
          )}
        </>
      ) : null}

      {viewMode === "grouped" ? (
        <>
          {withGrants.length > 0 ? (
            <>
              <div className="flex-shrink-0 pt-2">
                <ListGroupLabel text="Has grants" />
              </div>
              {withGrants.map(packageRow)}
            </>
          ) : null}
          {withoutGrants.length > 0 ? (
            <>
              <div className="flex-shrink-0 pt-2">
                <ListGroupLabel text="No grants" />
              </div>
              {withoutGrants.map(packageRow)}
            </>
          ) : null}
        </>
      ) : filtered.length > 0 ? (
        <>
          <div className="flex-shrink-0 pt-2">
            <ListGroupLabel text="Packages" />
          </div>
          {filtered.map(packageRow)}
        </>
      ) : null}
      {filtered.length === 0 && shownBots.length === 0 ? (
        <span className={`text-sm px-2 py-4 ${muted}`}>
          {searchQuery
            ? "No packages match your search"
            : "No widgets installed"}
        </span>
      ) : null}
    </>
  );
};
