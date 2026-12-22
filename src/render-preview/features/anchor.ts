import type { Feature, Match } from "../feature.js";

// Matches the 13-digit card id written after a card, e.g. `^1234567890123`.
const ID_RE = /\^\d{13}\b/g;

export const anchor: Feature = {
  id: "anchor",
  scope: "text",
  detect(source: string): Match[] {
    const matches: Match[] = [];
    for (const m of source.matchAll(ID_RE)) {
      const idx = m.index ?? 0;
      matches.push({
        start: idx,
        end: idx + m[0].length,
        el: { cls: "ff-anchor", text: "·", title: m[0] },
      });
    }
    matches.sort((a, b) => a.start - b.start);
    return matches;
  },
};
