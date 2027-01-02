/**
 * The Create window (lead-workspace release 8, screen map marks 64–76):
 * one focused window, no lead tabs, Pause all, lead picker or Recents;
 * kinds → ways → each way's screen → its made screen with only Done.
 */
import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { AppContext } from "../../Context/App/AppContext";
import { CreateWindow } from "./CreateWindow";
import { setWidgetBuilderRenderer } from "../../utils/widgetBuilderRenderer";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: { componentMap: () => ({ "dash.lights.Lights": {} }) },
}));
// The conversation (LeadWorkspace) and the whole New bot / New theme
// windows have their own suites; here, what Create hands them.
const leadProps = [];
jest.mock("../LeadWorkspace/LeadWorkspace", () => ({
  LeadWorkspace: (props) => {
    leadProps.push(props);
    return (
      <div data-testid="lead-stub" data-layout={props.layout}>
        <button type="button" onClick={() => props.onPickKind("bot")}>
          pick bot
        </button>
        {props.onBotMade ? (
          <button
            type="button"
            onClick={() => props.onBotMade({ id: "b1", name: "Coder" })}
          >
            stub bot saved
          </button>
        ) : null}
        {props.onBack ? (
          <button type="button" onClick={props.onBack}>
            stub back
          </button>
        ) : null}
      </div>
    );
  },
}));
const botForms = [];
jest.mock("../Bots/NewBotModal", () => ({
  NewBotModal: (props) => {
    botForms.push(props);
    return (
      <div data-testid="bot-form-stub">
        <span>{props.withinCreate.title}</span>
        <span>{props.withinCreate.status || ""}</span>
        <button
          type="button"
          onClick={() => props.onSaved({ id: "b9", name: "Mailer" })}
        >
          create bot
        </button>
      </div>
    );
  },
}));
jest.mock("../Theme/NewTheme/NewThemeModal", () => ({
  NewThemeModal: (props) => (
    <div data-testid="theme-stub" data-within={String(!!props.withinCreate)}>
      <button
        type="button"
        onClick={() => props.onCreated({ key: "t1", name: "Autumn" })}
      >
        create theme
      </button>
    </div>
  ),
}));
jest.mock("../Bots/TeamImportReview", () => ({
  TeamImportReview: (props) => (
    <div data-testid="review-stub">
      <button type="button" onClick={() => props.onInstall({ a: 1 })}>
        review install
      </button>
    </div>
  ),
}));

const DASHES = [
  { id: "ws1", name: "Code Factory", themeKey: "blue" },
  { id: "ws2", name: "Probe" },
];
const BOTS = [
  {
    id: "b1",
    name: "Coder",
    workspaceId: "ws1",
    instructions: "Writes the code",
    model: "opus",
    skills: ["open-pr"],
  },
  { id: "lead1", name: "Code Factory Lead", workspaceId: "ws1", role: "lead" },
];

function setup(request = {}, props = {}, api = {}) {
  leadProps.length = 0;
  botForms.length = 0;
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue(BOTS),
      ...api.bots,
    },
    ...api.rest,
  };
  const onClose = jest.fn();
  const utils = render(
    <AppContext.Provider value={{ credentials: { appId: "app" } }}>
      <CreateWindow
        request={{ seq: 1, ...request }}
        onClose={onClose}
        dashboards={DASHES}
        {...props}
      />
    </AppContext.Provider>,
  );
  return { ...utils, onClose };
}

const card = (label) => screen.getByTestId(`selectable-card-${label}`);
const title = () => screen.getByRole("heading", { level: 2 });

afterEach(() => {
  delete window.mainApi;
});

