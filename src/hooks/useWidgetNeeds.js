import { useEffect, useState } from "react";
import { ComponentManager } from "../ComponentManager";
import { loadWidgetNeeds } from "../utils/widgetNeeds";
import { useWidgetRegistryVersion } from "./useWidgetRegistryVersion";

/** Keeps the widgets' connection needs loaded → a counter that goes up each
 * time they were read, for what's drawn from them. */
export function useWidgetNeeds() {
  const widgets = useWidgetRegistryVersion();
  const [read, setRead] = useState(0);
  useEffect(() => {
    let alive = true;
    loadWidgetNeeds(() => ComponentManager.componentMap()).then(() => {
      if (alive) setRead((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [widgets]);
  return read;
}
