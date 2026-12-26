import React, { useRef, useState } from "react";
import {
  Button3,
  ButtonIcon3,
  DropdownPanel,
  FontAwesomeIcon,
  MenuItem2,
  StatusBadge,
  SubHeading,
  SubHeading3,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { placeMenu, visibleBounds } from "./menuPlacement";

/**
 * ManageLayout — the shared frame of the five Manage pages (Dashboards,
 * Bots, Widgets, Themes, Providers): a toolbar, then the list and the
 * detail as two panes side by side, each its own bordered container with
 * its own scroll (design audit, October 2026).
 *
 * @param {string}    testId        the page's data-testid
 * @param {node}      toolbar       search / filters / page actions
 * @param {node}      list          the list's rows (inside role="list")
 * @param {string}    listLabel     the list's accessible name
 * @param {node}      listFooter    optional settings under the list
 * @param {node}      detail        the detail pane's content
 * @param {string}    detailTestId  the detail pane's data-testid
 * @param {boolean}   detailFlush   the detail scrolls itself (forms with
 *                                  their own footers): no padding / scroll
 * @param {boolean}   detailFit     the detail sizes to its content (up to
 *                                  the pane height) instead of filling it
 * @param {node}      empty         shown instead of toolbar + panes (the
 *                                  page has nothing at all yet)
 * @param {node}      aside         optional narrow column before the list
 *                                  (the Dashboards page's folders)
 * @param {string}    asideLabel    the aside's accessible name
 * @param {node}      children      modals
 *
 * `layout="columns"` (DASH-297, the Settings › Bots mockup): a narrow list
 * column — its heading row (`heading`, `headingAction`), then `toolbar`
 * (search, filters), the list and `listFooter` — beside a flat detail with
 * no box around it (`detailLabel` names it). The page's own heading
 * replaces the Manage band. The other pages keep the default.
 *
 * @param {"panes"|"columns"} layout
 * @param {node}      heading        the list column's title ("Bots")
 * @param {node}      headingAction  beside it ("+ New bot")
 * @param {string}    detailLabel    the detail's accessible name
 */
export const ManageLayout = ({
  testId,
  aside = null,
  asideLabel,
  toolbar = null,
  list = null,
  listLabel,
  listFooter = null,
  detail = null,
  detailTestId,
  detailFlush = false,
  detailFit = false,
  empty = null,
  children = null,
  layout = "panes",
  heading = null,
  headingAction = null,
  detailLabel,
}) => {
  const { strong, hairline } = useConfigTokens();
  if (layout === "columns") {
    return (
      <div
        data-testid={testId}
        className={`flex flex-col flex-1 min-h-0 min-w-0 ${strong}`}
      >
        {/* The page's heading across the page (the Library board, DASH-317):
            20px, its actions at the right. */}
        <PageHeading heading={heading} action={headingAction} />
        <div className="flex flex-row flex-1 min-h-0 min-w-0">
          {empty ? (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
              {empty}
            </div>
          ) : (
            <>
              <section
                aria-label={typeof heading === "string" ? heading : listLabel}
                data-testid={testId ? `${testId}-list-pane` : undefined}
                // The list column: 272px in the mockups (DASH-298), wider so
                // names read whole (John, 2026-12-20).
                style={{ width: 340 }}
                className={`flex-shrink-0 min-h-0 flex flex-col border-r ${hairline}`}
              >
                {toolbar ? (
                  <div className="flex-shrink-0 flex flex-col gap-2.5 px-3.5 pt-1 pb-2.5">
                    {toolbar}
                  </div>
                ) : null}
                <div
                  role="list"
                  aria-label={listLabel}
                  className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 px-2 pb-2"
                >
                  {list}
                </div>
                {listFooter ? (
                  <div
                    className={`flex-shrink-0 border-t px-4 py-2.5 ${hairline}`}
                  >
                    {listFooter}
                  </div>
                ) : null}
              </section>
              <section
                aria-label={detailLabel}
                data-testid={detailTestId}
                className={`flex-1 min-w-0 min-h-0 ${
                  detailFlush
                    ? "flex flex-col overflow-hidden"
                    : "overflow-y-auto px-7 pt-5 pb-2"
                }`}
              >
                {detail}
              </section>
            </>
          )}
        </div>
        {children}
      </div>
    );
  }
  return (
    // The page's base text colour (plain names inherit it); muted text
    // keeps its own token.
    <div
      data-testid={testId}
      className={`flex flex-col flex-1 min-h-0 gap-3 px-6 pt-4 pb-4 ${strong}`}
    >
      {empty ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
          {empty}
        </div>
      ) : (
        <>
          {/* Filter bar — fixed; the list and detail scroll on their own. */}
          <div className="flex-shrink-0 flex flex-row flex-wrap items-center gap-2">
            {toolbar}
          </div>
          <div className="flex-1 min-h-0 flex flex-row gap-4">
            {aside ? (
              <nav
                aria-label={asideLabel}
                data-testid={testId ? `${testId}-aside` : undefined}
                className={`w-56 flex-shrink-0 min-h-0 overflow-y-auto p-2 rounded-lg border ${hairline}`}
              >
                <div className="flex flex-col gap-0.5">{aside}</div>
              </nav>
            ) : null}
            <div className="flex-1 min-w-0 min-h-0 grid grid-cols-3 gap-4">
              <div
                data-testid={testId ? `${testId}-list-pane` : undefined}
                className={`min-h-0 flex flex-col rounded-lg border ${hairline}`}
              >
                <div
                  role="list"
                  aria-label={listLabel}
                  className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-2"
                >
                  {list}
                </div>
                {listFooter ? (
                  <div className={`flex-shrink-0 border-t p-3 ${hairline}`}>
                    {listFooter}
                  </div>
                ) : null}
              </div>
              <div
                data-testid={detailTestId}
                className={`col-span-2 min-h-0 rounded-lg border ${hairline} ${
                  detailFlush
                    ? "flex flex-col overflow-hidden"
                    : "overflow-y-auto p-5"
                } ${detailFit ? "self-start max-h-full" : ""}`}
              >
                {detail}
              </div>
            </div>
          </div>
        </>
      )}
      {children}
    </div>
  );
};

