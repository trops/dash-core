import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  ChatAvatar,
  Checkbox,
  FontAwesomeIcon,
  Modal,
  SearchInput,
  SegmentedControl,
  SelectInput,
  SettingsModal,
  useDashTokens,
} from "@trops/dash-react";
import { BotCharacter } from "../../Bots/BotCharacter";
import { initialsOf } from "../../Bots/TeamStrip";
import { isHelper, isOnTeam, shownBots } from "../../Bots/teamUtils";
import { registryPageUrl } from "../../Create/createModel";

/**
 * AddBotsWindow — "+ Add to team" on Dashboard settings › Team (DASH-334,
 * screen map mark 30; the board's AddBotsWindow, mode "team"). One window,
 * one scroll:
 *
 *   fixed at the top   Your bots / Registry, + Make a new bot, a search,
 *                      the Providers and Skills filters
 *   the list           20 at a time (Show 20 more); each bot says what it
 *                      does, its skills and tools, and where it's used, or
 *                      for a registry bot its package and View in registry
 *   fixed at the foot  "N ticked" · Cancel · Add N to team
 *
 * Your bots: every bot of yours not on this team (no leads, no Dash team);
 * Add moves each ticked one onto this team (a bot is on one team: one on
 * another team says so). A registry bot is installed through its review in
 * Create, one at a time, so ticking one unticks another registry bot.
 *
 * @param {object} workspace  this dashboard
 * @param {object[]} [workspaces]  every dashboard (where a bot is now)
 * @param {() => void} onClose
 * @param {({ bots: object[], registry: object|null }) => void} onAdd
 * @param {() => void} onMake  "+ Make a new bot" (Create, Making a bot)
 *
 * From a Workflow step (DASH-337, screen map mark 31; the board's mode
 * "step"): `mode="step"` and `step` (its number). Titled "A bot for step
 * N"; each bot has **Use here** (a registry bot **Get and use**), which
 * calls `onUse(choice)`: the bot joins this team and takes the step. The
 * footer says so, with Cancel only.
 * @param {"team"|"step"} [mode]
 * @param {number} [step]  the step's number (mode "step")
 * @param {(choice) => void} [onUse]
 */

const PAGE = 20;
const EMPTY = [];

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const list = (v) => (Array.isArray(v) ? v : []);
const isMine = (b) => !!b && b.role !== "lead" && b.system !== "dash-team";

/** What a bot does in a line: its description, else its first sentence. */
export function botLine(bot) {
  const d = String((bot && (bot.description || bot.summary)) || "").trim();
  if (d) return d;
  // A helper's jobs (TEAM-018 AC35): it has no instructions.
  if (isHelper(bot) && bot.jobs.length)
    return `${bot.jobs.map((j) => j.name).join(" · ")}. No AI.`;
  // Its first line of words: a Markdown heading's marks left out.
  const first = String((bot && bot.instructions) || "")
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find(Boolean);
  const sentence = first ? first.split(/(?<=[.!?])\s/)[0] : "";
  return sentence || "No instructions yet.";
}

/** One of your bots as the window lists it. */
export function choiceOf(bot, workspaces = EMPTY, teamId = null) {
  const ws = bot.workspaceId;
  const onTeam = ws !== null && ws !== undefined && ws !== "";
  const dash = onTeam
    ? list(workspaces).find((w) => String(w.id) === String(ws))
    : null;
  const skills = list(bot.skills);
  const tools = list(bot.mcpServers);
  return {
    key: `bot:${bot.id}`,
    id: bot.id,
    name: bot.name || "Untitled bot",
    desc: botLine(bot),
    skills,
    tools,
    detail: `Skills: ${skills.length ? skills.join(", ") : "none"} · Tools: ${
      tools.length ? tools.join(", ") : "none"
    }`,
    where: !onTeam
      ? "Not on a dashboard yet"
      : String(ws) !== String(teamId)
        ? `On ${dash ? dash.name : "another dashboard"}: adding it moves it here`
        : `On ${dash ? dash.name : "this dashboard"}`,
  };
}

/** A registry bot package as the window lists it. */
export function registryChoice(p) {
  const skills = list(p.skills);
  const tools = list(p.tools || p.providers);
  return {
    key: `reg:${p.ref}`,
    ref: p.ref,
    name: p.displayName || p.name || p.ref,
    desc: p.description || "",
    skills,
    tools,
    detail: `Skills: ${skills.length ? skills.join(", ") : "none"} · Tools: ${
      tools.length ? tools.join(", ") : "none"
    }`,
    where: p.ref,
    url: registryPageUrl(p),
    registry: true,
  };
}

