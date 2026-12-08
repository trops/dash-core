import React, { useContext, useEffect, useState } from "react";
import { Button2, ConfirmationModal, useStatusTokens } from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import {
  SettingRow,
  SettingsSection,
  SwitchRow,
  useDraft,
  useDraftPart,
} from "../AppSettingsPage";
import { WidgetGrantRow } from "./WidgetGrantRow";

/**
 * Settings › Privacy & Security's two non-package views (DASH-305): the
 * security switches (Settings) and how grants work (Help), as flat
 * sections.
 */

const DISABLE_COPY = {
  enforce: {
    title: "Disable widget MCP permissions enforcement?",
    body:
      "Widgets will be able to call any MCP server with any tool or path. " +
      "Granted paths in this panel will no longer matter — the runtime gate " +
      "becomes a no-op. This is the pre-security-stack behavior. " +
      "You can re-enable any time.",
    confirmLabel: "Disable enforcement",
  },
  jit: {
    title: "Disable just-in-time consent prompts?",
    body:
      'Tool calls without an existing grant will fail silently with a "no grant" error. ' +
      "You'll need to grant in this panel manually before the widget retries. " +
      "Enforcement stays on; you just stop being prompted at runtime.",
    confirmLabel: "Disable prompts",
  },
};

/**
 * The two security flags that gate the rest of this stack, as a draft for
 * the page's Save (settings.json is re-read on every gate call, so a saved
 * change applies to new tool calls at once). Held by the page, not the
 * Settings view, so an edit outlives picking another item (DASH-305).
 * `shown`: the Settings view is the one on screen (the footer's Save shows).
 */
export function useEnforcementDraft({ shown = true } = {}) {
  const appContext = useContext(AppContext) || {};
  const settings = appContext.settings || {};
  const security = settings.security || {};
  // On unless explicitly false, as electron/utils/securityFlags.js reads it.
  const draft = useDraft({
    enforce: security.enforceWidgetMcpPermissions !== false,
    jit: security.enableJitConsent !== false,
  });
  useDraftPart("privacy-enforcement", {
    dirty: draft.dirty,
    shown,
    discard: draft.reset,
    save: async () => {
      if (!appContext.changeSettings) return;
      const updates = {};
      if ("enforce" in draft.changes)
        updates.enforceWidgetMcpPermissions = draft.changes.enforce;
      if ("jit" in draft.changes) updates.enableJitConsent = draft.changes.jit;
      appContext.changeSettings({
        ...settings,
        security: { ...security, ...updates },
      });
      draft.reset();
    },
  });
  return draft;
}

/**
 * The security switches, on the page's draft (useEnforcementDraft). Turning
 * one off asks first.
 */
