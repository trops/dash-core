import { useContext, useMemo } from "react";
import { AppContext } from "../../../Context/App/AppContext";
import { appsFrom } from "./apps";
import { useKnownServers, useMcpCatalog } from "../../AppPages/mcpCatalog";

/** Every app Settings › Connections lists, once each. */
export function useApps() {
  const { dashApi } = useContext(AppContext) || {};
  const catalog = useMcpCatalog(dashApi);
  const known = useKnownServers(dashApi);
  return useMemo(() => appsFrom(catalog, known), [catalog, known]);
}
