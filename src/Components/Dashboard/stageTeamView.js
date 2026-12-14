/**
 * stageTeamView.js — where a dashboard's team shows (DASH-290), pure: the
 * team bar, on every dashboard while it's viewed (not while its layout is
 * edited), a lead-only team or none included (DASH-329: its Workflow and
 * Jobs are the dashboard's way to them).
 *
 * @param {{ popout: boolean, previewMode: boolean, workspace: object|null }} p
 * @returns {{ strip: boolean }}
 */
export function teamPlacement({
  popout = false,
  previewMode = false,
  workspace = null,
} = {}) {
  return { strip: !!(popout || previewMode) && !!workspace };
}

export default teamPlacement;
