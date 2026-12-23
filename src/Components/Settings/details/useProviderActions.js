import { useContext, useState } from "react";
import { AppContext } from "../../../Context/App/AppContext";
import { connectionErrorText } from "../../../utils/connectionErrorText";
import { reconnectProvider } from "../../Issues/issueActions";
import { withoutProvidersPageTip } from "../../Issues/issueText";

// Servers are kept apart by workspace (mcpServerKey): a test of unsaved
// values has one of its own.
const TEST_ONLY = "connection-test";

/**
 * useProviderActions — what a provider's detail runs (moved from the old
 * ProviderDetail, DASH-298): Test connection (an MCP server, a WebSocket),
 * Authorize / Sign in with its sign-in command, and Reconnect.
 *
 * Test connection never stops a server your dashboards are using: if the
 * provider is already connected, it's reported as is. Only a server the
 * test itself started is stopped afterwards. Unsaved values are always
 * tried, on a connection of the test's own (TEST_ONLY), so what's running
 * keeps running and can't answer for them. A test saves nothing.
 *
 * @returns {{ testing, testResult, tools,
 *   test(creds?, { mcpConfig?, wsConfig?, unsaved? }), authorizing,
 *   authResult, authorize(), reconnecting, reconnectNote, reconnect() }}
 *   `tools`: the tools the last good MCP test found (null until one).
 */
export function useProviderActions({
  providerName,
  provider,
  authCommand = null,
}) {
  const appContext = useContext(AppContext);
  const dashApi = appContext && appContext.dashApi;
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [tools, setTools] = useState(null);
  const [authorizing, setAuthorizing] = useState(false);
  const [authResult, setAuthResult] = useState(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectNote, setReconnectNote] = useState("");
  const cls = provider && provider.providerClass;

  const found = (list, message) => {
    setTools(list);
    setTestResult({ success: true, tools: list, message });
    setTesting(false);
  };
  const failed = (message) => {
    setTestResult({ success: false, message });
    setTesting(false);
  };

  const startTestServer = (creds, { mcpConfig, unsaved } = {}) => {
    const scope = unsaved ? [TEST_ONLY] : [];
    dashApi.mcpStartServer(
      providerName,
      mcpConfig || provider.mcpConfig,
      creds,
      (event, result) => {
        if (result.error) return failed(result.message);
        const list = result.tools || [];
        found(list, `Connected. ${list.length} tools.`);
        // Only the test was using it — stop it again.
        dashApi.mcpStopServer(
          providerName,
          () => {},
          () => {},
          ...scope,
        );
      },
      (event, err) => failed((err && err.message) || "Connection failed"),
      ...scope,
    );
  };

  const testMcp = (creds, options = {}) => {
    if (!dashApi || !provider || !provider.mcpConfig || !providerName) return;
    setTesting(true);
    setTestResult(null);
    const useCreds = creds || provider.credentials;
    if (options.unsaved || typeof dashApi.mcpGetServerStatus !== "function") {
      startTestServer(useCreds, options);
      return;
    }
    dashApi.mcpGetServerStatus(
      providerName,
      (event, status) => {
        if (status && status.status === "connected") {
          const list = status.tools || [];
          found(list, `Connected and in use. Found ${list.length} tools.`);
          return;
        }
        startTestServer(useCreds);
      },
      () => startTestServer(useCreds),
    );
  };

  const testWs = async (creds, { wsConfig } = {}) => {
    const wsApi = dashApi && dashApi.api && dashApi.api.webSocket;
    const wc = wsConfig || (provider && provider.wsConfig) || {};
    if (!wsApi || !wc.url || !providerName) return;
    setTesting(true);
    setTestResult(null);
    // Its own connection: under the provider's name it would reuse, then
    // close, the socket the provider's widgets are using.
    const testName = `${providerName} (connection test)`;
    const startTime = Date.now();
    try {
      const result = await wsApi.connect(testName, {
        url: wc.url,
        headers: wc.headers || null,
        subprotocols: wc.subprotocols || null,
        credentials: creds || provider.credentials || null,
      });
      if (result.error) {
        failed(
          connectionErrorText(result.message, wc.url) || "Connection failed",
        );
      } else {
        setTestResult({
          success: true,
          message: `Connected in ${Date.now() - startTime}ms`,
        });
        setTesting(false);
      }
      await wsApi.disconnect(testName).catch(() => {});
    } catch (err) {
      failed(
        connectionErrorText(err && err.message, wc.url) || "Connection failed",
      );
    }
  };

  const test = (creds, options) =>
    cls === "websocket" ? testWs(creds, options) : testMcp(creds, options);

  // `creds`: what's typed in the detail (else what's saved).
  const authorize = (creds) => {
    if (!dashApi || !provider || !provider.mcpConfig || !authCommand) return;
    setAuthorizing(true);
    setAuthResult(null);
    dashApi.mcpRunAuth(
      provider.mcpConfig,
      creds || provider.credentials,
      authCommand,
      (event, result) => {
        if (result.error) {
          setAuthResult({ success: false, message: result.message });
        } else {
          setAuthResult({ success: true, message: "Authorized!" });
          // Signed in here: a provider from a profile is set up now.
          if (provider.needsSetup) {
            const pApi = window.mainApi && window.mainApi.providers;
            const appId =
              appContext.credentials && appContext.credentials.appId;
            if (pApi && pApi.markSetUp && appId) {
              Promise.resolve(pApi.markSetUp(appId, providerName))
                .then(
                  () =>
                    appContext.refreshProviders &&
                    appContext.refreshProviders(),
                )
                .catch(() => {});
            }
          }
        }
        setAuthorizing(false);
      },
      (event, err) => {
        setAuthResult({
          success: false,
          message: (err && err.message) || "Authorization failed",
        });
        setAuthorizing(false);
      },
    );
  };

  const reconnect = async () => {
    setReconnecting(true);
    setReconnectNote("");
    const res = await reconnectProvider(dashApi, providerName, provider);
    setReconnecting(false);
    setReconnectNote(
      res.ok
        ? "It started again."
        : `It didn't start: ${withoutProvidersPageTip(res.message)}`,
    );
  };

  return {
    testing,
    testResult,
    tools,
    test,
    authorizing,
    authResult,
    authorize,
    reconnecting,
    reconnectNote,
    reconnect,
  };
}

export default useProviderActions;
