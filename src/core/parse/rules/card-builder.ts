import type { Rule } from "../../config/rules.js";
import type { IdStyle, RuleCard } from "../../domain/rule-card.js";
import {
  ID_LINE_RE,
  mergeTags,
  tagsInText,
} from "./patterns.js";
import type { Doc, GenContext, Heading } from "./doc.js";

const TRAILING_ID_RE = /[ \t]+\^(\d{13})[ \t]*$/;

export interface Identity {
  id: number | null;
  /** Where a new id goes: the end of the content, before any existing id. */
  idAt: number;
  idSpan: readonly [number, number] | null;
}

/** An id written at the end of line `i`, after the card's content. */
export function idAtLineEnd(doc: Doc, i: number): Identity {
  const line = doc.t(i);
  const match = TRAILING_ID_RE.exec(line);
  if (!match) return { id: null, idAt: doc.e(i), idSpan: null };
  return {
    id: Number(match[1]),
    idAt: doc.s(i) + match.index,
    idSpan: [doc.s(i) + match.index, doc.e(i)],
  };
}

/** An id alone on line `i + 1`. */
export function idOnNextLine(doc: Doc, i: number): Identity | null {
  const match = ID_LINE_RE.exec(doc.t(i + 1));
  if (!match || i + 1 >= doc.n) return null;
  return {
    id: Number(match[1]),
    idAt: doc.e(i),
    idSpan: [doc.e(i), doc.e(i + 1)],
  };
}

export interface CardInput {
  context: string[];
  /** Tags from the card's own syntax (inline trailing tags, heading title tags, table cells). */
  extraTags?: readonly string[];
  firstLine: number;
  identity: Identity;
  idStyle: IdStyle;
  lastLine: number;
  /** Field name and raw value, in rule field order. Empty names are skipped. */
  pairs: ReadonlyArray<readonly [string, string]>;
  startOffset: number;
}

export function buildCard(ctx: GenContext, rule: Rule, input: CardInput): RuleCard {
  const fields: Record<string, string> = {};
  for (const [name, value] of input.pairs) {
    if (name) fields[name] = value.trim();
  }
  const values = input.pairs.map(([, value]) => value);
  return {
    context: input.context,
    fields,
    firstLine: input.firstLine,
    id: input.identity.id,
    idAt: input.identity.idAt,
    idSpan: input.identity.idSpan,
    idStyle: input.idStyle,
    lastLine: input.lastLine,
    model: rule.model,
    ruleId: rule.id,
    ruleName: rule.name,
    startOffset: input.startOffset,
    tags: mergeTags(
      ctx.options.globalTags,
      rule.tags.split(/[\s,]+/),
      input.extraTags ?? [],
      ctx.options.tagsInsideCards ? tagsInText(values) : [],
    ),
  };
}

/** Pairs fields with positional values: `["Front", "Back"]` and `[a, b]`. */
export function pairFields(
  rule: Rule,
  values: readonly string[],
): Array<readonly [string, string]> {
  return rule.fields.map((name, index) => [name, values[index] ?? ""] as const);
}

/**
 * Headings outside code, with the text a Source link shows: id, trailing tags
 * and the rule marker removed.
 */
export function collectHeadings(doc: Doc, markers: readonly string[]): Heading[] {
  const sorted = [...markers].sort((a, b) => b.length - a.length);
  const headings: Heading[] = [];
  for (let i = 0; i < doc.n; i++) {
    if (doc.isBlocked(i)) continue;
    const match = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(doc.t(i));
    if (!match) continue;
    headings.push({
      level: (match[1] ?? "").length,
      line: i,
      text: cleanHeadingText(match[2] ?? "", sorted),
    });
  }
  return headings;
}

function cleanHeadingText(raw: string, markers: readonly string[]): string {
  const trailingTags = /(?:[ \t]+#[^\s#]+)+$/;
  let text = raw.replace(/[ \t]+\^\d{13}$/, "").replace(trailingTags, "");
  for (const marker of markers) {
    if (text.endsWith(marker)) {
      text = text.slice(0, -marker.length);
      break;
    }
  }
  return text.replace(trailingTags, "").trim();
}

/**
 * Heading path above `line`. A card that is itself a heading of `ownLevel`
 * only sees its ancestors; any other card also sees the nearest heading.
 */
export function contextAt(
  headings: readonly Heading[],
  line: number,
  ownLevel: number | null,
): string[] {
  let low = 0;
  let high = headings.length - 1;
  let index = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if ((headings[mid]?.line ?? 0) < line) {
      index = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  let limit = ownLevel ?? 7;
  const path: string[] = [];
  for (; index >= 0; index--) {
    const heading = headings[index];
    if (heading && heading.level < limit) {
      path.unshift(heading.text);
      limit = heading.level;
    }
  }
  return path.filter((part) => part.length > 0);
}
