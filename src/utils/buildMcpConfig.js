/**
 * buildMcpConfig — the mcpConfig a custom / edited MCP server saves: the
 * old Edit connection form's (CustomMcpServerForm) and How it connects'
 * Edit… (screen map 41, DASH-342) save through it, so both write the same.
 */
/**
 * Build an mcpConfig object from the current form state.
 *
 * `baseConfig` is the existing mcpConfig this save is derived from (either a
 * catalog entry's config or the saved provider's current config). Fields the
 * form doesn't render (argsMapping, staticEnv, tokenRefresh, etc.) are copied
 * through so editing a provider never drops them.
 */
export function buildMcpConfig(
  transport,
  {
    command,
    args,
    envMappingRows,
    url,
    headerRows,
    authType = "apiKey",
    oauthScopes = "",
    oauthClientId = "",
    oauthClientSecret = "",
  },
  baseConfig = {},
) {
  // Built-in providers (e.g. Web Fetch) run inside Dash; their config has
  // nothing the form edits, so it's kept exactly as saved.
  if (transport === "in_process") return { ...baseConfig };

  // Everything on baseConfig that the form doesn't own gets preserved.
  // `auth`/`oauth` are owned by the form's auth-type selector, so they're
  // excluded here and re-emitted below based on the current selection
  // (this is how toggling away from OAuth clears them).
  const {
    transport: _baseTransport,
    command: _baseCommand,
    args: _baseArgs,
    envMapping: _baseEnvMapping,
    url: _baseUrl,
    headerTemplate: _baseHeaderTemplate,
    headers: _baseHeaders,
    auth: _baseAuth,
    oauth: _baseOauth,
    ...passThrough
  } = baseConfig;

  if (transport === "stdio") {
    const envMapping = {};
    envMappingRows.forEach((row) => {
      const env = row.envVar.trim();
      const cred = row.credField.trim();
      if (env && cred) {
        envMapping[env] = cred;
      }
    });
    return {
      ...passThrough,
      transport: "stdio",
      command: command.trim(),
      args: args.trim().split(/\s+/).filter(Boolean),
      envMapping,
    };
  }

  // streamable_http
  const config = {
    ...passThrough,
    transport: "streamable_http",
    url: url.trim(),
  };

  if (authType === "oauth") {
    // Interactive OAuth 2.0 (SDK-native). Scopes optional; clientId/secret
    // only for servers without Dynamic Client Registration.
    config.auth = "oauth";
    // Keep what this form doesn't edit (a catalog entry's callback port and
    // its default), and only replace the fields it shows.
    const oauth = { ...(_baseOauth || {}) };
    delete oauth.scopes;
    delete oauth.clientId;
    delete oauth.clientSecret;
    if (oauthScopes.trim()) oauth.scopes = oauthScopes.trim();
    if (oauthClientId.trim()) oauth.clientId = oauthClientId.trim();
    if (oauthClientSecret.trim()) oauth.clientSecret = oauthClientSecret.trim();
    config.oauth = oauth;
    return config;
  }

  // apiKey (header template) — also the path for "none" (no headers added)
  const headerTemplate = {};
  headerRows.forEach((row) => {
    const name = row.headerName.trim();
    const value = row.headerValue.trim();
    if (name && value) {
      headerTemplate[name] = value;
    }
  });
  if (authType === "apiKey" && Object.keys(headerTemplate).length > 0) {
    config.headerTemplate = headerTemplate;
  }
  return config;
}
