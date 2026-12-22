import type { Feature, Match } from "../feature.js";

// Cloze: `==text==`, the same syntax the md-cloze rule reads.
const RE = /==([^\n=][^\n]*?)==/g;

export const cloze: Feature = {
  id: "cloze",
  scope: "text",
  detect(source: string): Match[] {
    const matches: Match[] = [];
    for (const m of source.matchAll(RE)) {
      const idx = m.index ?? 0;
      matches.push({
        start: idx,
        end: idx + m[0].length,
        el: { cls: "ff-cloze", text: m[1]! },
      });
    }
    matches.sort((a, b) => a.start - b.start);
    return matches;
  },
};
