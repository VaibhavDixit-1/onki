export interface ClozeOptions {
  /** Also convert `{x}` and `{2:x}`. */
  curly: boolean;
  /** Number deletions that have no explicit number c1, c2, ... skipping explicit ones. Off: always c1. */
  smart: boolean;
  /** Only `==<symbol>x==` converts; empty matches plain `==x==` and ignores other rules' symbols. */
  symbol: string;
}

export interface ClozeResult {
  /** Number of deletions, including ones already written as `{{cN::...}}`. */
  count: number;
  text: string;
}

const HIGHLIGHT_RE = /==(?=\S)(.+?)==/g;
const CURLY_RE = /\{(?:(\d{1,3}):)?([^{}\n]+?)\}/g;
const SHIELD_OPEN = "\uE000";
const SHIELD_CLOSE = "\uE001";
const SHIELD_RE =
  /\{\{c\d+::[\s\S]*?\}\}|\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|`[^`\n]+`/g;
const PLACEHOLDER_RE = new RegExp(`${SHIELD_OPEN}(\\d+)${SHIELD_CLOSE}`, "g");

interface Parsed {
  answer: string;
  hint: string;
  number: number;
}

/** `==text==`, `==🟣2:text::hint==` and optionally `{text}` become Anki `{{cN::text::hint}}`. */
export function convertCloze(
  text: string,
  options: ClozeOptions,
  allSymbols: readonly string[],
): ClozeResult {
  const protectedParts: string[] = [];
  let existing = 0;
  const shielded = text.replace(SHIELD_RE, (part) => {
    if (part.startsWith("{{c")) existing++;
    protectedParts.push(part);
    return `${SHIELD_OPEN}${protectedParts.length - 1}${SHIELD_CLOSE}`;
  });

  const others = allSymbols.filter((symbol) => symbol && symbol !== options.symbol);
  const parse = (inner: string): Parsed | null => parseHighlight(inner, options.symbol, others);

  const explicit = new Set<number>();
  for (const match of shielded.matchAll(HIGHLIGHT_RE)) {
    const parsed = parse(match[1] ?? "");
    if (parsed && parsed.number > 0) explicit.add(parsed.number);
  }
  if (options.curly) {
    for (const match of shielded.matchAll(CURLY_RE)) {
      if (match[1]) explicit.add(Number(match[1]));
    }
  }

  let auto = 0;
  let count = 0;
  const nextNumber = (given: number): number => {
    count++;
    if (given > 0) return given;
    if (!options.smart) return 1;
    do auto++;
    while (explicit.has(auto));
    return auto;
  };
  const deletion = (number: number, answer: string, hint: string): string =>
    `{{c${number}::${answer}${hint ? `::${hint}` : ""}}}`;

  let out = shielded.replace(HIGHLIGHT_RE, (whole, inner: string) => {
    const parsed = parse(inner);
    return parsed
      ? deletion(nextNumber(parsed.number), parsed.answer, parsed.hint)
      : whole;
  });
  if (options.curly) {
    out = out.replace(CURLY_RE, (_whole, number: string | undefined, inner: string) => {
      const split = inner.indexOf("::");
      const answer = split >= 0 ? inner.slice(0, split) : inner;
      const hint = split >= 0 ? inner.slice(split + 2) : "";
      return deletion(nextNumber(number ? Number(number) : 0), answer, hint);
    });
  }

  return {
    count: count + existing,
    text: out.replace(PLACEHOLDER_RE, (_whole, index: string) => protectedParts[Number(index)] ?? ""),
  };
}

function parseHighlight(
  inner: string,
  symbol: string,
  others: readonly string[],
): Parsed | null {
  if (/\s$/.test(inner)) return null;
  let rest = inner;
  if (symbol) {
    if (!rest.startsWith(symbol)) return null;
    rest = rest.slice(symbol.length);
  } else if (others.some((other) => rest.startsWith(other))) {
    return null;
  }

  let number = 0;
  const explicit = /^(\d{1,3}):(?!\d)/.exec(rest);
  if (explicit) {
    number = Number(explicit[1]);
    rest = rest.slice(explicit[0].length);
  }

  const split = rest.indexOf("::");
  const answer = split >= 0 ? rest.slice(0, split) : rest;
  const hint = split >= 0 ? rest.slice(split + 2) : "";
  return answer.trim() ? { answer, hint, number } : null;
}