describe("Create — the window and its first screen (mark 64)", () => {
  test("opens on the kinds: the Dash Lead's start in Create's layout, titled Create, with no lead tabs, Pause all, lead picker or Recents", () => {
    setup();
    expect(title()).toHaveTextContent("Create");
    const stub = screen.getByTestId("lead-stub");
    expect(stub).toHaveAttribute("data-layout", "create");
    expect(leadProps[0].request).toMatchObject({ key: "role:dashlead" });
    expect(leadProps[0].request.making).toBeUndefined();
    for (const word of ["Pause all", "Recents", "Inbox", "Running", "History"])
      expect(screen.queryByText(word)).toBeNull();
  });

  test("a kind card opens its ways; ← Back goes to the kinds again", () => {
    setup();
    fireEvent.click(screen.getByText("pick bot"));
    expect(title()).toHaveTextContent("Making a bot");
    expect(screen.getByText("How do you want to make it?")).toBeInTheDocument();
    fireEvent.click(screen.getByText("← Back"));
    expect(title()).toHaveTextContent("Create");
    expect(screen.getByTestId("lead-stub")).toBeInTheDocument();
  });

  test("✕ closes it", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByLabelText("Close"));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("Create — ways (mark 69)", () => {
  test.each([
    ["dashboard", []],
    ["bot", []],
    ["widget", ["Copy one of your widgets"]],
    ["theme", ["A theme file"]],
    ["skill", ["A skill from the registry", "Copy one of your skills"]],
  ])(
    "%s: Ask AI · Easiest, then registry, copy, blank, file; ways Dash doesn't have are dimmed",
    (kind, dimmed) => {
      setup({ making: { kind } });
      expect(title()).toHaveTextContent(/^Making an? /);
      expect(screen.getByText("Easiest")).toBeInTheDocument();
      expect(screen.getByText("Or start from")).toBeInTheDocument();
      const ways = screen
        .getAllByRole("button")
        .filter((b) =>
          (b.getAttribute("data-testid") || "").startsWith("selectable-card-"),
        );
      // Ask AI and four ways; a bot's two kinds come first (TEAM-018 AC38).
      expect(ways).toHaveLength(kind === "bot" ? 7 : 5);
      for (const d of dimmed) {
        expect(card(d)).toHaveAttribute("aria-disabled", "true");
      }
      expect(screen.queryAllByText("Not in Dash today")).toHaveLength(
        dimmed.length,
      );
    },
  );

  test("Ask AI is Create's conversation for the kind, straight on Ask AI, without a lead picker; ← Back is the ways", () => {
    setup({
      making: {
        kind: "bot",
        from: "step",
        target: { id: "ws1", name: "Code Factory" },
      },
    });
    fireEvent.click(screen.getByText("Easiest"));
    const p = leadProps[leadProps.length - 1];
    expect(p.layout).toBe("create");
    expect(p.request).toMatchObject({
      key: "role:dashlead",
      way: "ai",
      making: { kind: "bot", target: { id: "ws1", name: "Code Factory" } },
    });
    fireEvent.click(screen.getByText("stub back"));
    expect(screen.getByText("How do you want to make it?")).toBeInTheDocument();
  });

  test("Ask AI instead from a way's screen opens the conversation", () => {
    setup({ making: { kind: "dashboard" } });
    fireEvent.click(card("A blank dashboard"));
    fireEvent.click(screen.getByText("Ask AI instead"));
    expect(screen.getByTestId("lead-stub")).toBeInTheDocument();
  });
});

describe("Create — a bot from a Workflow step (mark 66, DASH-321)", () => {
  test("the blank bot is the whole New bot form inside Create; Create bot tells the step, then the made screen with only Done", async () => {
    const onMade = jest.fn();
    const { onClose } = setup({
      making: {
        kind: "bot",
        from: "step",
        target: { id: "ws1", name: "Code Factory" },
      },
      onMade,
    });
    fireEvent.click(card("A blank bot"));
    const form = botForms[botForms.length - 1];
    expect(form.request).toMatchObject({ workspaceId: "ws1" });
    expect(screen.getByText("Making a bot")).toBeInTheDocument();
    expect(screen.getByText("Goes on: Code Factory")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText("create bot"));
    });
    // The step hears the bot as soon as it's made (lands behind Create).
    expect(onMade).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b9", name: "Mailer" }),
    );
    expect(screen.getByText("Mailer is made")).toBeInTheDocument();
    expect(
      screen.getByText("Added 1 paused bot. Turn it on when you're ready."),
    ).toBeInTheDocument();
    expect(screen.queryByText("← Back")).toBeNull();
    expect(screen.queryByText("Ask AI instead")).toBeNull();
    fireEvent.click(screen.getByText("Done"));
    expect(onClose).toHaveBeenCalled();
  });

  test("copy one of your bots: its detail, then Copy opens the form filled in, on the step's dashboard", async () => {
    setup({
      making: { kind: "bot", target: { id: "ws1", name: "Code Factory" } },
    });
    fireEvent.click(card("Copy one of your bots"));
    await waitFor(() => expect(screen.getByText("Coder")).toBeInTheDocument());
    // Leads aren't listed.
    expect(screen.queryByText("Code Factory Lead")).toBeNull();
    fireEvent.click(screen.getByText("Coder"));
    expect(screen.getByText("Skills")).toBeInTheDocument();
    expect(screen.getByText("open-pr")).toBeInTheDocument();
    expect(screen.getByText("Works on now")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Copy Coder"));
    const form = botForms[botForms.length - 1];
    expect(form.request.workspaceId).toBe("ws1");
    expect(form.request.initial).toMatchObject({
      name: "Coder (copy)",
      skills: ["open-pr"],
    });
  });

  test("pick first, where second: a copy with no dashboard yet asks where, then opens the form there", async () => {
    setup({ making: { kind: "bot" } });
    fireEvent.click(card("Copy one of your bots"));
    await waitFor(() => expect(screen.getByText("Coder")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText("Copy Coder"));
    expect(screen.getByText("Where should the bot go?")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Choose Probe"));
    const form = botForms[botForms.length - 1];
    expect(form.request.workspaceId).toBe("ws2");
    expect(form.request.initial.name).toBe("Coder (Probe)");
    expect(screen.getByText("Goes on: Probe")).toBeInTheDocument();
  });

  test("a bot from the registry: Install opens today's review; with no dashboard it asks where, then installs there and tells the door", async () => {
    const onMade = jest.fn();
    const previewRegistryInstall = jest.fn().mockResolvedValue({
      previewId: "p1",
      manifest: { name: "Inbox digest" },
    });
    const installFromRegistry = jest
      .fn()
      .mockResolvedValue({ installed: [{ id: "b5", name: "Inbox digest" }] });
    setup(
      { making: { kind: "bot" }, onMade },
      {},
      {
        bots: {
          searchRegistry: jest.fn().mockResolvedValue([
            {
              ref: "@dash/inbox-digest",
              displayName: "Inbox digest",
              description: "Sums up mail",
              providerTypes: ["gmail"],
            },
          ]),
          previewRegistryInstall,
          installFromRegistry,
        },
      },
    );
    fireEvent.click(card("A bot from the registry"));
    await waitFor(() =>
      expect(screen.getByText("Inbox digest")).toBeInTheDocument(),
    );
    // The row opens its detail: the model is your default for new bots.
    fireEvent.click(screen.getByText("Inbox digest"));
    expect(screen.getByText("Your default for new bots")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Install Inbox digest"));
    });
    expect(previewRegistryInstall).toHaveBeenCalledWith(
      null,
      "@dash/inbox-digest",
    );
    fireEvent.click(screen.getByText("review install"));
    expect(screen.getByText("Where should the bot go?")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Choose Code Factory"));
    });
    expect(installFromRegistry).toHaveBeenCalledWith(
      "ws1",
      "p1",
      { a: 1 },
      null,
    );
    await waitFor(() =>
      expect(screen.getByText("Inbox digest is installed")).toBeInTheDocument(),
    );
    expect(onMade).toHaveBeenCalledWith(expect.objectContaining({ id: "b5" }));
  });
});

