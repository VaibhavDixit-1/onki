/** Where and how a card's `^id` is written. All forms are always read. */
export type IdStyle =
  | "inline"
  | "line"
  | "table-html"
  | "table-obs"
  | "table-plain";

/**
 * A card produced by a syntax rule. Fields are raw markdown keyed by the Anki
 * field names of the rule's note type; rendering happens in a later stage.
 */
export interface RuleCard {
  /** Heading path above the card, for the Source field. Never includes the card's own text. */
  context: string[];
  fields: Record<string, string>;
  /** First and last line (0-based) the card occupies, including its id line. */
  firstLine: number;
  id: number | null;
  /** Offset where a new id is inserted when `id` is null. */
  idAt: number;
  /** Range of the id text already in the note, when `id` is set. */
  idSpan: readonly [number, number] | null;
  idStyle: IdStyle;
  lastLine: number;
  model: string;
  ruleId: string;
  ruleName: string;
  startOffset: number;
  tags: string[];
}
