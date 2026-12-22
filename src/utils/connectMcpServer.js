import { saveMcpProvider } from "./saveMcpProvider";
import { uniqueProviderType } from "./providerType";

const call = (run) =>
  new Promise((resolve, reject) =>
    run(
      (_e, result) =>
        result && result.error
          ? reject(new Error(result.message || "Couldn't connect."))
          : resolve(result),
      (_e, err) => reject(err instanceof Error ? err : new Error(String(err))),
    ),
  );

/** What the connect window calls: an app's MCP server, or its API. */
export const connectWith =
  ({ dashApi, appId, providers }) =>
  ({ server, via, name, credentials, isCancelled }) =>
    (via === "api" ? saveMcpProvider : connectMcpServer)({
      dashApi,
      appId,
      providers,
      server,
      name,
      type: server.type,
      credentials,
      mcpConfig: server.mcpConfig,
      isCancelled,
    });

/**
 * Connect an MCP server and save it (Settings › Connections): signs in with
 * the browser or starts it once with its fields, and saves only one that
 * answered. The sign-in is made under a test name and moves to the saved
 * connection (providerController.saveProvider).
 *
 * @param {{ server: object, isCancelled?: () => boolean }} input
 *   server: { type, mcpConfig }; no type = one of the user's own
 * @returns {Promise<{ name, type } | null>} null when cancelled meanwhile
 */
export async function connectMcpServer({
  dashApi,
  appId,
  providers = {},
  server,
  name,
  credentials,
  isCancelled = () => false,
}) {
  const { mcpConfig } = server;
  const type =
    server.type ||
    uniqueProviderType(
      name,
      Object.values(providers).map((p) => p.type),
    );
  const test = `__test__${type}`;
  if (mcpConfig.auth === "oauth" || mcpConfig.oauth) {
    await call((ok, fail) =>
      dashApi.mcpAuthorize(test, mcpConfig, credentials, ok, fail, appId),
    );
  } else {
    await call((ok, fail) =>
      dashApi.mcpStartServer(test, mcpConfig, credentials, ok, fail),
    );
    dashApi.mcpStopServer(
      test,
      () => {},
      () => {},
    );
  }
  if (isCancelled()) return null;
  return saveMcpProvider({
    dashApi,
    appId,
    providers,
    name,
    type,
    credentials,
    mcpConfig,
  });
}
