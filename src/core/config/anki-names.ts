const WIKILINK_RE = /!?\[\[([^\]|]*?)(?:\|([^\]]*))?\]\]/g;

/**
 * Replaces `[[Target#Heading|Alias]]` with what the link displays: the alias,
 * else the target without its heading part.
 */
export function unwikilink(value: string): string {
  return value
    .replace(
      WIKILINK_RE,
      (_match, target: string, alias: string | undefined) =>
        alias?.trim() || target.split("#")[0]?.trim() || target.trim(),
    )
    .trim();
}

/** `a/b`, `a::b` and `a / b` all name the subdeck `a::b`. */
export function normalizeDeckName(value: string): string {
  return unwikilink(value)
    .split(/\s*(?:\/|::)\s*/)
    .filter((segment) => segment.length > 0)
    .join("::");
}

/**
 * Anki tags cannot contain spaces and use `::` for hierarchy. A leading `#` or
 * `/` is dropped. Returns "" when nothing usable is left.
 */
export function normalizeTag(value: string): string {
  const plain = unwikilink(value)
    .replace(/^#/, "")
    .replace(/^\/+|\/+$/g, "");
  if (plain.length === 0) return "";
  return plain.replace(/\/+/g, "::").replace(/\s+/g, "-");
}