/**
 * PageHeading — a Settings page's heading row (the Library board,
 * DASH-317): the page's name at 20px on the left, its actions on the right.
 */
export const PageHeading = ({ heading, action = null, subHeading = false }) => {
  if (!heading && !action) return null;
  return (
    <div className="flex-shrink-0 flex flex-row flex-wrap items-center justify-between gap-3 px-7 pt-5 pb-3.5 min-w-0">
      {subHeading ? (
        // The board's page title: dash-react's SubHeading, taking the row.
        <div className="flex-1 min-w-0">
          <SubHeading as="h1" title={heading} padding={false} />
        </div>
      ) : (
        <h2
          className={`text-xl font-semibold truncate ${action ? "" : "flex-1"}`}
        >
          {heading}
        </h2>
      )}
      {action ? (
        <div className="flex flex-row items-center gap-2 flex-shrink-0">
          {action}
        </div>
      ) : null}
    </div>
  );
};

/**
 * BoardPage — a Settings page drawn as the Library board (DASH-317): its
 * heading and actions, then the page's sections down one column. Picking
 * something opens it in place (`detail`), with "← <page>" back to the page.
 *
 * @param {node}     heading        the page's name
 * @param {node}     headingAction  its buttons, at the right
 * @param {node}     children       the page (shown while nothing is open)
 * @param {node}     detail         what's open, or null
 * @param {string}   backLabel      "← <backLabel>" over the open detail
 * @param {() => *}  onBack
 * @param {boolean}  hideBack       the open detail has its own back (one
 *                                  back at a time, DASH-345)
 * @param {boolean}  detailFlush    the detail scrolls itself (forms with
 *                                  their own footers)
 * @param {string}   detailLabel    the open detail's accessible name
 */
/**
 * The open item beside a list that scrolls with its page (Bots & teams,
 * Skills): it sticks to the top of the page's scroll, so scrolling a long
 * list never leaves the detail behind; a detail taller than the window
 * scrolls on its own (John, 2026-12-20).
 */
export const DETAIL_IN_VIEW = {
  position: "sticky",
  top: 0,
  alignSelf: "start",
  maxHeight: "calc(100vh - 160px)",
  overflowY: "auto",
};