describe("Create — registry (mark 71)", () => {
  test("a dashboard: Install on every row; a row opens its detail with today's sections and View in registry; Install, then Done opens it", async () => {
    const installDashboardFromRegistry = jest.fn().mockResolvedValue({
      success: true,
      workspace: { id: "ws9", name: "Smart home" },
    });
    const onOpenDashboard = jest.fn();
    const pkg = {
      name: "smart-home",
      scope: "dash",
      author: "dash",
      version: "1.3.0",
      displayName: "Smart home",
      description: "Lights, heating and cameras",
      tags: ["home"],
      theme: { name: "Night mode" },
      widgets: [{ name: "Lights", id: "dash.lights.Lights" }],
      team: { members: [{ name: "Night watch" }] },
    };
    setup(
      { making: { kind: "dashboard" } },
      { onOpenDashboard },
      {
        rest: {
          registry: {
            searchDashboards: jest.fn().mockResolvedValue({ packages: [pkg] }),
          },
          dashboardConfig: {
            getDashboardPreview: jest.fn().mockResolvedValue({
              widgets: pkg.widgets,
              compatibility: { widgets: { "dash.lights.Lights": "available" } },
              providers: [{ type: "home-assistant" }],
            }),
            installDashboardFromRegistry,
          },
        },
      },
    );
    fireEvent.click(card("A dashboard from the registry"));
    await waitFor(() =>
      expect(screen.getByLabelText("Install Smart home")).toBeInTheDocument(),
    );
    expect(screen.queryByText("Use this")).toBeNull();
    fireEvent.click(screen.getByText("Smart home"));
    await waitFor(() =>
      expect(screen.getByText("Will install")).toBeInTheDocument(),
    );
    expect(
      screen.getByText("by dash · v1.3.0 · @dash/smart-home"),
    ).toBeInTheDocument();
    expect(screen.getByText("Includes theme")).toBeInTheDocument();
    expect(screen.getByText("Bots (1)")).toBeInTheDocument();
    expect(screen.getByLabelText("View in registry")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Install Smart home"));
    });
    expect(installDashboardFromRegistry).toHaveBeenCalledWith(
      "app",
      "smart-home",
      {},
    );
    expect(screen.getByText("Smart home is installed")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Done"));
    expect(onOpenDashboard).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ws9" }),
    );
  });

  test("a theme's colors are swatches named Main, Second, Highlight, Greys (three when it has no Greys)", async () => {
    setup(
      { making: { kind: "theme" } },
      {},
      {
        rest: {
          registry: {
            searchThemes: jest.fn().mockResolvedValue({
              packages: [
                {
                  name: "autumn",
                  displayName: "Autumn",
                  colors: {
                    primary: "#ea580c",
                    secondary: "#f59e0b",
                    tertiary: "#78350f",
                  },
                },
              ],
            }),
          },
        },
      },
    );
    fireEvent.click(card("A theme from the registry"));
    await waitFor(() => expect(screen.getByText("Autumn")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Autumn"));
    const sw = screen.getByTestId("create-swatches");
    expect(within(sw).getByText("Main")).toBeInTheDocument();
    expect(within(sw).getByText("Second")).toBeInTheDocument();
    expect(within(sw).getByText("Highlight")).toBeInTheDocument();
    expect(within(sw).queryByText("Greys")).toBeNull();
  });
});

describe("Create — copy one of yours (mark 72)", () => {
  test("a dashboard: its detail (theme, widgets, every bot with its role, workflow), then Copy copies its team onto the copy and saves it", async () => {
    const onDuplicateDashboard = jest.fn(async (ws, prepared) => prepared);
    let n = 0;
    const save = jest.fn(async (def) =>
      def.id ? def : { ...def, id: `copy_${++n}` },
    );
    setup(
      { making: { kind: "dashboard" } },
      { onDuplicateDashboard },
      {
        bots: {
          save,
          getTeamSettings: jest
            .fn()
            .mockResolvedValue({ workflowName: "Fix DASH bugs" }),
        },
      },
    );
    fireEvent.click(card("Copy one of your dashboards"));
    await waitFor(() =>
      expect(screen.getByText("Code Factory")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByText("Code Factory"));
    expect(screen.getByText("Theme")).toBeInTheDocument();
    expect(screen.getByText("Bots (2)")).toBeInTheDocument();
    expect(screen.getByText("Lead")).toBeInTheDocument();
    expect(screen.getByText("Step 1")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Fix DASH bugs — 1 step")).toBeInTheDocument(),
    );
    expect(screen.getByText(/The copy gets all of this/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Copy Code Factory"));
    });
    // Both bots copied onto the copy, the lead still the lead.
    const made = save.mock.calls.map((c) => c[0]).filter((d) => !d.id);
    expect(made.map((d) => [d.name, d.role])).toEqual([
      ["Coder", undefined],
      ["Code Factory Lead", "lead"],
    ]);
    const [ws, prepared] = onDuplicateDashboard.mock.calls[0];
    expect(ws).toMatchObject({ id: "ws1" });
    expect(made.every((d) => d.workspaceId === String(prepared.id))).toBe(true);
    expect(screen.getByText(`${prepared.name} is made`)).toBeInTheDocument();
  });
});

describe("Create — blanks (mark 74)", () => {
  test("a door can open straight on a blank dashboard", () => {
    setup({ making: { kind: "dashboard", from: "start" }, way: "blank" });
    expect(screen.getByTestId("create-blank-dashboard")).toBeInTheDocument();
  });

  test("a blank dashboard asks for its Name, then makes it with that name", async () => {
    const onCreateDashboard = jest
      .fn()
      .mockResolvedValue({ workspace: { id: "n1", name: "Kitchen" } });
    setup({ making: { kind: "dashboard" } }, { onCreateDashboard });
    fireEvent.click(card("A blank dashboard"));
    const create = screen.getByText("Create dashboard");
    expect(create).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Dashboard name"), {
      target: { value: "Kitchen" },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Create dashboard"));
    });
    expect(onCreateDashboard).toHaveBeenCalledWith("Kitchen");
    expect(screen.getByText("Kitchen is made")).toBeInTheDocument();
  });

  test("a blank theme is the New theme window's body inside Create, with Create's title, ← Back and its line", () => {
    setup({ making: { kind: "theme" } });
    fireEvent.click(card("A blank theme"));
    expect(screen.getByTestId("theme-stub")).toHaveAttribute(
      "data-within",
      "true",
    );
    expect(title()).toHaveTextContent("Making a theme");
    expect(screen.getByText("← Back")).toBeInTheDocument();
    fireEvent.click(screen.getByText("create theme"));
    expect(screen.getByText("Autumn is made")).toBeInTheDocument();
  });
});

