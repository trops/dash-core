import React from "react";
import { BUILT_TAG } from "./leadHelpers";
import { BotAvatar } from "../Bots/BotAvatar";
import { Button3, FontAwesomeIcon, ListRow } from "@trops/dash-react";
import { RecentsList } from "./RecentsList";
import { findContact } from "./workspaceContacts";

/**
 * LeadNav — who you're talking to and their conversations (split from
 * LeadWorkspace, DASH-291): the lead switcher, + New conversation and
 * Recents. A column in the full view; folded (the rail, a small window),
 * it opens over the conversation from ☰.
 *
 * @param {object} ws  the conversation's state and actions (useLeadWorkspace)
 */
export const LeadNav = ({ ws }) => {
  const {
    allMode,
    contact,
    convCounts,
    convTotal,
    countLine,
    deleteThreads,
    groups,
    hairline,
    headerH,
    isBot,
    muted,
    narrow,
    navOpen,
    navRef,
    open,
    openThread,
    panel,
    raised,
    selectedId,
    setAllMode,
    setNavOpen,
    setSwitchOpen,
    startNew,
    strong,
    switchOpen,
    switchTo,
    threadBusy,
    threads,
    wp,
  } = ws;
  return (
    <nav
      ref={navRef}
      aria-label="Conversations"
      onKeyDown={(e) => {
        // Folded, the window-level Escape handles it (above).
        if (e.key === "Escape" && !narrow) setSwitchOpen(false);
      }}
      className={
        narrow
          ? navOpen
            ? `absolute left-0 z-30 w-64 flex flex-col gap-1 border-r p-3 min-h-0 shadow-lg ${hairline} ${panel.backgroundColor || ""}`
            : "hidden"
          : `dr-chat-shell-side relative w-64 flex-shrink-0 flex flex-col gap-1 border-r p-3 min-h-0 ${hairline}`
      }
      style={
        narrow && navOpen
          ? { top: headerH, bottom: 0, maxWidth: "100%" }
          : undefined
      }
      data-testid="workspace-nav"
    >
      <button
        type="button"
        onClick={() => setSwitchOpen((v) => !v)}
        aria-expanded={switchOpen}
        aria-haspopup="menu"
        className={`flex flex-row items-center gap-3 rounded-lg border p-2 text-left ${raised}`}
        data-testid="workspace-switcher"
      >
        {allMode ? (
          <BotAvatar
            bot={{ id: "all-conversations", name: "All conversations" }}
            icon="comments"
          />
        ) : contact ? (
          <BotAvatar
            bot={{ id: contact.botId, name: contact.name }}
            icon={contact.kind === "dashlead" ? "people-group" : undefined}
          />
        ) : null}
        <span className="flex-1 min-w-0 flex flex-col">
          <span className={`text-sm font-semibold truncate ${strong}`}>
            {allMode
              ? "All conversations"
              : contact
                ? contact.name
                : "No one to talk to yet"}
          </span>
          <span
            className={`text-xs truncate ${muted}`}
            title={
              !allMode && contact ? contact.line || contact.sub : undefined
            }
          >
            {allMode
              ? `Every lead · ${threads.length} conversation${
                  threads.length === 1 ? "" : "s"
                }`
              : contact
                ? contact.line || contact.sub
                : ""}
          </span>
        </span>
        <FontAwesomeIcon icon="chevron-down" className={`h-3 w-3 ${muted}`} />
      </button>
      {switchOpen ? (
        <div
          role="menu"
          className={`absolute left-1 right-1 z-30 flex flex-col gap-1 rounded-lg border p-2 shadow-lg overflow-y-auto ${hairline} ${panel.backgroundColor || ""}`}
          // Below the switcher, never over it; a long list scrolls
          // inside the window.
          style={{ top: 76, maxHeight: "calc(100% - 88px)" }}
          data-testid="workspace-switcher-menu"
        >
          <ListRow
            testId="workspace-switcher-all"
            icon={
              <BotAvatar
                bot={{
                  id: "all-conversations",
                  name: "All conversations",
                }}
                icon="comments"
              />
            }
            title={
              <span className="flex flex-row items-center gap-2">
                <span className="truncate">All conversations</span>
                {allMode ? (
                  <span
                    role="img"
                    aria-label="Current"
                    className="flex-shrink-0"
                  >
                    <FontAwesomeIcon icon="check" className="h-3 w-3" />
                  </span>
                ) : null}
              </span>
            }
            ariaLabel={
              allMode ? "All conversations (current)" : "All conversations"
            }
            meta={[countLine(convTotal), "newest first"]
              .filter(Boolean)
              .join(" · ")}
            className={allMode ? raised : ""}
            onClick={() => {
              setAllMode(true);
              // A bot's chat isn't in Recents: back to the Dash Lead.
              if (contact && contact.kind === "bot") {
                switchTo("role:dashlead");
              } else {
                setSwitchOpen(false);
                setNavOpen(false);
              }
            }}
          />
          {groups.map((g) => (
            <div key={g.label} className="flex flex-col gap-0.5">
              <span className={`px-2 pt-1 text-xs ${muted}`}>{g.label}</span>
              {g.items.map((c) => {
                const current = !allMode && c.key === (contact && contact.key);
                return (
                  <ListRow
                    key={c.key}
                    testId="workspace-switcher-item"
                    icon={
                      <BotAvatar
                        bot={{ id: c.botId, name: c.name }}
                        icon={
                          c.kind === "dashlead" ? "people-group" : undefined
                        }
                      />
                    }
                    title={
                      <span className="flex flex-row items-center gap-2">
                        <span className="truncate">{c.name}</span>
                        {current ? (
                          <span
                            role="img"
                            aria-label="Current"
                            className="flex-shrink-0"
                          >
                            <FontAwesomeIcon icon="check" className="h-3 w-3" />
                          </span>
                        ) : null}
                      </span>
                    }
                    ariaLabel={`${c.name}${
                      convCounts.get(c.key)
                        ? `, ${countLine(convCounts.get(c.key))}`
                        : ""
                    }${current ? " (current)" : ""}`}
                    // One line: how many conversations (none,
                    // nothing), its dashboard and its bots.
                    meta={
                      <span
                        className="block truncate"
                        // A long team is cut short: hover for all of it.
                        title={c.menuLine || c.line || c.sub}
                      >
                        {[
                          countLine(convCounts.get(c.key)),
                          c.menuLine || c.line || c.sub,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    }
                    // The one you are on, in the theme's colour (the
                    // check mark says so too).
                    className={current ? raised : ""}
                    onClick={() => {
                      setAllMode(false);
                      switchTo(c.key);
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      {isBot ? null : (
        <>
          <div className="mt-2">
            <Button3
              size="sm"
              // From all of them, say who a new one goes to.
              title={
                allMode && contact
                  ? `+ New conversation with ${contact.name}`
                  : "+ New conversation"
              }
              onClick={startNew}
            />
          </div>
          <RecentsList
            threads={threads}
            muted={muted}
            selectedId={open ? selectedId : null}
            isBusy={threadBusy}
            metaOf={(t) =>
              // Its age; "asked <this lead>" would repeat on every row.
              // From all of them, whose it is first.
              [
                allMode && t.owner
                  ? (findContact(groups, t.owner) || {}).name
                  : null,
                String(t.sub || "").split(" · ")[0],
                t.fromCreate
                  ? `From Create${
                      BUILT_TAG[t.fromCreate]
                        ? ` · ${BUILT_TAG[t.fromCreate]}`
                        : ""
                    }`
                  : t.id === selectedId && wp.waitingForPick
                    ? "Waiting for you"
                    : // A bot made but not saved (TST-003).
                      t.waitingTest
                      ? "Waiting for its test"
                      : t.built
                        ? BUILT_TAG[t.built] || null
                        : t.planned
                          ? "Plan"
                          : null,
              ]
                .filter(Boolean)
                .join(" · ")
            }
            onOpen={openThread}
            onDelete={deleteThreads}
            before={
              // A conversation not started yet is the first one (frame 13).
              open ? null : (
                <ListRow
                  testId="workspace-thread-new"
                  title="New conversation"
                  selected
                />
              )
            }
            empty={
              open ? (
                <span className={`px-2 py-2 text-xs ${muted}`}>
                  {allMode
                    ? "Your conversations with every lead show here."
                    : `Your conversations with ${
                        contact ? contact.name : "them"
                      } show here.`}
                </span>
              ) : null
            }
          />
        </>
      )}
    </nav>
  );
};

export default LeadNav;