/** The bots a search and the two filters leave. */
export function filterChoices(choices, { query = "", provider, skill } = {}) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return list(choices).filter(
    (c) =>
      (!q || `${c.name} ${c.desc}`.toLowerCase().includes(q)) &&
      (!provider || provider === "all" || c.tools.includes(provider)) &&
      (!skill || skill === "all" || c.skills.includes(skill)),
  );
}

/** A bot to choose: what it does, skills and tools, where (the board's BotChoice). */
export const BotChoice = ({ bot, control }) => {
  const t = useDashTokens();
  return (
    <Card variant="outline" padding="p-3" testId="add-bot-choice">
      <div className="flex flex-row items-start gap-3">
        <BotCharacter bot={bot} size={32}>
          <ChatAvatar size="md">{initialsOf(bot)}</ChatAvatar>
        </BotCharacter>
        <div className="flex flex-col gap-1 flex-1 min-w-0">
          <span className={`text-sm font-semibold ${t.text}`}>{bot.name}</span>
          {bot.desc ? (
            <span className={`text-sm ${t.text}`}>{bot.desc}</span>
          ) : null}
          <span className={`text-xs ${t.muted}`}>{bot.detail}</span>
          <span className={`text-xs ${t.muted}`}>{bot.where}</span>
          {bot.registry ? (
            <div>
              <Button3
                size="sm"
                ariaLabel={`View ${bot.name} in the registry`}
                tooltip="Opens its page in the registry, in your browser"
                disabled={!bot.url}
                onClick={() => {
                  const shell = window.mainApi && window.mainApi.shell;
                  if (bot.url && shell && shell.openExternal)
                    shell.openExternal(bot.url);
                }}
              >
                <FontAwesomeIcon
                  icon="arrow-up-right-from-square"
                  className="h-3 w-3"
                />
                View in registry
              </Button3>
            </div>
          ) : null}
        </div>
        <div className="flex-none">{control}</div>
      </div>
    </Card>
  );
};

