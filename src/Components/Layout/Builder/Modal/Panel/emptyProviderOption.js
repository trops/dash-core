/**
 * The picker's empty option. Choosing it means "no pick for this widget",
 * which resolves to the dashboard's, the default or the only one that fits —
 * so it names that one even while another is picked (QA §4.6).
 */
export function emptyProviderOption({
  defaultName,
  isDefault = true,
  required,
}) {
  if (defaultName) {
    return isDefault
      ? `— use default (${defaultName}) —`
      : `— use ${defaultName} —`;
  }
  return required ? "— select a connection —" : "— none —";
}
