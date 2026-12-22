import type { ClozeRule } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";
import { buildCard, contextAt, idOnNextLine, pairFields } from "./card-builder.js";
import { convertCloze } from "./cloze-convert.js";
import type { GenContext } from "./doc.js";
import {
  COMMENT_RE,
  HEADING_RE,
  ID_LINE_RE,
  LIST_RE,
  TABLE_ROW_RE,
} from "./patterns.js";

const MAY_HAVE_CLOZE_RE = /==|\{/;
const TRAILING_ID_RE = /[ \t]+\^(\d{13})[ \t]*$/;

function stripLinePrefix(line: string): string {
  return line
    .replace(/^[ \t]*(?:[-+*]|\d+[.)])[ \t]+/, "")
    .replace(/^ {0,3}#{1,6}[ \t]+/, "");
}

/**
 * A paragraph, list item, heading or table-less line holding a deletion is one
 * card. With an end delimiter, everything up to it belongs to the card, so a
 * card can span several paragraphs.
 */
export function generateCloze(rule: ClozeRule, ctx: GenContext): RuleCard[] {
  const { doc } = ctx;
  const endToken = rule.end.trim();
  const holdsCloze = (line: string): boolean =>
    MAY_HAVE_CLOZE_RE.test(line) && convertCloze(line, rule, ctx.symbols).count > 0;
  const hardStop = (j: number): boolean => {
    if (j < 0 || j >= doc.n) return true;
    const line = doc.t(j);
    return (
      doc.isBlank(j) ||
      HEADING_RE.test(line) ||
      LIST_RE.test(line) ||
      TABLE_ROW_RE.test(line) ||
      COMMENT_RE.test(line) ||
      ID_LINE_RE.test(line) ||
      doc.isBlocked(j) ||
      ctx.isClaimed(j) ||
      (endToken !== "" && line.trim() === endToken)
    );
  };

  const cards: RuleCard[] = [];
  let covered = -1;
  for (let i = 0; i < doc.n; i++) {
    const first = doc.t(i);
    if (
      i <= covered ||
      doc.isBlocked(i) ||
      doc.isBlank(i) ||
      ID_LINE_RE.test(first) ||
      ctx.isClaimed(i) ||
      !holdsCloze(first)
    ) {
      continue;
    }

    const headingMatch = HEADING_RE.exec(first);
    const isList = LIST_RE.test(first);
    const isRow = TABLE_ROW_RE.test(first);
    let start = i;
    let end = i;
    if (!headingMatch && !isRow) {
      if (!isList) while (!hardStop(start - 1)) start--;
      while (!hardStop(end + 1)) end++;
    }

    let id: number | null = null;
    let idSpan: readonly [number, number] | null = null;
    let contentEnd = end;
    let lastLine = end;

    if (endToken) {
      let j = end + 1;
      if (ID_LINE_RE.test(doc.t(j))) j++;
      let seenBlank = false;
      let found = -1;
      for (; j < doc.n; j++) {
        const text = doc.t(j).trim();
        if (text === endToken) {
          found = j;
          break;
        }
        if (!text) {
          seenBlank = true;
          continue;
        }
        if (doc.isBlocked(j)) continue;
        if (HEADING_RE.test(doc.t(j))) break;
        if (seenBlank && holdsCloze(doc.t(j))) break;
      }
      if (found >= 0) {
        let k = found - 1;
        while (k > end && doc.isBlank(k)) k--;
        const idMatch = k > end ? ID_LINE_RE.exec(doc.t(k)) : null;
        if (idMatch) {
          id = Number(idMatch[1]);
          idSpan = [doc.e(end), doc.e(k)];
          k--;
          while (k > end && doc.isBlank(k)) k--;
        }
        contentEnd = Math.max(end, k);
        lastLine = found;
      }
    }

    if (id === null) {
      const next = idOnNextLine(doc, contentEnd);
      const tail = TRAILING_ID_RE.exec(doc.t(contentEnd));
      if (next) {
        id = next.id;
        idSpan = next.idSpan;
        lastLine = Math.max(lastLine, contentEnd + 1);
      } else if (tail) {
        id = Number(tail[1]);
        idSpan = [doc.s(contentEnd) + tail.index, doc.e(contentEnd)];
      }
    }

    const blockLines = doc.lines.slice(start, contentEnd + 1);
    const lastIndex = blockLines.length - 1;
    const lastText = blockLines[lastIndex] ?? "";
    const tailMatch = TRAILING_ID_RE.exec(lastText);
    if (tailMatch) blockLines[lastIndex] = lastText.slice(0, tailMatch.index);

    if (isList || headingMatch) blockLines[0] = stripLinePrefix(blockLines[0] ?? "");
    if (isList && blockLines.length > 1) {
      const indent = /^[ \t]*/.exec(first)?.[0].length ?? 0;
      const dedent = new RegExp(`^[ \\t]{0,${indent + 4}}`);
      for (let q = 1; q < blockLines.length; q++) {
        blockLines[q] = (blockLines[q] ?? "").replace(dedent, "");
      }
    }

    const original = blockLines.join("\n").trim();
    const converted = convertCloze(original, rule, ctx.symbols);
    if (converted.count === 0) continue;

    const single = start === contentEnd;
    cards.push(
      buildCard(ctx, rule, {
        context: contextAt(
          ctx.headings,
          start,
          headingMatch ? (headingMatch[1] ?? "").length : null,
        ),
        firstLine: start,
        identity: {
          id,
          idAt: tailMatch ? doc.s(contentEnd) + tailMatch.index : doc.e(contentEnd),
          idSpan,
        },
        idStyle: single && ctx.options.inlineId ? "inline" : "line",
        lastLine,
        pairs: pairFields(rule, [converted.text, ""]),
        startOffset: doc.s(start),
      }),
    );
    covered = lastLine;
  }
  return cards;
}