export const BoardPage = ({
  testId,
  heading,
  headingAction = null,
  children,
  detail = null,
  backLabel = null,
  onBack = null,
  hideBack = false,
  detailFlush = false,
  detailLabel,
  detailTestId,
  modals = null,
  // The page title as the board draws it (SubHeading h1), DASH-342.
  subHeading = false,
  // "← <page>" in line with the detail's own content (px-7), DASH-342.
  backInset = false,
}) => {
  const { strong } = useConfigTokens();
  return (
    <div
      data-testid={testId}
      className={`flex flex-col flex-1 min-h-0 min-w-0 ${strong}`}
    >
      {detail ? (
        <>
          {hideBack ? null : (
            <div
              className={`flex-shrink-0 flex flex-row items-center ${
                backInset ? "px-7 pt-5" : "px-4 pt-3"
              }`}
            >
              <Button3
                title={`\u2190 ${backLabel || heading}`}
                size="sm"
                onClick={onBack}
              />
            </div>
          )}
          <section
            aria-label={detailLabel}
            data-testid={detailTestId}
            className={`flex-1 min-w-0 min-h-0 ${
              detailFlush
                ? "flex flex-col overflow-hidden"
                : "overflow-y-auto px-7 pt-3 pb-2"
            }`}
          >
            {detail}
          </section>
        </>
      ) : (
        <>
          <PageHeading
            heading={heading}
            action={headingAction}
            subHeading={subHeading}
          />
          <section
            aria-label={typeof heading === "string" ? heading : undefined}
            className="flex-1 min-h-0 min-w-0 overflow-y-auto flex flex-col gap-3.5 px-7 pb-5"
          >
            {children}
          </section>
        </>
      )}
      {modals}
    </div>
  );
};

/**
 * BoardRow — one row of a board page's list (the Library board's `.trow`):
 * a thin line above (not on the first), the name in bold taking the room,
 * then muted words, chips and buttons. `onOpen` makes the name a button
 * that opens it.
 */
export const BoardRow = ({
  name,
  onOpen = null,
  openLabel,
  meta = null,
  children,
  testId,
}) => {
  const { muted, hairline } = useConfigTokens();
  return (
    <div
      role="listitem"
      data-testid={testId}
      className={`flex flex-row flex-wrap items-center gap-3 py-2.5 border-t first:border-t-0 text-sm min-w-0 ${hairline}`}
    >
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={openLabel}
          className="flex-1 min-w-0 text-left font-semibold truncate hover:underline"
        >
          <span data-name>{name}</span>
        </button>
      ) : (
        <strong className="flex-1 min-w-0 font-semibold truncate" data-name>
          {name}
        </strong>
      )}
      {meta ? <span className={`truncate ${muted}`}>{meta}</span> : null}
      {children}
    </div>
  );
};

/** A board page's sub-heading (the board's 14px h3: "Built into Dash"). */
export const BoardSubheading = ({ children, action = null }) => (
  <div className="flex flex-row items-center justify-between gap-3 min-w-0">
    <h3 className="flex-1 min-w-0 text-sm font-semibold">{children}</h3>
    {action}
  </div>
);

/**
 * DetailSection — one flat section of a `columns` detail (DASH-297): a thin
 * line above it, its heading (with an optional action on the right), an
 * optional muted line, then its content. No box around it, so nothing in
 * it is a card in a card. `heading` draws the title as dash-react's
 * SubHeading3 (the screen map's detail sections, DASH-345).
 */
export const DetailSection = ({
  title,
  help = null,
  action = null,
  testId,
  label,
  heading = false,
  children,
}) => {
  const { muted, hairline } = useConfigTokens();
  return (
    <section
      aria-label={label || (typeof title === "string" ? title : undefined)}
      data-testid={testId}
      className={`flex flex-col gap-3 py-4 border-t min-w-0 ${hairline}`}
    >
      <div className="flex flex-col gap-0.5">
        <div className="flex flex-row items-center justify-between gap-3 min-w-0">
          {heading ? (
            <SubHeading3 title={title} padding={false} />
          ) : (
            <h3 className="text-sm font-semibold">{title}</h3>
          )}
          {action}
        </div>
        {help ? <span className={`text-xs ${muted}`}>{help}</span> : null}
      </div>
      {children}
    </section>
  );
};

