/**
 * stageTeamView.js — where a dashboard's team shows (DASH-290), pure:
 *   - the team strip, on a dashboard with any bot (a lead alone gets a
 *     small one), while it's viewed (not while its layout is edited);
 *   - otherwise, while viewed, quiet Team / Jobs actions in the header.
 *
 * @param {{ popout: boolean, previewMode: boolean, workspace: object|null,
 *   team: { bots?: object[] }|null }} p
 * @returns {{ strip: boolean, headerActions: boolean }}
 */
export function teamPlacement({
  popout = false,
  previewMode = false,
  workspace = null,
  team = null,
} = {}) {
  const viewing = !!(popout || previewMode) && !!workspace;
  const hasBots = !!(team && Array.isArray(team.bots) && team.bots.length);
  return { strip: viewing && hasBots, headerActions: viewing && !hasBots };
}

export default teamPlacement;
