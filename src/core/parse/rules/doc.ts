import type { Rule, TableIdStyle } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";

/** A note split into lines with offsets. Out-of-range reads return "". */
export class Doc {
  readonly blocked: boolean[];
  readonly ends: number[] = [];
  readonly lines: string[] = [];
  readonly starts: number[] = [];

  constructor(text: string) {
    let offset = 0;
    for (const raw of text.split("\n")) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      this.lines.push(line);
      this.starts.push(offset);
      this.ends.push(offset + line.length);
      offset += raw.length + 1;
    }
    this.blocked = findBlockedLines(this, text);
  }

  get n(): number {
    return this.lines.length;
  }

  /** Text of line `i`. */
  t(i: number): string {
    return this.lines[i] ?? "";
  }

  /** Start offset of line `i`. */
  s(i: number): number {
    return this.starts[i] ?? 0;
  }

  /** End offset of line `i`, before its line break. */
  e(i: number): number {
    return this.ends[i] ?? 0;
  }

  isBlank(i: number): boolean {
    return this.t(i).trim() === "";
  }

  isBlocked(i: number): boolean {
    return this.blocked[i] ?? false;
  }
}

/** Frontmatter, fenced code and `$$` math blocks never hold cards. */
function findBlockedLines(doc: Doc, text: string): boolean[] {
  const blocked = new Array<boolean>(doc.n).fill(false);
  const frontmatter = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const frontmatterEnd = frontmatter ? frontmatter[0].length : 0;

  let fence: string | null = null;
  let math = false;
  for (let i = 0; i < doc.n; i++) {
    const line = doc.t(i);
    if (doc.s(i) < frontmatterEnd) {
      blocked[i] = true;
      continue;
    }
    const opener = /^[ \t]*(```+|~~~+)/.exec(line)?.[1];
    if (fence) {
      blocked[i] = true;
      if (opener && opener[0] === fence[0] && opener.length >= fence.length && line.trim() === opener) {
        fence = null;
      }
      continue;
    }
    if (opener) {
      fence = opener;
      blocked[i] = true;
      continue;
    }
    const marks = line.split("$$").length - 1;
    if (math || marks > 0) blocked[i] = true;
    if (marks % 2 === 1) math = !math;
  }
  return blocked;
}

export type { TableIdStyle };

export interface RuleExtractOptions {
  /** Field names of a note type in Anki, to recognise table template lines. */
  fieldNames?: (model: string) => readonly string[];
  /** Tags from the note's properties, already normalised. */
  globalTags: string[];
  /** Write ids at the end of inline and single-line cloze cards instead of on the next line. */
  inlineId: boolean;
  tableIdStyle: TableIdStyle;
  tableTagsColumn: string;
  /** Also take `#tags` typed inside a card's own text. */
  tagsInsideCards: boolean;
}

export interface Heading {
  level: number;
  line: number;
  text: string;
}

export interface GenContext {
  doc: Doc;
  headings: Heading[];
  isClaimed: (line: number) => boolean;
  options: RuleExtractOptions;
  /** Every highlight symbol used by an enabled cloze rule. */
  symbols: string[];
}

export type Generator<R extends Rule> = (rule: R, ctx: GenContext) => RuleCard[];
