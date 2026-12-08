import { createContext } from "react";

/**
 * Where the Lead conversation is laid out (DASH-291): "modal" (the large
 * window) or "rail" (the Planner rail). Read by what's drawn inside it —
 * the chat drops its avatars in the rail, a build says where its log is.
 */
export const LeadLayoutContext = createContext("modal");

export default LeadLayoutContext;
