/**
 * Copy text to the clipboard; resolves to whether it worked (DASH-183).
 * The app's own clipboard first (mainApi.clipboard: Electron's, which needs
 * no permission — navigator.clipboard is refused by the app's permission
 * handler, so the button copies nothing), then the browser's, then a hidden
 * text box and the copy command. Every Copy button uses this (or useCopy).
 */
export async function copyText(text) {
  const t = String(text == null ? "" : text);
  try {
    const app =
      typeof window !== "undefined" && window.mainApi
        ? window.mainApi.clipboard
        : null;
    if (app && typeof app.writeText === "function") {
      if ((await app.writeText(t)) !== false) return true;
    }
  } catch (_e) {
    // Try the next way.
  }
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch (_e) {
    // Not allowed here: try the next way.
  }
  return copyWithCommand(t);
}

/** The old way: select the text in a hidden box and copy it. */
function copyWithCommand(t) {
  if (typeof document === "undefined" || !document.body) return false;
  const box = document.createElement("textarea");
  box.value = t;
  box.setAttribute("readonly", "");
  box.style.position = "fixed";
  box.style.top = "-1000px";
  box.style.opacity = "0";
  document.body.appendChild(box);
  try {
    box.focus();
    box.select();
    return typeof document.execCommand === "function"
      ? !!document.execCommand("copy")
      : false;
  } catch (_e) {
    return false;
  } finally {
    document.body.removeChild(box);
  }
}
