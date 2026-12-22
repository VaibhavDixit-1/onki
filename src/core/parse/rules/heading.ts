import type { HeadingRule } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";
import {
  buildCard,
  contextAt,
  idAtLineEnd,
  pairFields,
} from "./card-builder.js";
import type { GenContext } from "./doc.js";
import {
  escapeRegExp,
  HEADING_RE,
  ID_TAIL_SRC,
  splitTitleTags,
} from "./patterns.js";

/**
 * `## Title MARKER`, or `## Title` followed by a line holding only `MARKER`.
 * The back is everything below until a heading of the same or higher level or
 * the end delimiter; nested headings belong to the back.
 */
export function generateHeading(rule: HeadingRule, ctx: GenContext): RuleCard[] {
  const { doc } = ctx;
  const marker = escapeRegExp(rule.marker);
  const markerOnHeading = new RegExp(
    String.raw`^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*${marker}(?:${ID_TAIL_SRC})?[ \t]*$`,
    "u",
  );
  const plainHeading = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+\^(\d{13}))?[ \t]*$/;
  const endToken = rule.end.trim();
  const cards: RuleCard[] = [];

  for (let i = 0; i < doc.n; i++) {
    if (doc.isBlocked(i) || ctx.isClaimed(i)) continue;

    let match = markerOnHeading.exec(doc.t(i));
    let bodyFrom = i + 1;
    if (!match) {
      if (doc.t(i + 1).trim() !== rule.marker.trim()) continue;
      match = plainHeading.exec(doc.t(i));
      if (!match) continue;
      bodyFrom = i + 2;
    }

    const level = (match[1] ?? "").length;
    const { tags, title } = splitTitleTags(match[2] ?? "");
    if (!title) continue;

    let lastContent = -1;
    let endLine = -1;
    for (let k = bodyFrom; k < doc.n; k++) {
      const text = doc.t(k).trim();
      if (!doc.isBlocked(k)) {
        if (endToken && text === endToken) {
          endLine = k;
          break;
        }
        const heading = HEADING_RE.exec(doc.t(k));
        if (heading && (heading[1] ?? "").length <= level) break;
      }
      if (text) lastContent = k;
    }
    if (lastContent < 0) continue;

    const back = doc.lines.slice(bodyFrom, lastContent + 1).join("\n").trim();
    const lastLine = endLine >= 0 ? endLine : lastContent;
    cards.push(
      buildCard(ctx, rule, {
        context: contextAt(ctx.headings, i, level),
        extraTags: tags,
        firstLine: i,
        identity: idAtLineEnd(doc, i),
        idStyle: "inline",
        lastLine,
        pairs: pairFields(rule, [title, back]),
        startOffset: doc.s(i),
      }),
    );
    i = lastLine;
  }
  return cards;
}