export const AddBotsWindow = ({
  open,
  workspace,
  workspaces = EMPTY,
  onClose,
  onAdd,
  onMake,
  mode = "team",
  step = 1,
  onUse = null,
}) => {
  const forStep = mode === "step";
  const teamId = workspace ? workspace.id : null;
  const [src, setSrc] = useState("yours");
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("all");
  const [skill, setSkill] = useState("all");
  const [picked, setPicked] = useState([]); // keys
  const [shown, setShown] = useState(PAGE);
  const [mine, setMine] = useState(null);
  const [registry, setRegistry] = useState(null);
  const [error, setError] = useState(null);

  // Fresh each time it opens.
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setSrc("yours");
    setQuery("");
    setProvider("all");
    setSkill("all");
    setPicked([]);
    setShown(PAGE);
    setError(null);
    const b = botsApi();
    Promise.resolve(b && b.list ? b.list() : [])
      .then((all) => alive && setMine(shownBots(all)))
      .catch(() => alive && setMine([]));
    Promise.resolve(
      b && b.searchRegistry ? b.searchRegistry({ query: "", type: null }) : [],
    )
      .then((r) => alive && setRegistry(list(r)))
      .catch((e) => {
        if (!alive) return;
        setRegistry([]);
        setError(`Couldn't search the registry: ${(e && e.message) || e}`);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const yours = useMemo(
    () =>
      list(mine)
        .filter((b) => isMine(b) && !(teamId != null && isOnTeam(b, teamId)))
        .map((b) => choiceOf(b, workspaces, teamId)),
    [mine, workspaces, teamId],
  );
  const fromRegistry = useMemo(
    () =>
      list(registry)
        .filter((p) => p && p.ref)
        .map(registryChoice),
    [registry],
  );
  const every = [...yours, ...fromRegistry];
  const providers = [...new Set(every.flatMap((c) => c.tools))].sort();
  const skills = [...new Set(every.flatMap((c) => c.skills))].sort();
  const choices = filterChoices(src === "yours" ? yours : fromRegistry, {
    query,
    provider,
    skill,
  });
  useEffect(() => setShown(PAGE), [src, query, provider, skill]);

  if (!open) return null;
  const toggle = (c) =>
    setPicked((now) => {
      if (now.includes(c.key)) return now.filter((k) => k !== c.key);
      // A registry bot is installed through its review: one at a time.
      const kept = c.registry ? now.filter((k) => !k.startsWith("reg:")) : now;
      return [...kept, c.key];
    });
  const add = () => {
    const bots = yours.filter((c) => picked.includes(c.key));
    const reg = fromRegistry.find((c) => picked.includes(c.key)) || null;
    onAdd({ bots, registry: reg });
  };
  const filtered = provider !== "all" || skill !== "all" || !!query.trim();
  const name = (workspace && workspace.name) || "this dashboard";

  return (
    <Modal
      isOpen
      setIsOpen={(o) => !o && onClose()}
      width="w-[min(760px,calc(100vw-32px))]"
      height="h-[min(760px,calc(100vh-56px))]"
    >
      <div
        className="flex flex-col h-full w-full"
        data-testid="add-bots-window"
      >
        <SettingsModal inline>
          <SettingsModal.Title
            padding="px-5 py-4"
            title={
              forStep ? `A bot for step ${step}` : `Add bots to ${name}'s team`
            }
            onClose={onClose}
            closable
          />
          <div className="flex flex-col gap-2 px-5 py-3 border-b dr-role-hairline">
            <div className="flex flex-row items-center justify-between gap-3">
              <SegmentedControl
                size="sm"
                ariaLabel="Where the bot comes from"
                value={src}
                onChange={setSrc}
                options={[
                  { value: "yours", label: "Your bots" },
                  { value: "registry", label: "Registry" },
                ]}
              />
              <Button3 size="sm" onClick={onMake}>
                + Make a new bot
              </Button3>
            </div>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={
                src === "registry" ? "Search the registry" : "Search your bots"
              }
              ariaLabel="Search bots to add"
            />
            <div className="grid grid-cols-2 gap-2">
              <SelectInput
                size="sm"
                ariaLabel="Connections"
                value={provider}
                onChange={setProvider}
                options={[
                  { value: "all", label: "All connections" },
                  ...providers.map((p) => ({ value: p, label: p })),
                ]}
              />
              <SelectInput
                size="sm"
                ariaLabel="Skills"
                value={skill}
                onChange={setSkill}
                options={[
                  { value: "all", label: "All skills" },
                  ...skills.map((k) => ({ value: k, label: k })),
                ]}
              />
            </div>
          </div>
          <SettingsModal.Body padding="px-5 py-4">
            <div className="flex flex-col gap-2" data-testid="add-bots-list">
              {src === "registry" && error ? (
                <Caption block>{error}</Caption>
              ) : null}
              {choices.length ? (
                choices
                  .slice(0, shown)
                  .map((c) => (
                    <BotChoice
                      key={c.key}
                      bot={c}
                      control={
                        forStep ? (
                          <Button2
                            size="sm"
                            title={c.registry ? "Get and use" : "Use here"}
                            ariaLabel={`Use ${c.name} here`}
                            onClick={() => onUse && onUse(c)}
                          />
                        ) : (
                          <Checkbox
                            checked={picked.includes(c.key)}
                            onChange={() => toggle(c)}
                            ariaLabel={`Add ${c.name}`}
                          />
                        )
                      }
                    />
                  ))
              ) : (
                <Card variant="outline" padding="p-3">
                  <Caption block>
                    {(src === "yours" ? mine : registry) === null
                      ? "Loading…"
                      : filtered
                        ? "No bots match these filters."
                        : src === "registry"
                          ? "Nothing in the registry matches."
                          : "All your bots are on this team already."}
                  </Caption>
                </Card>
              )}
              {choices.length > shown ? (
                <div>
                  <Button3 size="sm" onClick={() => setShown(shown + PAGE)}>
                    Show 20 more
                  </Button3>
                </div>
              ) : null}
            </div>
          </SettingsModal.Body>
          <SettingsModal.Footer
            note={
              forStep
                ? `It joins ${name}'s team and takes step ${step}.`
                : picked.length
                  ? `${picked.length} ticked`
                  : "Tick the bots to add"
            }
          >
            <Button2 title="Cancel" onClick={onClose} />
            {forStep ? null : (
              <Button disabled={picked.length === 0} onClick={add}>
                {picked.length ? `Add ${picked.length} to team` : "Add to team"}
              </Button>
            )}
          </SettingsModal.Footer>
        </SettingsModal>
      </div>
    </Modal>
  );
};

export default AddBotsWindow;
