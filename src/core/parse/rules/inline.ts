import type { InlineRule } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";
import {
  buildCard,
  contextAt,
  idAtLineEnd,
  idOnNextLine,
  pairFields,
  type Identity,
} from "./card-builder.js";
import type { GenContext } from "./doc.js";
import {
  escapeRegExp,
  HEAD_PREFIX_SRC,
  ID_TAIL_SRC,
  splitHashTags,
  TABLE_ROW_RE,
  TAG_SRC,
} from "./patterns.js";

/** `front MARKER back`, optionally followed by `#tags` and a `^id`. */
export function generateInline(rule: InlineRule, ctx: GenContext): RuleCard[] {
  const { doc } = ctx;
  const pattern = new RegExp(
    String.raw`^${HEAD_PREFIX_SRC}(.+?)[ \t]*${escapeRegExp(rule.marker)}[ \t]*(\S.*?)((?:[ \t]+${TAG_SRC})*)(?:${ID_TAIL_SRC})?[ \t]*$`,
    "u",
  );
  const cards: RuleCard[] = [];

  for (let i = 0; i < doc.n; i++) {
    const line = doc.t(i);
    if (doc.isBlocked(i) || doc.isBlank(i) || ctx.isClaimed(i)) continue;
    if (TABLE_ROW_RE.test(line)) continue;
    const match = pattern.exec(line);
    if (!match) continue;
    const front = (match[2] ?? "").trim();
    const back = (match[3] ?? "").trim();
    if (!front) continue;

    let identity: Identity;
    let lastLine = i;
    if (match[5]) {
      identity = idAtLineEnd(doc, i);
    } else {
      const next = idOnNextLine(doc, i);
      if (next) lastLine = i + 1;
      identity = next ?? { id: null, idAt: doc.e(i), idSpan: null };
    }

    cards.push(
      buildCard(ctx, rule, {
        context: contextAt(ctx.headings, i, match[1] ? (match[1].trim().length) : null),
        extraTags: splitHashTags(match[4] ?? ""),
        firstLine: i,
        identity,
        idStyle: match[5] || ctx.options.inlineId ? "inline" : "line",
        lastLine,
        pairs: pairFields(rule, [front, back]),
        startOffset: doc.s(i),
      }),
    );
  }
  return cards;
}
