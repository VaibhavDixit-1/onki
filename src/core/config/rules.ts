export type RuleKind = "cloze" | "heading" | "inline" | "multiline" | "table";

/** How a table row stores its id: `%%^id%%`, `<!-- ^id -->` or a bare `^id`. */
export type TableIdStyle = "html" | "obs" | "plain";

export const DEFAULT_END_DELIMITER = "<!---->";

interface RuleBase {
  enabled: boolean;
  /** Anki field names, filled in order. Must exist on the note type. */
  fields: string[];
  id: string;
  /** Anki note type. */
  model: string;
  name: string;
  /** Extra tags for every card from this rule, space or comma separated. */
  tags: string;
}

export interface InlineRule extends RuleBase {
  kind: "inline";
  marker: string;
}

export interface MultilineRule extends RuleBase {
  blankEnds: boolean;
  /** Empty means the card has no explicit end delimiter. */
  end: string;
  kind: "multiline";
  marker: string;
}

export interface HeadingRule extends RuleBase {
  end: string;
  kind: "heading";
  marker: string;
}

export interface ClozeRule extends RuleBase {
  curly: boolean;
  end: string;
  kind: "cloze";
  smart: boolean;
  /** Empty matches plain `==x==`; otherwise only `==<symbol>x==`. */
  symbol: string;
}

export interface TableRule extends RuleBase {
  cloze: boolean;
  kind: "table";
  marker: string;
  symbol: string;
}

export type Rule =
  | ClozeRule
  | HeadingRule
  | InlineRule
  | MultilineRule
  | TableRule;

const BASIC = "md-basic";
const REVERSED = "md-reversed";
const CLOZE = "md-cloze";

export function defaultRules(): Rule[] {
  const base = { enabled: true, tags: "" };
  // Fresh arrays per rule: the settings UI edits `fields` in place.
  const pair = (): string[] => ["Front", "Back"];
  const row = (): string[] => ["Front", "Back", "Hint"];
  const end = DEFAULT_END_DELIMITER;
  return [
    { ...base, id: "r1", name: "Inline  ›", kind: "inline", marker: "›", model: BASIC, fields: pair() },
    { ...base, id: "r2", name: "Inline reversed  ‹›", kind: "inline", marker: "‹›", model: REVERSED, fields: pair() },
    { ...base, id: "r3", name: "Cloze  ==x==", kind: "cloze", symbol: "", end, smart: true, curly: false, model: CLOZE, fields: ["Text", "Back Extra"] },
    { ...base, id: "r4", name: "Multiline  »", kind: "multiline", marker: "»", end, blankEnds: true, model: BASIC, fields: pair() },
    { ...base, id: "r5", name: "Multiline reversed  «»", kind: "multiline", marker: "«»", end, blankEnds: true, model: REVERSED, fields: pair() },
    { ...base, id: "r6", name: "Heading  »", kind: "heading", marker: "»", end, model: BASIC, fields: pair() },
    { ...base, id: "r7", name: "Heading reversed  «»", kind: "heading", marker: "«»", end, model: REVERSED, fields: pair() },
    { ...base, id: "r8", name: "Table  [»]", kind: "table", marker: "[»]", cloze: false, symbol: "", model: BASIC, fields: row() },
    { ...base, id: "r9", name: "Table reversed  [«»]", kind: "table", marker: "[«»]", cloze: false, symbol: "", model: REVERSED, fields: row() },
    { ...base, id: "r10", name: "Table cloze  [==]", kind: "table", marker: "[==]", cloze: true, symbol: "", model: CLOZE, fields: ["Text", "Back Extra", "Hint"], enabled: false },
    { ...base, id: "r11", name: "Cloze  ==🟣x==", kind: "cloze", symbol: "🟣", end, smart: true, curly: false, model: CLOZE, fields: ["Text", "Back Extra"], enabled: false },
    { ...base, id: "r12", name: "Inline  ::", kind: "inline", marker: "::", model: BASIC, fields: pair(), enabled: false },
    { ...base, id: "r13", name: "Inline reversed  :::", kind: "inline", marker: ":::", model: REVERSED, fields: pair(), enabled: false },
  ];
}

/**
 * Built-in rules go back to their shipped form, including enabled state. Rules
 * the user added are kept after them.
 */
export function restoreBuiltinRules(current: readonly Rule[]): Rule[] {
  const builtin = defaultRules();
  const ids = new Set(builtin.map((rule) => rule.id));
  return [...builtin, ...current.filter((rule) => !ids.has(rule.id))];
}

/**
 * Persisted rules are user data, so invalid entries are dropped instead of
 * failing the whole load. An empty list is respected; a non-empty list with
 * no valid entry falls back to the defaults.
 */
export function mergeRules(
  data: unknown,
  defaults: Rule[] = defaultRules(),
): Rule[] {
  if (!Array.isArray(data)) return defaults;
  const seen = new Set<string>();
  const rules: Rule[] = [];
  for (const entry of data) {
    const rule = parseRule(entry);
    if (!rule || seen.has(rule.id)) continue;
    seen.add(rule.id);
    rules.push(rule);
  }
  return rules.length === 0 && data.length > 0 ? defaults : rules;
}

function parseRule(value: unknown): Rule | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = text(raw["id"]);
  const model = text(raw["model"]);
  const fields = stringList(raw["fields"]);
  if (!id || !model || !fields) return null;

  const base = {
    enabled: typeof raw["enabled"] === "boolean" ? raw["enabled"] : true,
    fields,
    id,
    model,
    name: text(raw["name"]) ?? id,
    tags: typeof raw["tags"] === "string" ? raw["tags"] : "",
  };
  const marker = text(raw["marker"]);
  const end = typeof raw["end"] === "string" ? raw["end"] : DEFAULT_END_DELIMITER;
  const flag = (key: string, fallback: boolean): boolean =>
    typeof raw[key] === "boolean" ? raw[key] : fallback;
  const symbol = typeof raw["symbol"] === "string" ? raw["symbol"] : "";

  switch (raw["kind"]) {
    case "inline":
      return marker ? { ...base, kind: "inline", marker } : null;
    case "multiline":
      return marker
        ? { ...base, kind: "multiline", marker, end, blankEnds: flag("blankEnds", true) }
        : null;
    case "heading":
      return marker ? { ...base, kind: "heading", marker, end } : null;
    case "cloze":
      return {
        ...base,
        kind: "cloze",
        symbol,
        end,
        smart: flag("smart", true),
        curly: flag("curly", false),
      };
    case "table":
      return marker
        ? { ...base, kind: "table", marker, cloze: flag("cloze", false), symbol }
        : null;
    default:
      return null;
  }
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value
    : undefined;
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const items = value.filter(
    (item): item is string => typeof item === "string" && item.length > 0,
  );
  return items.length === value.length ? items : undefined;
}
