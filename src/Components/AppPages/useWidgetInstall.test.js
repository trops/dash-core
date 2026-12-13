import React from "react";
import "@testing-library/jest-dom";
import { renderHook, act, render, screen } from "@testing-library/react";
import { useWidgetInstall } from "./useWidgetInstall";
import { InstallProgressModal } from "../Settings/details/InstallProgressModal";

// The install window as WidgetsPage shows it, for what the hook reports.
const showWindow = (progress) =>
  render(
    <InstallProgressModal
      isOpen={progress.open}
      setIsOpen={() => {}}
      widgets={progress.widgets}
      isComplete={progress.complete}
      action={progress.action}
      notes={progress.notes}
      onDone={() => {}}
    />,
  );

function setup({ zip, folder, results, fail, installed, inspect } = {}) {
  const widgets = {
    inspectLocal: jest
      .fn()
      .mockResolvedValue(inspect || { name: "weather", installed: false }),
    installLocal: fail
      ? jest.fn().mockRejectedValue(new Error("bad zip"))
      : jest.fn().mockResolvedValue(installed || true),
    loadFolder: jest.fn().mockResolvedValue(results || []),
  };
  window.mainApi = {
    dialog: {
      chooseFile: jest.fn((isFile) =>
        Promise.resolve(isFile ? (zip ?? null) : (folder ?? null)),
      ),
    },
    widgets,
  };
  const refresh = jest.fn().mockResolvedValue();
  const hook = renderHook(() => useWidgetInstall(refresh));
  return { ...hook, widgets, refresh };
}

afterEach(() => {
  delete window.mainApi;
});

