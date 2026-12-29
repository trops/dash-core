import React from "react";
import { FontAwesomeIcon, SegmentedControl } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/** The pictures by name, the one shown picked (CHK-009 AC11). */
export const PictureNames = ({ pictures, at, onPick }) => (
  <SegmentedControl
    ariaLabel="Picture"
    size="md"
    value={at}
    onChange={onPick}
    options={pictures.map((p, i) => ({ value: i, label: p.label }))}
  />
);

const Arrow = ({ to, at, count, onPick }) => {
  const { hairline } = useConfigTokens();
  const i = at + to;
  return (
    <button
      type="button"
      aria-label={to < 0 ? "Previous picture" : "Next picture"}
      disabled={i < 0 || i >= count}
      onClick={() => onPick(i)}
      className={`shrink-0 flex items-center justify-center w-10 h-10 rounded-full border cursor-pointer disabled:opacity-40 disabled:cursor-default ${hairline}`}
    >
      <FontAwesomeIcon
        icon={to < 0 ? "chevron-left" : "chevron-right"}
        className="h-3.5 w-3.5"
      />
    </button>
  );
};
export const Previous = (props) => <Arrow to={-1} {...props} />;
export const Next = (props) => <Arrow to={1} {...props} />;

/** ‹ 2 of 5 › */
export const NextPrevious = (props) => {
  const { muted } = useConfigTokens();
  return (
    <div className="flex flex-row items-center gap-2">
      <Previous {...props} />
      <span className={`text-sm ${muted}`}>
        {props.at + 1} of {props.count}
      </span>
      <Next {...props} />
    </div>
  );
};
