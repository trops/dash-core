import { useEffect, useRef } from "react";
import { saveRecent, watchUnsaved } from "../../utils/unsavedWork";

/**
 * Saves a conversation as it goes, a moment after it changes, like a plan
 * conversation. Dash waits for it before it closes (unsavedWork).
 *
 * @param {{ askId: { current: string|null }, messages: object[],
 *   loaded: boolean, busy: boolean, bgBusy: boolean }} conversation
 *   busy: an answer is still coming; bgBusy: a run outside the app still
 *   writes this conversation, so it isn't saved over
 */
export function useConversationSave({ askId, messages, loaded, busy, bgBusy }) {
  // Set as it renders, so there's no gap between "busy" and "not saved".
  const savedMessages = useRef(null);
  const unsaved = useRef(() => false);
  unsaved.current = () =>
    busy ||
    (loaded &&
      !bgBusy &&
      !!askId.current &&
      savedMessages.current !== messages);
  useEffect(() => watchUnsaved(() => unsaved.current()), []);

  useEffect(() => {
    if (!loaded || !askId.current || bgBusy) return undefined;
    const t = setTimeout(() => {
      savedMessages.current = messages;
      saveRecent({ id: askId.current, conversation: { messages } });
    }, 300);
    return () => clearTimeout(t);
  }, [askId, loaded, messages, bgBusy]);
}