export const EnforcementSettings = ({ draft }) => {
  const { muted } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const { enforce, jit } = draft.value;
  // "enforce" | "jit" while asking before turning it off.
  const [pendingDisable, setPendingDisable] = useState(null);
  const [lastTestResult, setLastTestResult] = useState(null);

  // The test's result goes after 30 seconds.
  useEffect(() => {
    if (!lastTestResult) return undefined;
    const timer = setTimeout(() => setLastTestResult(null), 30_000);
    return () => clearTimeout(timer);
  }, [lastTestResult]);

  const toggle = (flag, on) => {
    if (!on) setPendingDisable(flag);
    else draft.set(flag, true);
  };

  // One-click JIT trigger: a fake widget with no grant calls the gate, it
  // denies, JIT asks. The outcome says whether the answer was saved:
  //   "Server not connected" → granted (the gate passed; there's no
  //     test-server, which is expected)
  //   "user declined" → denied; "expired" → timeout; else unknown.
  const triggerTestJitPrompt = async () => {
    setLastTestResult({ status: "pending", message: "Waiting for response…" });
    try {
      const result = await window.mainApi?.mcp?.callTool?.(
        "test-server",
        "test_tool",
        { path: "/tmp/jit-probe.txt" },
        null,
        "@test/jit-probe",
      );
      const msg = result?.message || JSON.stringify(result || {});
      if (/server not connected/i.test(msg)) {
        setLastTestResult({
          status: "granted",
          message:
            "Granted — your response was saved as a 'live' grant for @test/jit-probe.",
        });
      } else if (/user declined/i.test(msg)) {
        setLastTestResult({
          status: "denied",
          message: "Denied — no grant written.",
        });
      } else if (/expired/i.test(msg)) {
        setLastTestResult({
          status: "timeout",
          message: "Timed out — no response within 5 minutes.",
        });
      } else {
        setLastTestResult({ status: "unknown", message: "Unexpected: " + msg });
      }
    } catch (e) {
      setLastTestResult({
        status: "error",
        message: "Test threw: " + (e?.message || String(e)),
      });
    }
  };
  const resultTone = {
    granted: statusTokens.success?.text,
    denied: statusTokens.warning?.text,
    timeout: statusTokens.warning?.text,
    unknown: statusTokens.error?.text,
    error: statusTokens.error?.text,
  };
  const testTone =
    (lastTestResult && resultTone[lastTestResult.status]) || muted;
  const copy = pendingDisable ? DISABLE_COPY[pendingDisable] : null;

  return (
    <>
      <SettingsSection
        title="Widget MCP permissions"
        testId="privacy-enforcement"
      >
        <div className="flex flex-col">
          <SwitchRow
            label="Enforce widget MCP permissions"
            description="Every widget MCP tool call goes through the runtime gate; calls without a matching grant are denied. Off: widgets can call any MCP server (legacy behavior)."
            checked={enforce}
            onChange={(on) => toggle("enforce", on)}
          />
          <SwitchRow
            label="Just-in-time consent prompts"
            description="With enforcement on, a call with no grant pauses and asks you, showing the exact tool and path. Approve once and the grant is saved. Off: denials are silent."
            checked={jit && enforce}
            disabled={!enforce}
            onChange={(on) => toggle("jit", on)}
          />
        </div>
      </SettingsSection>

      {enforce && jit ? (
        <SettingsSection title="Try it" testId="privacy-test-prompt">
          <SettingRow
            label="Test JIT consent prompt"
            description="Sends a pretend tool call from @test/jit-probe to test-server, so you see the consent prompt as it appears for real. The server lookup after it fails; that's expected."
            extra={
              lastTestResult ? (
                <span className={`text-sm ${testTone}`} role="status">
                  Last test ({lastTestResult.status}): {lastTestResult.message}
                </span>
              ) : null
            }
          >
            <Button2 title="Test prompt" onClick={triggerTestJitPrompt} />
          </SettingRow>
        </SettingsSection>
      ) : null}

      {copy ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setPendingDisable(null)}
          title={copy.title}
          message={copy.body}
          confirmLabel={copy.confirmLabel}
          variant="danger"
          onConfirm={() => {
            draft.set(pendingDisable, false);
            setPendingDisable(null);
          }}
          onCancel={() => setPendingDisable(null)}
        />
      ) : null}
    </>
  );
};

// What each row state looks like: the same WidgetGrantRow the real rows
// use, with clicks that do nothing.
const EXAMPLE_FIXTURES = [
  {
    caption: "Declared by the developer and granted by the user.",
    widgetId: "@example/notes-summarizer",
    hasManifest: true,
    grantOrigin: "declared",
    declared: {
      servers: {
        filesystem: {
          tools: ["read_file", "list_directory"],
          readPaths: ["~/Documents/notes"],
          writePaths: [],
        },
      },
    },
    granted: {
      grantOrigin: "declared",
      servers: {
        filesystem: {
          tools: ["read_file", "list_directory"],
          readPaths: ["~/Documents/notes"],
          writePaths: [],
        },
      },
    },
  },
  {
    caption: "Declared by the developer — the user hasn't decided yet.",
    widgetId: "@example/code-search",
    hasManifest: true,
    grantOrigin: null,
    declared: {
      servers: {
        github: { tools: ["search_repositories", "get_file_contents"] },
      },
    },
    granted: null,
  },
  {
    caption: "Detected by the install-time scanner and granted.",
    widgetId: "@example/file-helper",
    hasManifest: false,
    grantOrigin: "discovered",
    declared: null,
    granted: {
      grantOrigin: "discovered",
      servers: {
        filesystem: { tools: ["read_file"], readPaths: [], writePaths: [] },
      },
    },
  },
  {
    caption: "Granted manually because the widget had no manifest.",
    widgetId: "@example/legacy-widget",
    hasManifest: false,
    grantOrigin: "manual",
    declared: null,
    granted: {
      grantOrigin: "manual",
      servers: {
        filesystem: {
          tools: ["read_file", "write_file"],
          readPaths: ["~/Downloads"],
          writePaths: ["/tmp/widget-output"],
        },
      },
    },
  },
  {
    caption:
      "Granted live, when the widget triggered a tool call without a pre-existing grant (just-in-time consent prompt).",
    widgetId: "@example/just-in-time-widget",
    hasManifest: false,
    grantOrigin: "live",
    declared: null,
    granted: {
      grantOrigin: "live",
      servers: {
        filesystem: {
          tools: ["read_file"],
          readPaths: ["~/Documents/notes/today.md"],
          writePaths: [],
        },
      },
    },
  },
  {
    caption:
      "Phase 2 fs grant — widget granted access to a specific data file via JIT consent on saveData/readData.",
    widgetId: "@example/fs-domain-widget",
    hasManifest: false,
    grantOrigin: "live",
    declared: null,
    granted: {
      grantOrigin: "live",
      servers: {},
      domains: {
        fs: {
          readPaths: ["notes-state.json"],
          writePaths: ["notes-state.json"],
        },
      },
    },
  },
  {
    caption:
      "Stale grant — the widget upgraded and dropped readPaths from its manifest, but the user's grant is still present.",
    widgetId: "@example/upgraded-widget",
    hasManifest: true,
    grantOrigin: "declared",
    declared: {
      servers: {
        filesystem: { tools: ["read_file"], readPaths: [], writePaths: [] },
      },
    },
    granted: {
      grantOrigin: "declared",
      servers: {
        filesystem: {
          tools: ["read_file"],
          readPaths: ["~/Documents/old-notes"],
          writePaths: [],
        },
      },
    },
  },
];

