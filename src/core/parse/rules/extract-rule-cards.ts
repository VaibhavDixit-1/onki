import type { Rule } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";
import { collectHeadings } from "./card-builder.js";
import { generateCloze } from "./cloze.js";
import { Doc, type GenContext, type RuleExtractOptions } from "./doc.js";
import { generateHeading } from "./heading.js";
import { generateInline } from "./inline.js";
import { generateMultiline } from "./multiline.js";
import { generateTable } from "./table.js";
import { tagsInText } from "./patterns.js";

/** A line is never turned into two cards, so earlier kinds win. */
const KIND_ORDER: Record<Rule["kind"], number> = {
  heading: 0,
  table: 1,
  multiline: 2,
  inline: 3,
  cloze: 4,
};

const MARKER_LENGTH_KINDS = new Set<Rule["kind"]>(["heading", "inline", "multiline"]);

/**
 * Cards from every enabled rule in `markdown`, in document order. Per kind the
 * longer marker goes first (`‹›` before `›`), and a cloze rule with a symbol
 * before the plain one.
 */
export function extractRuleCards(
  markdown: string,
  rules: readonly Rule[],
  options: RuleExtractOptions,
): RuleCard[] {
  const doc = new Doc(markdown);
  const active = rules.filter((rule) => rule.enabled && rule.model.length > 0);

  const headingMarkers = active.flatMap((rule) =>
    rule.kind === "heading" || rule.kind === "table" ? [rule.marker] : [],
  );
  // Symbols of disabled rules count too: `==🟣x==` is never a plain `==x==`.
  const symbols = rules.flatMap((rule) =>
    (rule.kind === "cloze" || (rule.kind === "table" && rule.cloze)) && rule.symbol
      ? [rule.symbol]
      : [],
  );

  const claimed = new Uint8Array(doc.n);
  const ctx: GenContext = {
    doc,
    headings: collectHeadings(doc, headingMarkers),
    isClaimed: (line) => claimed[line] === 1,
    options,
    symbols,
  };

  const cards: RuleCard[] = [];
  for (const rule of sortRules(active)) {
    for (const card of generate(rule, ctx)) {
      if (doc.isBlocked(card.firstLine)) continue;
      if (overlapsClaimed(claimed, card)) continue;
      claimed.fill(1, card.firstLine, card.lastLine + 1);
      cards.push(card);
    }
  }
  return cards.sort((a, b) => a.startOffset - b.startOffset);
}

function generate(rule: Rule, ctx: GenContext): RuleCard[] {
  switch (rule.kind) {
    case "cloze":
      return generateCloze(rule, ctx);
    case "heading":
      return generateHeading(rule, ctx);
    case "inline":
      return generateInline(rule, ctx);
    case "multiline":
      return generateMultiline(rule, ctx);
    case "table":
      return generateTable(rule, ctx);
  }
}

function overlapsClaimed(claimed: Uint8Array, card: RuleCard): boolean {
  for (let line = card.firstLine; line <= card.lastLine; line++) {
    if (claimed[line] === 1) return true;
  }
  return false;
}

function sortRules(rules: readonly Rule[]): Rule[] {
  return rules
    .map((rule, index) => ({ index, rule }))
    .sort((a, b) => {
      const byKind = KIND_ORDER[a.rule.kind] - KIND_ORDER[b.rule.kind];
      if (byKind !== 0) return byKind;
      if (MARKER_LENGTH_KINDS.has(a.rule.kind)) {
        const byLength = markerLength(b.rule) - markerLength(a.rule);
        if (byLength !== 0) return byLength;
      }
      if (a.rule.kind === "cloze" && b.rule.kind === "cloze") {
        const bySymbol = Number(b.rule.symbol !== "") - Number(a.rule.symbol !== "");
        if (bySymbol !== 0) return bySymbol;
      }
      return a.index - b.index;
    })
    .map((entry) => entry.rule);
}

function markerLength(rule: Rule): number {
  return "marker" in rule ? rule.marker.length : 0;
}

/**
 * `#tags` written in the note outside every card. They apply to every card in
 * the file. Frontmatter and code blocks are skipped, and tags inside a card's
 * own text stay with that card.
 */
export function fileBodyTags(markdown: string, cards: readonly RuleCard[]): string[] {
  const doc = new Doc(markdown);
  const inCard = new Uint8Array(doc.n);
  for (const card of cards) inCard.fill(1, card.firstLine, card.lastLine + 1);
  const texts: string[] = [];
  for (let line = 0; line < doc.n; line++) {
    if (inCard[line] === 1 || doc.isBlocked(line)) continue;
    texts.push(doc.t(line));
  }
  return tagsInText(texts);
}
