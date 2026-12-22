import { useEffect, useState } from "react";

/** The MCP catalog (credential schemas, auth commands) — loaded once. */
export function useMcpCatalog(dashApi) {
  const [catalog, setCatalog] = useState([]);
  useEffect(() => {
    if (!dashApi || typeof dashApi.mcpGetCatalog !== "function") return;
    dashApi.mcpGetCatalog(
      (event, result) => {
        if (result && result.catalog) setCatalog(result.catalog);
      },
      () => {},
    );
  }, [dashApi]);
  return catalog;
}

/** Dash's list of known MCP servers outside its catalog — loaded once. */
export function useKnownServers(dashApi) {
  const [servers, setServers] = useState([]);
  useEffect(() => {
    if (typeof dashApi?.mcpGetKnownExternalCatalog !== "function") return;
    dashApi.mcpGetKnownExternalCatalog(
      (event, result) => {
        if (result && result.servers) setServers(result.servers);
      },
      () => {},
    );
  }, [dashApi]);
  return servers;
}