const noop = () => {};

/**
 * How grants work per widget vs per dashboard: what a grant means, an
 * example table, and each row state drawn with the real row.
 */
export const HowItWorks = () => {
  const { muted, hairline } = useConfigTokens();
  const cell = `px-2 py-1 border-b ${hairline}`;
  return (
    <>
      <SettingsSection title="The grant is about the widget, not the dashboard">
        <div className={`flex flex-col gap-2 text-sm ${muted}`}>
          <p>
            When you grant <code>@trops/notes-summarizer</code> access to{" "}
            <code>~/Documents</code>, you&apos;re saying &quot;I trust this
            widget with this path, anywhere.&quot; Grants live one-per-widget,
            regardless of how many dashboards use it.
          </p>
          <p>
            Each dashboard scopes its servers itself: Dash starts a separate MCP
            server process per dashboard, set up with only the paths granted to
            widgets actually on that dashboard. Two dashboards using the same
            widget share the same grant; two using different widgets get
            different scopes.
          </p>
          <p>
            There&apos;s no way today to say &quot;this widget can use
            filesystem on Dashboard 1 but not Dashboard 2.&quot; To keep a
            widget from a path on one dashboard, remove it from that dashboard
            or revoke the grant.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Example"
        help="Widget A granted /Documents, widget B granted /Code."
      >
        <table className={`w-full text-sm border ${hairline}`}>
          <thead>
            <tr>
              <th className={`text-left ${cell}`}>Scenario</th>
              <th className={`text-left ${cell}`}>Dashboard 1 sees</th>
              <th className={`text-left ${cell}`}>Dashboard 2 sees</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={cell}>A on Dash 1, B on Dash 2</td>
              <td className={`${cell} font-mono`}>/Documents</td>
              <td className={`${cell} font-mono`}>/Code</td>
            </tr>
            <tr>
              <td className={cell}>A on both, B on Dash 2</td>
              <td className={`${cell} font-mono`}>/Documents</td>
              <td className={`${cell} font-mono`}>/Documents, /Code</td>
            </tr>
            <tr>
              <td className="px-2 py-1">A + B both on Dash 1</td>
              <td className="px-2 py-1 font-mono">/Documents, /Code</td>
              <td className={`px-2 py-1 ${muted}`}>(no server)</td>
            </tr>
          </tbody>
        </table>
      </SettingsSection>

      <SettingsSection title="What each row state looks like">
        <div className="flex flex-col">
          {EXAMPLE_FIXTURES.map((f) => (
            <div
              key={f.widgetId}
              className={`flex flex-col gap-1 py-2 border-b last:border-b-0 ${hairline}`}
            >
              <span className={`text-sm ${muted}`}>{f.caption}</span>
              <WidgetGrantRow
                variant="page"
                widgetId={f.widgetId}
                declared={f.declared}
                granted={f.granted}
                hasManifest={f.hasManifest}
                grantOrigin={f.grantOrigin}
                onRevokeWidget={noop}
                onRevokeServer={noop}
                onGrantManually={noop}
              />
            </div>
          ))}
        </div>
      </SettingsSection>
    </>
  );
};
