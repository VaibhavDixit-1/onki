import type { MultilineRule } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";
import {
  buildCard,
  contextAt,
  idAtLineEnd,
  pairFields,
} from "./card-builder.js";
import type { Doc, GenContext } from "./doc.js";
import {
  COMMENT_RE,
  escapeRegExp,
  HEADING_RE,
  ID_LINE_RE,
  ID_TAIL_SRC,
  TABLE_ROW_RE,
} from "./patterns.js";

interface Body {
  /** Line of the end delimiter, or -1. */
  endLine: number;
  /** Last line of the back. */
  last: number;
}

/**
 * The back runs from `from` to the end delimiter, or to a blank line (when the
 * rule allows it) or the start of another card.
 */
function scanBody(
  doc: Doc,
  from: number,
  endToken: string,
  blankEnds: boolean,
  startsCard: (line: number) => boolean,
): Body | null {
  let endLine = -1;
  if (endToken) {
    for (let j = from; j < doc.n; j++) {
      if (doc.t(j).trim() === endToken) {
        endLine = j;
        break;
      }
      if (startsCard(j)) break;
    }
  }

  let last: number;
  if (endLine >= 0) {
    last = endLine - 1;
  } else {
    let j = from;
    while (j < doc.n) {
      if (blankEnds && doc.isBlank(j)) break;
      if (startsCard(j)) break;
      j++;
    }
    last = j - 1;
  }
  while (last >= from && doc.isBlank(last)) last--;
  return last < from ? null : { endLine, last };
}

/** `front MARKER` followed by the back, or a paragraph, a line holding only `MARKER`, then the back. */
export function generateMultiline(rule: MultilineRule, ctx: GenContext): RuleCard[] {
  const { doc } = ctx;
  const endToken = rule.end.trim();
  const pattern = new RegExp(
    String.raw`^(?:[\t ]*(?:\d+[.)]|[-+*])[\t ]+)?(.*?)[ \t]*${escapeRegExp(rule.marker)}(?:${ID_TAIL_SRC})?[ \t]*$`,
    "u",
  );
  const isHeading = (j: number): boolean => HEADING_RE.test(doc.t(j));
  const markerOnly = (j: number): boolean => {
    const match = pattern.exec(doc.t(j));
    return !!match && !(match[1] ?? "").trim();
  };
  // A paragraph with a marker-only line inside it starts a card at its first line.
  const paragraphStartsCard = (j: number): boolean => {
    if (doc.isBlank(j) || (j > 0 && !doc.isBlank(j - 1))) return false;
    let k = j;
    while (k < doc.n && !doc.isBlank(k) && !(endToken && doc.t(k).trim() === endToken)) k++;
    for (let q = j + 1; q < k; q++) if (markerOnly(q)) return true;
    return false;
  };
  const startsCard = (j: number): boolean =>
    !doc.isBlocked(j) &&
    (isHeading(j) || pattern.test(doc.t(j)) || paragraphStartsCard(j));

  const cards: RuleCard[] = [];
  for (let i = 0; i < doc.n; i++) {
    if (
      doc.isBlocked(i) ||
      doc.isBlank(i) ||
      isHeading(i) ||
      TABLE_ROW_RE.test(doc.t(i)) ||
      ctx.isClaimed(i)
    ) {
      continue;
    }
    const match = pattern.exec(doc.t(i));
    if (!match) continue;

    let front: string;
    let firstLine = i;
    if ((match[1] ?? "").trim()) {
      front = (match[1] ?? "").trim();
    } else {
      let k = i - 1;
      while (
        k >= 0 &&
        !doc.isBlank(k) &&
        !isHeading(k) &&
        !COMMENT_RE.test(doc.t(k)) &&
        !ID_LINE_RE.test(doc.t(k)) &&
        !doc.isBlocked(k) &&
        !ctx.isClaimed(k) &&
        !pattern.test(doc.t(k))
      ) {
        k--;
      }
      if (k === i - 1 || (i > 0 && isHeading(i - 1))) continue;
      firstLine = k + 1;
      front = doc.lines.slice(firstLine, i).join("\n").trim();
    }
    if (!front) continue;

    const body = scanBody(doc, i + 1, endToken, rule.blankEnds, startsCard);
    if (!body) continue;
    const back = doc.lines.slice(i + 1, body.last + 1).join("\n").trim();
    const lastLine = body.endLine >= 0 ? body.endLine : body.last;

    cards.push(
      buildCard(ctx, rule, {
        context: contextAt(ctx.headings, firstLine, null),
        firstLine,
        identity: idAtLineEnd(doc, i),
        idStyle: "inline",
        lastLine,
        pairs: pairFields(rule, [front, back]),
        startOffset: doc.s(firstLine),
      }),
    );
    i = lastLine;
  }
  return cards;
}
