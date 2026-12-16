/**
 * TeamSetupParts — what's left of the Team setup sheet's pieces (the
 * TeamSetup board, DASH-311). The sheet retired with DASH-337 (screen map
 * call 5 A): its "Stop and ask me before" rows are the Workflow's How it
 * runs now (mark 57); Dashboard settings › Team leaves them out.
 */

// The board's "Stop and ask me before" rows the engine can keep: a team
// setting its package declares, and whether on means "stop".
export const STOP_ROWS = [
  { name: "approvePlans", label: "Starting the work", stopWhen: true },
  { name: "mergeWhenGreen", label: "Merging", stopWhen: false },
];
