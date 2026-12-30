/**
 * jobPictures — one job's pictures in the order the work happened, for the
 * window that shows them one at a time (bot-checks CHK-009 AC11). Pure.
 */
const firstWord = (p) => String((p && p.label) || "").split(" · ")[0];

/**
 * @param {Array}    pictures  every picture the job's steps kept, in order
 * @param {function} keyOf     what makes two the same picture
 * @returns {Array} each once; only the newest "Now", and no "Before" with it
 *   (all the same screen, before the change); one taken again named by its
 *   try ("After · try 2")
 */
export function picturesInOrder(pictures, keyOf) {
  const list = pictures || [];
  const nows = list.filter((p) => p.label === "Now");
  const now = nows.length ? keyOf(nows[nows.length - 1]) : null;
  const once = [...new Map(list.map((p) => [keyOf(p), p])).values()].filter(
    (p) =>
      now === null || !["Now", "Before"].includes(p.label) || keyOf(p) === now,
  );
  const total = {};
  once.forEach((p) => (total[p.label] = (total[p.label] || 0) + 1));
  const seen = {};
  return once.map((p) => {
    if (total[p.label] < 2) return p;
    seen[p.label] = (seen[p.label] || 0) + 1;
    return { ...p, label: `${p.label} · try ${seen[p.label]}` };
  });
}

/** Where to open: the one clicked, or for a "Now" or "Before" left out, the "Now". */
export function openAt(list, picture, keyOf) {
  const at = list.findIndex((p) => keyOf(p) === keyOf(picture));
  if (at >= 0) return at;
  const now = list.findIndex((p) => firstWord(p) === "Now");
  return Math.max(now, 0);
}