describe("Create — a file (mark 73)", () => {
  test("a skill folder shows its SKILL.md name and files before Import", async () => {
    const importFolder = jest
      .fn()
      .mockResolvedValue({ skill: { name: "pr-descriptions" } });
    setup(
      { making: { kind: "skill" } },
      {},
      {
        rest: {
          dialog: {
            chooseFile: jest.fn().mockResolvedValue("/x/pr-descriptions"),
          },
          skills: {
            previewFolder: jest.fn().mockResolvedValue({
              skill: {
                name: "pr-descriptions",
                description: "Opening a pull request",
              },
              files: ["SKILL.md", "template.md"],
              problems: [],
            }),
            importFolder,
          },
        },
      },
    );
    fireEvent.click(card("A skill folder"));
    expect(screen.getByText("Import")).toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByText("Choose a folder…"));
    });
    expect(screen.getByText("pr-descriptions/")).toBeInTheDocument();
    expect(screen.getByText("Opening a pull request")).toBeInTheDocument();
    expect(screen.getByText("template.md")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText("Import"));
    });
    expect(importFolder).toHaveBeenCalledWith("/x/pr-descriptions");
    expect(
      screen.getByText("pr-descriptions is installed"),
    ).toBeInTheDocument();
  });
});

describe("Create — an empty cell's Build with AI (mark 76)", () => {
  test("opens straight on Making a widget › Ask AI for that cell, with its dashboard's lead found (no key) and no lead picker", () => {
    const cell = { workspaceId: "ws1", gridItemId: 2, cellNumber: "2.1" };
    setup({ cell });
    expect(title()).toHaveTextContent("Making a widget");
    const p = leadProps[leadProps.length - 1];
    expect(p.layout).toBe("create");
    expect(p.request).toMatchObject({ cell, way: "ai" });
    expect(p.request.key).toBeUndefined();
    // Its only way is the cell's conversation.
    expect(p.onBack).toBeNull();
  });
});

