import type { PreparedCard } from "./prepare-card.js";

/** A note as Anki currently has it. */
export interface LiveNote {
  /** Deck of the note's first card; null when unknown. */
  deck: string | null;
  fields: Record<string, string>;
  modelName: string;
  noteId: number;
  tags: string[];
}

export interface UpdateOp {
  addTags: string[];
  /** Target deck when it differs from the live one. */
  deck: string | null;
  /** Only the fields whose value changed. */
  fields: Record<string, string>;
  noteId: number;
  prepared: PreparedCard;
  removeTags: string[];
}

export interface NotePlan {
  /** Cards without an id, and cards whose id repeats an earlier card in the same note. */
  creates: PreparedCard[];
  /** Cards whose `^id` is not in Anki any more. */
  missing: PreparedCard[];
  /** The id belongs to a note of another type; Anki cannot change that. */
  mismatches: Array<{ live: LiveNote; prepared: PreparedCard }>;
  unchanged: number;
  updates: UpdateOp[];
}

export interface PlanOptions {
  /** Remove tags Anki has but the note does not. Otherwise Anki-only tags are kept. */
  syncTagRemovals: boolean;
}

/**
 * Obsidian wins: every field, tag and deck of a card with an id that exists in
 * Anki is made to match the note, with no prompt.
 */
export function planNote(
  prepared: readonly PreparedCard[],
  live: ReadonlyMap<number, LiveNote>,
  options: PlanOptions,
): NotePlan {
  const plan: NotePlan = { creates: [], missing: [], mismatches: [], unchanged: 0, updates: [] };
  const seen = new Set<number>();

  for (const item of prepared) {
    const id = item.card.id;
    if (id === null || seen.has(id)) {
      plan.creates.push(item);
      continue;
    }
    seen.add(id);

    const note = live.get(id);
    if (!note) {
      plan.missing.push(item);
    } else if (note.modelName !== item.card.model) {
      plan.mismatches.push({ live: note, prepared: item });
    } else {
      const update = diffNote(item, note, options);
      if (update) plan.updates.push(update);
      else plan.unchanged++;
    }
  }
  return plan;
}

function diffNote(item: PreparedCard, note: LiveNote, options: PlanOptions): UpdateOp | null {
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(item.fields)) {
    if (comparable(value) !== comparable(note.fields[name] ?? "")) fields[name] = value;
  }

  const have = new Set(note.tags.map((tag) => tag.toLowerCase()));
  const want = new Set(item.tags.map((tag) => tag.toLowerCase()));
  const addTags = item.tags.filter((tag) => !have.has(tag.toLowerCase()));
  const removeTags = options.syncTagRemovals
    ? note.tags.filter((tag) => !want.has(tag.toLowerCase()))
    : [];
  const deck = note.deck !== null && note.deck !== item.deck ? item.deck : null;

  const changed =
    Object.keys(fields).length > 0 || addTags.length > 0 || removeTags.length > 0 || deck !== null;
  return changed ? { addTags, deck, fields, noteId: note.noteId, prepared: item, removeTags } : null;
}

function comparable(value: string): string {
  return value.replace(/\r\n/g, "\n").trim();
}
