import { createContext } from "react";

/**
 * Where a job opens from inside the Planner rail (DASH-291): its job sheet
 * — ({ jobId, stepId? }) => void. Outside the rail (null), on the Jobs page.
 */
export const OpenJobContext = createContext(null);

export default OpenJobContext;
