/** connectMcpServer — only a server that answered is saved, as one app. */
import { connectMcpServer } from "./connectMcpServer";

const setup = (answer = {}) => {
  const api = {
    mcpAuthorize: jest.fn((n, c, k, ok) => ok({}, answer)),
    mcpStartServer: jest.fn((n, c, k, ok) => ok({}, answer)),
    mcpStopServer: jest.fn(),
    saveProvider: jest.fn((a, n, d, ok) => ok({}, {})),
  };
  return api;
};
const http = { transport: "streamable_http", url: "https://x" };
const args = (dashApi, mcpConfig, more) => ({
  dashApi,
  appId: "app",
  server: { type: "notion", mcpConfig },
  name: "Notion",
  credentials: {},
  ...more,
});

it("signs in under the test name its saved connection takes over", async () => {
  const api = setup();
  const config = { ...http, auth: "oauth" };
  await connectMcpServer(args(api, config));
  expect(api.mcpAuthorize.mock.calls[0].slice(0, 3)).toEqual([
    "__test__notion",
    config,
    {},
  ]);
  expect(api.saveProvider.mock.calls[0][2]).toMatchObject({
    providerType: "notion",
    mcpConfig: config,
  });
});

it("saves nothing when the server refuses or it's cancelled", async () => {
  const no = setup({ error: true, message: "401" });
  await expect(connectMcpServer(args(no, http))).rejects.toThrow("401");
  expect(no.saveProvider).not.toHaveBeenCalled();
  const late = setup();
  await connectMcpServer(args(late, http, { isCancelled: () => true }));
  expect(late.mcpStopServer).toHaveBeenCalled();
  expect(late.saveProvider).not.toHaveBeenCalled();
});
