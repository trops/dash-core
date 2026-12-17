/**
 * BotPageModal — the bot page in a large modal, from the Bots panel or a
 * notification (app-navigation NAV-016 AC5).
 */
import React from "react";
import "@testing-library/jest-dom";
import { act, render, screen, fireEvent, within } from "@testing-library/react";

let mockPageProps;
jest.mock("./BotPage", () => ({
  BotPage: (props) => {
    mockPageProps = props;
    return (
      <div>
        page for {props.botId} on {props.initialTab}
        <button onClick={() => props.onDirtyChange(true)}>make-dirty</button>
        <button onClick={props.onClose}>page-close</button>
        <button onClick={() => props.onDeleted(props.botId)}>
          page-deleted
        </button>
        {props.onOpenInBotsView ? (
          <button onClick={() => props.onOpenInBotsView({ id: 7 }, "b1")}>
            page-bots-view
          </button>
        ) : null}
      </div>
    );
  },
}));

let mockDashTeamProps;
jest.mock("./DashTeamPage", () => ({
  DashTeamPage: (props) => {
    mockDashTeamProps = props;
    return (
      <div>
        dash team on {props.initialTab}
        <button onClick={props.onClose}>team-close</button>
        <button onClick={() => props.onDirtyChange(true)}>team-dirty</button>
      </div>
    );
  },
}));

let mockModalProps;
jest.mock("@trops/dash-react", () => {
  const actual = jest.requireActual("@trops/dash-react");
  return {
    ...actual,
    Modal: (props) => {
      mockModalProps = props;
      return props.isOpen ? (
        <div data-testid="modal">{props.children}</div>
      ) : null;
    },
  };
});

import { BotPageModal } from "./BotPageModal";

// Like DashboardStage: holds the request, clears it on close.
let ask;
function Host({ initial, onClose, ...extra }) {
  const [request, setRequest] = React.useState(initial);
  ask = (r) => act(() => setRequest(r));
  return (
    <BotPageModal
      request={request}
      onClose={() => {
        onClose();
        setRequest(null);
      }}
      {...extra}
    />
  );
}

function setup(request = { botId: "b1", tab: "settings" }, extra = {}) {
  const onClose = jest.fn();
  render(<Host initial={request} onClose={onClose} {...extra} />);
  return { onClose };
}

test("nothing to show without a request", () => {
  setup(null);
  expect(screen.queryByTestId("modal")).toBeNull();
});

test("shows the asked-for bot on the asked-for tab", () => {
  setup();
  expect(screen.getByText("page for b1 on settings")).toBeInTheDocument();
});

test("opens on the conversation by default", () => {
  setup({ botId: "b1" });
  expect(screen.getByText("page for b1 on activity")).toBeInTheDocument();
});

test("the page's close closes the modal", () => {
  const { onClose } = setup();
  fireEvent.click(screen.getByText("page-close"));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("bot-page-modal")).toBeNull();
});

