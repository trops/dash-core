/**
 * widgetNeeds.js — what each installed widget needs from its connections
 * beyond what its config declares: the tools it calls and the connector it
 * was built with (and how to set up one its maker published), kept in its
 * package.json. Read once from the main process
 * and put on the registered config's `providers`, where every picker looks.
 */
let needs = {};

const plain = ({
  tools: _tools,
  connector,
  usesTools: _usesTools,
  builtWith: _builtWith,
  setup: _setup,
  ...rest
}) => (rest.named ? { ...rest, connector } : rest);

/** A widget's declared providers, with what's known about each. */
export function withNeeds(id, providers) {
  if (!Array.isArray(providers)) return providers;
  const mine = needs[id] || {};
  return providers.map((p) => {
    if (!p || typeof p !== "object" || !p.type) return p;
    const known = { ...mine[p.service], ...mine[p.type] };
    // The connection it names stands, whatever was recorded before.
    return { ...plain(p), ...known, ...(p.named ? plain(p) : {}) };
  });
}

/** Read them again, and put them on everything registered. */
export async function loadWidgetNeeds(componentMap) {
  const read = window.mainApi?.widgets?.connectionNeeds;
  if (!read) return;
  try {
    needs = (await read()) || {};
  } catch (_e) {
    return; // as before: the pickers match by service and kind
  }
  for (const [id, config] of Object.entries(componentMap() || {})) {
    if (config && Array.isArray(config.providers)) {
      config.providers = withNeeds(id, config.providers);
    }
  }
}