/** A list group's heading — sentence case, the muted token, 12px. */
export const ListGroupLabel = ({ text, testId }) => {
  const { muted } = useConfigTokens();
  return (
    <div
      data-testid={testId}
      className={`px-2 pt-1 text-xs font-semibold truncate ${muted}`}
    >
      {text}
    </div>
  );
};

/**
 * DetailGroup — a small titled group in a detail pane (e.g. Last run): a
 * text-sm heading over its lines, on a recessed surface.
 */
export const DetailGroup = ({ title, testId, children }) => {
  const { strong, hairline, selectedBg } = useConfigTokens();
  return (
    <section
      data-testid={testId}
      className={`flex flex-col gap-1.5 rounded-lg border p-3 min-w-0 ${hairline} ${selectedBg}`}
    >
      <h4 className={`text-sm font-semibold ${strong}`}>{title}</h4>
      {children}
    </section>
  );
};

/**
 * OverflowMenu —the "…" in a detail header: the actions that aren't the
 * main ones (Rename, Duplicate, Export, Publish, Delete…). Items that are
 * falsy are skipped; destructive ones confirm in the caller's
 * ConfirmationModal.
 *
 * @param {Array<{ label: string, icon?: string, danger?: boolean,
 *   onClick: () => void }>} items  `danger`: in the error colour (Uninstall,
 *   Delete — DASH-300)
 * @param {boolean} [quiet]  a ghost "…" (ButtonIcon3), as a widget's and the
 *   team strip's menu on a dashboard (DASH-290)
 */
// The menu's width (w-56) and a row's height, to place it before it's drawn.
const MENU_WIDTH = 224;
const MENU_ROW = 36;

export const OverflowMenu = ({
  items = [],
  ariaLabel = "More actions",
  quiet = false,
}) => {
  const [open, setOpen] = useState(false);
  const statusTokens = useStatusTokens();
  // Which edge of the button it lines up with, and up or down: so it stays
  // in view (a "⋯" near the left of a narrow window grows right, DASH-118).
  const [place, setPlace] = useState({ align: "right", direction: "down" });
  const rootRef = useRef(null);
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  const toggle = () => {
    if (!open && rootRef.current) {
      setPlace(
        placeMenu({
          anchor: rootRef.current.getBoundingClientRect(),
          menu: { width: MENU_WIDTH, height: 8 + shown.length * MENU_ROW },
          bounds: visibleBounds(rootRef.current),
        }),
      );
    }
    setOpen((v) => !v);
  };
  const position = `absolute ${place.align === "left" ? "left-0" : "right-0"} ${
    place.direction === "up" ? "bottom-full mb-1" : "top-full mt-1"
  }`;
  return (
    <div className="relative" data-testid="overflow-menu" ref={rootRef}>
      {quiet ? (
        <ButtonIcon3
          icon="ellipsis"
          ariaLabel={ariaLabel}
          tooltip={ariaLabel}
          className="h-8 w-8"
          onClick={toggle}
        />
      ) : (
        // Outlined and as tall as the main button beside it (John,
        // 2026-12-26: a filled one read as a second main button).
        <ButtonIcon3
          icon="ellipsis"
          variant="outline"
          size="sm"
          className="h-7 w-7"
          ariaLabel={ariaLabel}
          tooltip={ariaLabel}
          onClick={toggle}
        />
      )}
      <DropdownPanel
        isOpen={open}
        onClose={() => setOpen(false)}
        position={position}
        align={place.align}
        width="w-56"
      >
        {shown.map((item, i) => (
          <React.Fragment key={item.label}>
            {/* A line above the destructive item (DASH-300). */}
            {item.danger && i > 0 ? <DropdownPanel.Divider /> : null}
            <MenuItem2
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              <span
                className={`inline-flex items-center gap-2 ${
                  item.danger ? statusTokens.error.icon : ""
                }`}
              >
                {item.icon ? (
                  <FontAwesomeIcon icon={item.icon} className="h-3.5 w-3.5" />
                ) : null}
                {item.label}
                {/* A count that needs a look (a widget's broken links). */}
                {item.badge ? (
                  <StatusBadge
                    dot={false}
                    size="sm"
                    state="error"
                    label={String(item.badge)}
                  />
                ) : null}
              </span>
            </MenuItem2>
          </React.Fragment>
        ))}
      </DropdownPanel>
    </div>
  );
};

export default ManageLayout;