describe("useWidgetInstall (app-navigation NAV-008, DASH-345)", () => {
  it("installs a ZIP: the window lists it, and the list is refreshed", async () => {
    const { result, widgets, refresh } = setup({ zip: "/tmp/weather.zip" });
    await act(async () => result.current.installFromZip());
    // The package names itself (Phase 1a-2) — main says what as.
    expect(widgets.inspectLocal).toHaveBeenCalledWith("/tmp/weather.zip");
    expect(widgets.installLocal).toHaveBeenCalledWith(
      "weather",
      "/tmp/weather.zip",
    );
    expect(refresh).toHaveBeenCalled();
    // No result to show after it: the window is the result (DASH-345).
    expect(result.current.result).toBeUndefined();
    expect(result.current.clearResult).toBeUndefined();
    expect(result.current.progress.open).toBe(true);
    expect(result.current.progress.complete).toBe(true);
    expect(result.current.progress.widgets[0].status).toBe("installed");
  });

  it("names the installed package as the package names itself", async () => {
    const { result } = setup({
      zip: "/tmp/widgets-weather-v1.zip",
      inspect: { name: "@zz/weather", installed: false },
      installed: { installedAs: "@zz/weather" },
    });
    await act(async () => result.current.installFromZip());
    expect(result.current.progress.widgets[0]).toMatchObject({
      packageName: "@zz/weather",
      status: "installed",
    });
  });

  it("asks before replacing a package that's already installed", async () => {
    const { result, widgets } = setup({
      zip: "/tmp/slack.zip",
      inspect: { name: "@trops/slack", installed: true },
    });
    await act(async () => result.current.installFromZip());
    expect(widgets.installLocal).not.toHaveBeenCalled();
    expect(result.current.replace).toEqual({
      name: "@trops/slack",
      filepath: "/tmp/slack.zip",
    });
    await act(async () => result.current.confirmReplace());
    expect(widgets.installLocal).toHaveBeenCalledWith(
      "@trops/slack",
      "/tmp/slack.zip",
    );
    expect(result.current.replace).toBeNull();
  });

  it("keeping the installed package installs nothing", async () => {
    const { result, widgets } = setup({
      zip: "/tmp/slack.zip",
      inspect: { name: "@trops/slack", installed: true },
    });
    await act(async () => result.current.installFromZip());
    await act(async () => result.current.cancelReplace());
    expect(widgets.installLocal).not.toHaveBeenCalled();
    expect(result.current.replace).toBeNull();
    expect(result.current.progress.open).toBe(false);
  });

  it("a folder load's progress says loaded, not installed", async () => {
    const results = [{ name: "a", displayName: "A" }];
    const { result } = setup({ folder: "/tmp/w", results });
    await act(async () => result.current.loadFolder());
    expect(result.current.progress.action).toBe("load");
  });

  it("reports a failed ZIP install", async () => {
    const { result } = setup({ zip: "/tmp/x.zip", fail: true });
    await act(async () => result.current.installFromZip());
    expect(result.current.progress.widgets[0]).toMatchObject({
      status: "failed",
      error: "bad zip",
    });
  });

  // A package with no scope of its own goes under @local while signed out
  // (QA 2026-10-22): the window says so, and how to use your own name.
  it("the window says how to put an @local package under your own name", async () => {
    const { result } = setup({
      zip: "/tmp/clock.zip",
      inspect: { name: "@local/clock", installed: false },
      installed: { installedAs: "@local/clock" },
    });
    await act(async () => result.current.installFromZip());
    showWindow(result.current.progress);
    expect(screen.getByText("@local/clock")).toBeInTheDocument();
    expect(screen.getByTestId("install-notes")).toHaveTextContent(
      "To have new widgets go under your own name, sign in to the Dash registry first.",
    );
  });

  it("a registry-scoped install has no notes", async () => {
    const { result } = setup({ zip: "/tmp/weather.zip" });
    await act(async () => result.current.installFromZip());
    showWindow(result.current.progress);
    expect(screen.queryByTestId("install-notes")).toBeNull();
  });

  it("does nothing when the file dialog is cancelled", async () => {
    const { result, widgets, refresh } = setup({ zip: null });
    await act(async () => result.current.installFromZip());
    expect(widgets.installLocal).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(result.current.progress.open).toBe(false);
  });

  it("does nothing when the folder dialog is cancelled", async () => {
    const { result, widgets, refresh } = setup({ folder: null });
    await act(async () => result.current.loadFolder());
    expect(widgets.loadFolder).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(result.current.progress.open).toBe(false);
  });

  it("loads a folder of widgets", async () => {
    const results = [
      { name: "a", displayName: "A" },
      { name: "b", displayName: "B" },
    ];
    results.skipped = 1;
    const { result } = setup({ folder: "/tmp/w", results });
    await act(async () => result.current.loadFolder());
    expect(result.current.progress.complete).toBe(true);
    showWindow(result.current.progress);
    expect(screen.getByTestId("install-notes")).toHaveTextContent(
      "1 non-widget folder skipped.",
    );
    expect(result.current.progress.widgets.map((w) => w.displayName)).toEqual([
      "A",
      "B",
    ]);
  });

  it("says when a folder has no widgets", async () => {
    const { result } = setup({ folder: "/tmp/empty", results: [] });
    await act(async () => result.current.loadFolder());
    expect(result.current.progress.widgets).toEqual([
      {
        packageName: "folder",
        displayName: "No widgets found",
        status: "failed",
        error: "No widget directories found in folder.",
      },
    ]);
  });

  // Install gate (consolidation Phase 1a): a refusal says why, plainly.
  it("shows a refused ZIP's reason without the IPC wrapper", async () => {
    const { result, widgets } = setup({ zip: "/tmp/x.zip" });
    widgets.installLocal.mockRejectedValue(
      new Error(
        "Error invoking remote method 'widget:install-local': Error: x wasn't installed — it didn't pass its checks:\n- Hello: one",
      ),
    );
    await act(async () => result.current.installFromZip());
    const reason =
      "x wasn't installed — it didn't pass its checks:\n- Hello: one";
    expect(result.current.progress.widgets[0].error).toBe(reason);
  });

  it("lists each package a folder load refused, with its reason", async () => {
    const results = [{ name: "good", displayName: "Good" }];
    results.skipped = 2; // one non-widget folder + one refused
    results.refused = ["bad"];
    results.refusedReasons = {
      bad: "bad wasn't installed — it didn't pass its checks:\n- Hello: two",
    };
    const { result } = setup({ folder: "/tmp/w", results });
    await act(async () => result.current.loadFolder());
    expect(result.current.progress.widgets).toEqual([
      { packageName: "good", displayName: "Good", status: "installed" },
      {
        packageName: "bad",
        displayName: "bad",
        status: "failed",
        error:
          "bad wasn't installed — it didn't pass its checks:\n- Hello: two",
      },
    ]);
  });

  it("reads the folder load's object form (as it arrives over IPC)", async () => {
    const results = {
      widgets: [{ name: "good", displayName: "Good" }],
      skipped: 1,
      refused: ["bad"],
      refusedReasons: { bad: "bad wasn't installed" },
    };
    const { result } = setup({ folder: "/tmp/w", results });
    await act(async () => result.current.loadFolder());
    expect(result.current.progress.widgets.map((w) => w.status)).toEqual([
      "installed",
      "failed",
    ]);
  });

  it("says so when every package in a folder was refused", async () => {
    const results = [];
    results.skipped = 1;
    results.refused = ["bad"];
    results.refusedReasons = { bad: "bad wasn't installed" };
    const { result } = setup({ folder: "/tmp/w", results });
    await act(async () => result.current.loadFolder());
    expect(result.current.progress.widgets).toHaveLength(1);
    expect(result.current.progress.widgets[0].error).toBe(
      "bad wasn't installed",
    );
  });

  it("closes the progress window", async () => {
    const { result } = setup({ zip: "/tmp/weather.zip" });
    await act(async () => result.current.installFromZip());
    act(() => result.current.closeProgress());
    expect(result.current.progress.open).toBe(false);
  });
});
