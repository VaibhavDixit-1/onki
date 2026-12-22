import type { RuleCard } from "../domain/rule-card.js";

/** A card ready to send: final deck, Anki field values, and tags. */
export interface PreparedCard {
  card: RuleCard;
  deck: string;
  fields: Record<string, string>;
  tags: string[];
}

export interface PrepareContext {
  deck: string;
  /** Field names of a note type in Anki; empty or unknown means "do not filter". */
  modelFields: (model: string) => readonly string[];
  noteName: string;
  notePath: string;
  separator: string;
  /** Empty disables the Source field. */
  sourceField: string;
  vaultName: string;
}

export function prepareCard(card: RuleCard, context: PrepareContext): PreparedCard {
  const known = context.modelFields(card.model);
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(card.fields)) {
    if (known.length === 0 || known.includes(name)) fields[name] = value;
  }
  if (context.sourceField && known.includes(context.sourceField)) {
    fields[context.sourceField] = buildSourceLink(context, card.context);
  }
  return { card, deck: context.deck, fields, tags: card.tags };
}

/** `[Note > Heading > Sub](obsidian://open?...)`, a markdown link for markdown note types. */
function buildSourceLink(
  context: Pick<PrepareContext, "noteName" | "notePath" | "separator" | "vaultName">,
  headings: readonly string[],
): string {
  const label = [context.noteName, ...headings]
    .join(context.separator)
    .replace(/([[\]])/g, "\\$1");
  const encode = (value: string): string =>
    encodeURIComponent(value).replace(/[()]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  const file = context.notePath.replace(/\.md$/i, "");
  return `[${label}](obsidian://open?vault=${encode(context.vaultName)}&file=${encode(file)})`;
}
