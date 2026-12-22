import type {
  MediaBlob,
  NewNote,
  RuleAnki,
} from "../../application/rule-sync/ports.js";
import type { LiveNote } from "../../core/sync/rule-sync-plan.js";
import type { AnkiConnectClient } from "./anki-connect-client.js";

interface RawNoteInfo {
  cards?: number[];
  fields?: Record<string, { value: string }>;
  modelName?: string;
  noteId?: number;
  tags?: string[];
}

interface RawCardInfo {
  cardId: number;
  deckName: string;
}

const BATCH = 400;

export class AnkiConnectRuleAnki implements RuleAnki {
  private readonly decks = new Set<string>();

  constructor(private readonly client: AnkiConnectClient) {}

  async addNotes(notes: readonly NewNote[]): Promise<Array<number | null>> {
    for (const deck of new Set(notes.map((note) => note.deck))) await this.ensureDeck(deck);
    const ids: Array<number | null> = [];
    for (const chunk of chunks(notes)) {
      const result = await this.client.invoke<Array<number | null>>({
        action: "addNotes",
        params: {
          notes: chunk.map((note) => ({
            deckName: note.deck,
            fields: note.fields,
            modelName: note.model,
            options: { allowDuplicate: true },
            tags: note.tags,
          })),
        },
      });
      ids.push(...result);
    }
    return ids;
  }

  async changeDeck(noteIds: readonly number[], deck: string): Promise<void> {
    await this.ensureDeck(deck);
    const cards: number[] = [];
    for (const info of await this.rawNotes(noteIds)) cards.push(...(info.cards ?? []));
    if (cards.length === 0) return;
    await this.client.invoke({ action: "changeDeck", params: { cards, deck } });
  }

  async deleteNotes(noteIds: readonly number[]): Promise<void> {
    if (noteIds.length === 0) return;
    await this.client.invoke({ action: "deleteNotes", params: { notes: [...noteIds] } });
  }

  async modelFieldNames(model: string): Promise<string[]> {
    return this.client.invoke<string[]>({ action: "modelFieldNames", params: { modelName: model } });
  }

  /** One storeMediaFile call per file. Names are content hashes, so re-uploads are harmless. */
  async storeMedia(files: readonly MediaBlob[]): Promise<void> {
    for (const file of files) {
      await this.client.invoke({
        action: "storeMediaFile",
        params: { filename: file.finalName, data: toBase64(await file.read()) },
      });
    }
  }

  async notesInfo(noteIds: readonly number[]): Promise<Map<number, LiveNote>> {
    const raw = await this.rawNotes(noteIds);
    const firstCards = raw.flatMap((info) => {
      const first = info.cards?.[0];
      return first === undefined ? [] : [first];
    });
    const decks = new Map<number, string>();
    for (const chunk of chunks(firstCards)) {
      const cards = await this.client.invoke<RawCardInfo[]>({
        action: "cardsInfo",
        params: { cards: chunk },
      });
      for (const card of cards) if (card?.cardId !== undefined) decks.set(card.cardId, card.deckName);
    }

    const notes = new Map<number, LiveNote>();
    for (const info of raw) {
      if (info.noteId === undefined || !info.fields || !info.modelName) continue;
      const fields: Record<string, string> = {};
      for (const [name, field] of Object.entries(info.fields)) fields[name] = field.value;
      const first = info.cards?.[0];
      notes.set(info.noteId, {
        deck: first === undefined ? null : (decks.get(first) ?? null),
        fields,
        modelName: info.modelName,
        noteId: info.noteId,
        tags: info.tags ?? [],
      });
    }
    return notes;
  }

  async updateFields(noteId: number, fields: Record<string, string>): Promise<void> {
    await this.client.invoke({ action: "updateNoteFields", params: { note: { fields, id: noteId } } });
  }

  async updateTags(noteId: number, add: readonly string[], remove: readonly string[]): Promise<void> {
    if (add.length > 0) {
      await this.client.invoke({ action: "addTags", params: { notes: [noteId], tags: add.join(" ") } });
    }
    if (remove.length > 0) {
      await this.client.invoke({ action: "removeTags", params: { notes: [noteId], tags: remove.join(" ") } });
    }
  }

  private async ensureDeck(deck: string): Promise<void> {
    if (this.decks.has(deck)) return;
    await this.client.invoke({ action: "createDeck", params: { deck } });
    this.decks.add(deck);
  }

  /** AnkiConnect answers `{}` for a note id it does not know; those are dropped. */
  private async rawNotes(noteIds: readonly number[]): Promise<RawNoteInfo[]> {
    const out: RawNoteInfo[] = [];
    for (const chunk of chunks(noteIds)) {
      const result = await this.client.invoke<RawNoteInfo[]>({
        action: "notesInfo",
        params: { notes: chunk },
      });
      out.push(...result.filter((info) => info && typeof info.noteId === "number"));
    }
    return out;
  }
}

/** Chunked so large files do not exceed the engine's argument limit. */
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += BATCH) out.push(items.slice(i, i + BATCH));
  return out;
}
