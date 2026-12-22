import { normalizeTag } from "../../config/anki-names.js";

export const ID_LINE_RE = /^[ \t]*\^(\d{13})[ \t]*$/;
export const ID_TAIL_SRC = String.raw`[ \t]+\^(\d{13})`;
export const TAG_SRC = String.raw`#(?=[\p{N}_\-/]*\p{L})[\p{L}\p{N}_\-/]+`;
/** Optional heading hashes, then an optional list bullet. Capture group 1 is the heading prefix. */
export const HEAD_PREFIX_SRC = String.raw`( {0,3}#{1,6}[ \t]+)?(?:[\t ]*(?:\d+[.)]|[-+*])[\t ]+)?`;

export const HEADING_RE = /^ {0,3}(#{1,6})[ \t]/;
export const LIST_RE = /^[ \t]*(?:[-+*]|\d+[.)])[ \t]+/;
export const COMMENT_RE = /^[ \t]*(?:<!--.*-->|%%.*%%)[ \t]*$/;
export const TABLE_ROW_RE = /^[ \t]*\|/;
export const TABLE_SEPARATOR_RE =
  /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

const TRAILING_TAGS_RE = new RegExp(String.raw`((?:[ \t]+${TAG_SRC})+)[ \t]*$`, "u");
const BODY_TAG_RE = new RegExp(
  String.raw`(^|[^\p{L}\p{N}_/#&])#((?=[\p{N}_\-/]*\p{L})[\p{L}\p{N}_\-/]+)`,
  "gu",
);

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** `Title #a #b` -> title and its trailing tags. */
export function splitTitleTags(title: string): { tags: string[]; title: string } {
  const padded = ` ${title}`;
  const match = TRAILING_TAGS_RE.exec(padded);
  if (!match) return { tags: [], title: title.trim() };
  return {
    tags: (match[1] ?? "")
      .split("#")
      .map((tag) => tag.trim())
      .filter(Boolean),
    title: padded.slice(0, match.index).trim(),
  };
}

/** `#a #b` -> ["a", "b"]. Used for the tags at the end of an inline card. */
export function splitHashTags(value: string): string[] {
  return value
    .split("#")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function tagsInText(texts: readonly string[]): string[] {
  const tags: string[] = [];
  for (const text of texts) {
    for (const match of text.matchAll(BODY_TAG_RE)) {
      if (match[2]) tags.push(match[2]);
    }
  }
  return tags;
}

/** Unique, normalised, in order. Empty and unusable tags are dropped. */
export function mergeTags(...groups: readonly (readonly string[])[]): string[] {
  const tags: string[] = [];
  for (const group of groups) {
    for (const tag of group) {
      const normalized = normalizeTag(tag);
      if (normalized && !tags.includes(normalized)) tags.push(normalized);
    }
  }
  return tags;
}

/** Cells of a markdown table row; `\|` is a literal pipe. */
export function splitCells(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\" && text[i + 1] === "|") {
      current += "|";
      i++;
    } else if (char === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}