test("deleting the bot closes the modal", () => {
  const { onClose } = setup();
  fireEvent.click(screen.getByText("page-deleted"));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("Escape or a click outside with unsaved edits asks, like ✕ (DASH-287)", () => {
  const { onClose } = setup();
  fireEvent.click(screen.getByText("make-dirty"));
  act(() => mockModalProps.setIsOpen(false));
  expect(onClose).not.toHaveBeenCalled();
  const confirm = screen.getByTestId("confirmation-modal");
  expect(
    within(confirm).getByText("Discard unsaved changes?"),
  ).toBeInTheDocument();
  fireEvent.click(within(confirm).getByText("Cancel"));
  expect(screen.getByTestId("bot-page-modal")).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  act(() => mockModalProps.setIsOpen(false));
  fireEvent.click(
    within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("clicking outside with nothing unsaved closes it", () => {
  const { onClose } = setup();
  act(() => mockModalProps.setIsOpen(false));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("another bot while there are unsaved edits asks first; Cancel keeps them", () => {
  setup();
  fireEvent.click(screen.getByText("make-dirty"));
  ask({ botId: "b2", tab: "conversation" });
  const confirm = screen.getByTestId("confirmation-modal");
  expect(
    within(confirm).getByText("Discard unsaved changes?"),
  ).toBeInTheDocument();
  expect(screen.getByText("page for b1 on settings")).toBeInTheDocument();
  fireEvent.click(within(confirm).getByText("Cancel"));
  expect(screen.getByText("page for b1 on settings")).toBeInTheDocument();
});

test("Discard shows the new bot, and clicking outside works again", () => {
  const { onClose } = setup();
  fireEvent.click(screen.getByText("make-dirty"));
  ask({ botId: "b2", tab: "conversation" });
  fireEvent.click(
    within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
  );
  expect(screen.getByText("page for b2 on conversation")).toBeInTheDocument();
  act(() => mockModalProps.setIsOpen(false));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("another bot with nothing unsaved just swaps", () => {
  setup();
  ask({ botId: "b2", tab: "activity" });
  expect(screen.getByText("page for b2 on activity")).toBeInTheDocument();
  expect(screen.queryByTestId("confirmation-modal")).toBeNull();
});

test("Open in Bots view closes the modal first", () => {
  const onOpenInBotsView = jest.fn();
  const { onClose } = setup(undefined, { onOpenInBotsView });
  fireEvent.click(screen.getByText("page-bots-view"));
  expect(onClose).toHaveBeenCalled();
  expect(onOpenInBotsView).toHaveBeenCalledWith({ id: 7 }, "b1");
});

test("with no host handler, Used in › Open asks the app to open that dashboard's team (DASH-338)", () => {
  const heard = jest.fn();
  window.addEventListener("dash:open-bots-view", heard);
  const { onClose } = setup();
  mockPageProps.onOpenInBotsView({ id: 7 }, "b1");
  window.removeEventListener("dash:open-bots-view", heard);
  expect(onClose).toHaveBeenCalled();
  expect(heard.mock.calls[0][0].detail).toEqual({
    workspaceId: 7,
    botId: null,
  });
});

describe("the Dash team (consolidation Phase 4a)", () => {
  test("a Dash team request shows its page on the asked-for tab", () => {
    setup({ dashTeam: true, tab: "settings" });
    expect(screen.getByText("dash team on settings")).toBeInTheDocument();
    expect(screen.queryByText(/page for/)).toBeNull();
  });

  test("unsaved role edits keep a click outside from closing it", () => {
    const { onClose } = setup({ dashTeam: true, tab: "settings" });
    fireEvent.click(screen.getByText("team-dirty"));
    act(() => mockModalProps.setIsOpen(false));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("dash team on settings")).toBeInTheDocument();
  });

  test("the Dash team opens on its Settings; it has no conversation of its own (release 6b)", () => {
    setup({ dashTeam: true });
    expect(mockDashTeamProps.initialTab).toBe("settings");
    expect(mockDashTeamProps.onOpenPlan).toBeUndefined();
  });
});

describe("the Bot settings window's hosts (DASH-287)", () => {
  test("a host's pageProps reach the page; deleted and dirty reach the host too", () => {
    const onDeleted = jest.fn();
    const onDirtyChange = jest.fn();
    const actions = <button>host-action</button>;
    setup(
      { botId: "b1", tab: "activity" },
      { pageProps: { actions, onDeleted, onDirtyChange } },
    );
    expect(mockPageProps.actions).toBe(actions);
    fireEvent.click(screen.getByText("make-dirty"));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByText("page-deleted"));
    expect(onDeleted).toHaveBeenCalledWith("b1");
    // Closed: the host hears nothing is unsaved.
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  test("the window is the mockup's size; a Dash team page keeps the old one", () => {
    setup({ botId: "b1" });
    expect(mockModalProps.width).toBe("w-[min(1160px,calc(100vw-32px))]");
    expect(mockModalProps.height).toBe("h-[min(844px,calc(100vh-56px))]");
  });

  test("Cancel on another bot tells the host it's still unsaved", () => {
    const onDirtyChange = jest.fn();
    setup({ botId: "b1", tab: "settings" }, { pageProps: { onDirtyChange } });
    fireEvent.click(screen.getByText("make-dirty"));
    ask({ botId: "b2" });
    onDirtyChange.mockClear();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Cancel"),
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });
});
