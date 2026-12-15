import React from "react";
import { Checkbox, InputText, Switch } from "@trops/dash-react";

/**
 * New theme's "Name it" step: the name, why it can't be made yet, and Use
 * it for the app now. Settings › Themes' window has today's switch, on;
 * inside the Create window (lead-workspace release 8, mark 74) it's the
 * approved board's checkbox, off by default.
 */
export const NewThemeName = ({
  name,
  onName,
  problem = null,
  errorClass = "",
  useForApp,
  setUseForApp,
  checkbox = false,
}) => (
  <>
    <InputText
      value={name}
      onChange={onName}
      placeholder="Theme name"
      ariaLabel="Theme name"
    />
    {problem ? (
      <span className={`text-xs ${errorClass}`} data-testid="name-needed">
        {problem}
      </span>
    ) : null}
    {checkbox ? (
      <Checkbox
        label="Use it for the app now"
        checked={useForApp}
        onChange={(on) => setUseForApp(!!on)}
      />
    ) : (
      <Switch
        label="Use it for the app now"
        checked={useForApp}
        onChange={(on) => setUseForApp(!!on)}
      />
    )}
  </>
);

export default NewThemeName;
