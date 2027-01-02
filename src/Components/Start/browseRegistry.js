import { openCreate } from "../../utils/openCreate";

/** The registry's dashboards (or themes), in the Create window. */
export const browseRegistry = (kind = "dashboard") =>
  openCreate({ making: { kind, from: "start" }, way: "registry" });
