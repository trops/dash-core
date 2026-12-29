import React from "react";

/**
 * What the Bot settings pages (DASH-287) share that isn't a component: the
 * page heading, fields, lists and stepper are dash-react's PageHead, Field,
 * OneList and NumberStepper (DASH-288).
 */

export const bold = (text) => <span className="font-semibold">{text}</span>;

// Fields in a page: 36px with 14px text (the mockup's `.input`).
export const SEARCH = "h-9 py-0 text-sm";
export const SELECT_PAD = "px-2.5 py-[7px] text-sm leading-5";
// A 32px select as wide as its words, with room for its arrow.
export const SELECT_ROOM = "pl-2.5 pr-8 py-[5px] text-sm leading-5";
