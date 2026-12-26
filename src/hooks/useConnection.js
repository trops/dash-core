import { useContext } from "react";
import { WidgetContext } from "../Context/WidgetContext";
import { namedNeed, needFor } from "../utils/widgetConnections";
import { useMcpProvider } from "./useMcpProvider";

/**
 * useConnection — a widget's connection, by the ID in its config's
 * `connections` (mcp-providers PRD, 2026-12-26). Dash works out how to reach
 * it and which of the user's connections it is.
 *
 * @param {string} id  e.g. "slack-mcp-server"
 * @param {string} [name]  which one, when the config lists it more than once
 *   ("Work")
 * @param {object} [options]  useMcpProvider's
 * @returns the same as useMcpProvider: { isConnected, tools, callTool, … }
 */
export const useConnection = (id, name = null, options = {}) => {
  const [slot, opts] =
    name && typeof name === "object" ? [null, name] : [name, options];
  const declared = useContext(WidgetContext)?.widgetData?.providers;
  const need = needFor(declared, id, slot) || namedNeed({ id, name: slot });
  return useMcpProvider(need ? need.type : id, { ...opts, need });
};
