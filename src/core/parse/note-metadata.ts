import {
  normalizeDeckName,
  normalizeTag,
  unwikilink,
} from "../config/anki-names.js";

export interface NoteMetadata {
  cardDeck: string | null;
  frontmatter: FrontmatterBlock | null;
  tags: string[];
}

export interface FrontmatterBlock {
  contentEnd: number;
  contentStart: number;
  end: number;
  raw: string;
  start: number;
}

export interface NotePropertyNames {
  /** Comma separated property names, tried in order, then `cards-deck`. */
  deckProperty: string;
  /** Comma separated property names; the first one with values wins. */
  tagsProperty: string;
}

const DEFAULT_PROPERTY_NAMES: NotePropertyNames = {
  deckProperty: "deck",
  tagsProperty: "tags",
};
const FALLBACK_DECK_PROPERTY = "cards-deck";

interface PropertyValue {
  items: string[];
  /** A bare `key: value` scalar. Tags in it are separated by space or comma. */
  scalar: boolean;
  /** The raw scalar text, before splitting into tags. */
  text: string;
}

export function parseNoteMetadata(
  markdown: string,
  names: NotePropertyNames = DEFAULT_PROPERTY_NAMES,
): NoteMetadata {
  const frontmatter = parseFrontmatterBlock(markdown);
  if (!frontmatter) {
    return {
      cardDeck: null,
      frontmatter: null,
      tags: [],
    };
  }

  const properties = readTopLevelProperties(frontmatter.raw);
  return {
    cardDeck: resolveDeck(properties, [
      ...splitNames(names.deckProperty),
      FALLBACK_DECK_PROPERTY,
    ]),
    frontmatter,
    tags: resolveTags(properties, splitNames(names.tagsProperty)),
  };
}

function splitNames(value: string): string[] {
  return value
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name.length > 0);
}

function resolveDeck(
  properties: Map<string, PropertyValue>,
  names: string[],
): string | null {
  for (const name of names) {
    const first = properties.get(name)?.items[0];
    const deck = first === undefined ? "" : normalizeDeckName(first);
    if (deck.length > 0) return deck;
  }
  return null;
}

function resolveTags(
  properties: Map<string, PropertyValue>,
  names: string[],
): string[] {
  for (const name of names) {
    const property = properties.get(name);
    if (!property) continue;
    const raw = property.scalar
      ? property.text.split(/[\s,]+/).map(cleanItem)
      : property.items;
    const tags = [...new Set(raw.map(normalizeTag).filter(Boolean))];
    if (tags.length > 0) return tags;
  }
  return [];
}

const PROPERTY_LINE_RE = /^([^\s#:-][^:]*?):(?:[ \t]+(.*?))?[ \t]*$/;

/**
 * Top-level keys only, lower-cased. Hand-rolled instead of a YAML parser:
 * deck and tags are the only keys read, and they are scalars or flat lists.
 */
function readTopLevelProperties(raw: string): Map<string, PropertyValue> {
  const lines = raw.split(/\r?\n/);
  const properties = new Map<string, PropertyValue>();

  for (let index = 0; index < lines.length; index++) {
    const match = PROPERTY_LINE_RE.exec(lines[index]!);
    if (!match) continue;

    const key = match[1]!.trim().toLowerCase();
    if (properties.has(key)) continue;

    const value = stripComment(match[2] ?? "");
    if (value.length === 0) {
      properties.set(key, { items: readBlockList(lines, index + 1), scalar: false, text: "" });
    } else if (value.startsWith("[") && !value.startsWith("[[")) {
      properties.set(key, { items: readFlowList(value), scalar: false, text: "" });
    } else {
      const item = cleanItem(value);
      properties.set(key, { items: item ? [item] : [], scalar: true, text: value });
    }
  }

  return properties;
}

/**
 * Items of `key:` followed by `- item` lines, indented or not. Obsidian writes
 * an unquoted `[[Link]]` value as a nested list (`- - Link`), so leading
 * `- ` markers are stripped repeatedly.
 */
function readBlockList(lines: string[], startIndex: number): string[] {
  const items: string[] = [];
  for (let index = startIndex; index < lines.length; index++) {
    const line = lines[index]!;
    if (line.trim().length === 0) continue;

    const match = /^\s*-(?:[ \t]+(.*))?$/.exec(line);
    if (!match) break;

    let item = (match[1] ?? "").trim();
    while (item.startsWith("- ")) item = item.slice(2).trim();
    item = cleanItem(stripComment(item));
    if (item.length > 0) items.push(item);
  }
  return items;
}

function readFlowList(value: string): string[] {
  const close = value.lastIndexOf("]");
  const inner = value.slice(1, close < 0 ? undefined : close);
  const items: string[] = [];
  let current = "";
  let quote: string | null = null;

  for (const char of inner) {
    if (quote) {
      if (char === quote) quote = null;
      current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === ",") {
      items.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  items.push(current);

  return items.map(cleanItem).filter((item) => item.length > 0);
}

function cleanItem(value: string): string {
  return unwikilink(stripWrappingQuotes(value.trim()));
}

/** An unquoted YAML value ends at ` #`; a value that starts with `#` is a comment. */
function stripComment(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) return trimmed;
  if (trimmed.startsWith("#")) return "";
  const comment = trimmed.search(/[ \t]#/);
  return comment < 0 ? trimmed : trimmed.slice(0, comment).trim();
}

function parseFrontmatterBlock(markdown: string): FrontmatterBlock | null {
  if (!markdown.startsWith("---")) {
    return null;
  }

  const startMatch = /^(---)\r?\n/.exec(markdown);
  if (!startMatch) {
    return null;
  }

  const contentStart = startMatch[0].length;
  const closingMatch = /\r?\n---(?:\r?\n|$)/g;
  closingMatch.lastIndex = contentStart;
  const closing = closingMatch.exec(markdown);

  if (!closing || closing.index < contentStart) {
    return null;
  }

  const contentEnd = closing.index;
  const end = closing.index + closing[0].length;
  return {
    contentEnd,
    contentStart,
    end,
    raw: markdown.slice(contentStart, contentEnd),
    start: 0,
  };
}

function stripWrappingQuotes(value: string): string {
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}