describe("Create — the Ask AI bot lands in its step (DASH-321)", () => {
  test("a bot the conversation's build saves is told to the step, as the blank bot is", async () => {
    const onMade = jest.fn();
    setup({
      making: {
        kind: "bot",
        from: "step",
        target: { id: "ws1", name: "Code Factory" },
      },
      onMade,
    });
    fireEvent.click(screen.getByText("Easiest"));
    await act(async () => {
      fireEvent.click(screen.getByText("stub bot saved"));
    });
    // The full bot, from the list.
    expect(onMade).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", instructions: "Writes the code" }),
    );
  });
});

describe("Create — a blank widget ends on its made screen (mark 69)", () => {
  const Builder = ({ onClose, setLeaveGuard }) => {
    React.useEffect(() => {
      setLeaveGuard(() => window.__leaveOk !== false);
      return () => setLeaveGuard(null);
    }, [setLeaveGuard]);
    return (
      <div data-testid="builder-stub">
        <button
          type="button"
          onClick={() => {
            onClose();
            setTimeout(
              () =>
                window.dispatchEvent(
                  new CustomEvent("dash:widget-installed", {
                    detail: { widgetName: "@ai-built/order-lookup" },
                  }),
                ),
              10,
            );
          }}
        >
          install and done
        </button>
        <button type="button" onClick={onClose}>
          close builder
        </button>
      </div>
    );
  };
  beforeEach(() => setWidgetBuilderRenderer(Builder));
  afterEach(() => {
    setWidgetBuilderRenderer(null);
    delete window.__leaveOk;
  });

  test("installed: <widget> is installed, with only Done", async () => {
    const { onClose } = setup({ making: { kind: "widget" } });
    fireEvent.click(card("A blank widget"));
    expect(
      screen.getByText("Widget Builder · Build by hand"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("install and done"));
    await waitFor(() =>
      expect(screen.getByText("order-lookup is installed")).toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Done"));
    expect(onClose).toHaveBeenCalled();
  });

  test("closed without installing: Create closes", async () => {
    jest.useFakeTimers();
    try {
      const { onClose } = setup({ making: { kind: "widget" } });
      fireEvent.click(card("A blank widget"));
      fireEvent.click(screen.getByText("close builder"));
      expect(onClose).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(3000));
      expect(onClose).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  test("← Back waits for the builder's own leave question", async () => {
    window.__leaveOk = false;
    setup({ making: { kind: "widget" } });
    fireEvent.click(card("A blank widget"));
    await act(async () => {
      fireEvent.click(screen.getByText("← Back"));
    });
    expect(screen.getByTestId("builder-stub")).toBeInTheDocument();
    window.__leaveOk = true;
    await act(async () => {
      fireEvent.click(screen.getByText("← Back"));
    });
    expect(
      screen.getByText("How do you want to make the widget?"),
    ).toBeInTheDocument();
  });
});
