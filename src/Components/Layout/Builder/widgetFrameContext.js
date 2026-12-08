import { createContext } from "react";

/**
 * True inside a dashboard cell's frame (GridCellFrame, DASH-290): the card
 * already has the widget's title and edge, so what's drawn in the widget's
 * place (the widget guard's Paused / Stopped views) leaves out its own.
 */
export const WidgetFrameContext = createContext(false);

export default WidgetFrameContext;
