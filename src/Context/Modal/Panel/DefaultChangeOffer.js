import React from "react";
import { Button2, Button3 } from "@trops/dash-react";
import { defaultChangeText } from "../../../utils/defaultChanges";

/**
 * DefaultChangeOffer — under a setting the user changed, when a revised
 * widget's default for it changed too (DASH-181, DASH-252): "Your Button
 * label is still 'My label'; the new default is 'Read v2'." with Use the new
 * one / Keep mine. Shared by every settings form.
 *
 * @param {{ key, label, value, from, to }} change  a LayoutModel defaultChanges entry
 * @param {(change, use: boolean) => void} onAnswer
 */
export const DefaultChangeOffer = ({ change, onAnswer }) => {
  if (!change || typeof onAnswer !== "function") return null;
  return (
    <div
      className="flex flex-row flex-wrap items-center gap-2 px-2 pb-2 text-xs"
      data-testid={`default-change-${change.key}`}
    >
      <span className="opacity-70">{defaultChangeText(change)}</span>
      <Button2
        size="sm"
        title="Use the new one"
        onClick={() => onAnswer(change, true)}
      />
      <Button3
        size="sm"
        title="Keep mine"
        onClick={() => onAnswer(change, false)}
      />
    </div>
  );
};

export default DefaultChangeOffer;
