import type { RuleCard } from "../domain/rule-card.js";
import { Doc } from "../parse/rules/doc.js";
import { ID_LINE_RE } from "../parse/rules/patterns.js";

export interface TextEdit {
  end: number;
  start: number;
  text: string;
}

/** A `^id` line that no card in the note owns. */
export interface OrphanId {
  id: number;
  line: number;
}

export function applyEdits(markdown: string, edits: readonly TextEdit[]): string {
  let out = markdown;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

/** Every 13-digit `^id` written anywhere in a note, in any placement. */
export function collectIds(markdown: string): Set<number> {
  const ids = new Set<number>();
  for (const match of markdown.matchAll(/\^(\d{13})(?!\d)/g)) ids.add(Number(match[1]));
  return ids;
}

function idText(card: RuleCard, id: number): string {
  switch (card.idStyle) {
    case "line":
      return `\n^${id}`;
    case "table-obs":
      return ` %%^${id}%%`;
    case "table-html":
      return ` <!-- ^${id} -->`;
    case "inline":
    case "table-plain":
      return ` ^${id}`;
  }
}

/**
 * Writes `id` for each card: a new id is inserted in the card's configured
 * style; an id that already exists (and is being replaced) is changed in place,
 * whatever style it was written in.
 */
export function idEdits(
  markdown: string,
  assignments: ReadonlyArray<{ card: RuleCard; id: number }>,
): TextEdit[] {
  return assignments.map(({ card, id }) => {
    if (card.idSpan) {
      const [start, end] = card.idSpan;
      return { end, start, text: markdown.slice(start, end).replace(/\d{13}/, String(id)) };
    }
    return { end: card.idAt, start: card.idAt, text: idText(card, id) };
  });
}

/** Standalone `^id` lines outside every card: the card text was deleted but its id stayed. */
export function findOrphanIds(markdown: string, cards: readonly RuleCard[]): OrphanId[] {
  const doc = new Doc(markdown);
  const orphans: OrphanId[] = [];
  for (let line = 0; line < doc.n; line++) {
    if (doc.isBlocked(line)) continue;
    const match = ID_LINE_RE.exec(doc.t(line));
    if (!match) continue;
    if (cards.some((card) => line >= card.firstLine && line <= card.lastLine)) continue;
    orphans.push({ id: Number(match[1]), line });
  }
  return orphans;
}

/** Removes whole `^id` lines, with the line break before them. */
export function removeLineEdits(markdown: string, lines: readonly number[]): TextEdit[] {
  const doc = new Doc(markdown);
  return lines.map((line) =>
    line > 0
      ? { end: doc.e(line), start: doc.e(line - 1), text: "" }
      : { end: Math.min(doc.e(line) + 1, markdown.length), start: doc.s(line), text: "" },
  );
}

/** Removes a card's text, id included, with its trailing line break. */
export function removeCardEdits(markdown: string, card: RuleCard): TextEdit[] {
  const doc = new Doc(markdown);
  return [
    {
      end: Math.min(doc.e(card.lastLine) + 1, markdown.length),
      start: card.startOffset,
      text: "",
    },
  ];
}

/** Removes the id written inside a card (any placement) so the card syncs as new. */
export function removeIdEdits(card: RuleCard): TextEdit[] {
  if (!card.idSpan) return [];
  const [start, end] = card.idSpan;
  return [{ end, start, text: "" }];
}
