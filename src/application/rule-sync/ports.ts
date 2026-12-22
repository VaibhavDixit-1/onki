import type { LiveNote } from "../../core/sync/rule-sync-plan.js";

export interface NewNote {
  deck: string;
  fields: Record<string, string>;
  model: string;
  tags: string[];
}

/** A media file ready to upload, named by its content hash. */
export interface MediaBlob {
  finalName: string;
  mime: string;
  /** Reads the bytes. Only called when the file is uploaded. */
  read(): Promise<Uint8Array>;
}

/** What the rule sync needs from the vault: wikilink targets and media bytes. */
export interface VaultAssets {
  /** Vault path a wikilink target points to, or null when nothing matches. */
  resolveLink(target: string, sourcePath: string): string | null;
  /** Media for a filename as written in a note, or null when the vault has no such file. */
  readMedia(filename: string, sourcePath: string): Promise<MediaBlob | null>;
}

/** The slice of Anki the rule sync needs. Decks are created on demand. */
export interface RuleAnki {
  /** One id per note, null where Anki refused it. */
  addNotes(notes: readonly NewNote[]): Promise<Array<number | null>>;
  changeDeck(noteIds: readonly number[], deck: string): Promise<void>;
  deleteNotes(noteIds: readonly number[]): Promise<void>;
  /** Throws when the note type does not exist. */
  modelFieldNames(model: string): Promise<string[]>;
  /** Uploads media by name. Re-uploading a hashed name replaces the same file. */
  storeMedia(files: readonly MediaBlob[]): Promise<void>;
  /** Notes Anki does not have are absent from the map. */
  notesInfo(noteIds: readonly number[]): Promise<Map<number, LiveNote>>;
  updateFields(noteId: number, fields: Record<string, string>): Promise<void>;
  updateTags(noteId: number, add: readonly string[], remove: readonly string[]): Promise<void>;
}

/** What to do with `^id` lines whose card text is gone. */
export type OrphanDecision = "delete" | "keep" | "later";

export interface OrphanCandidate {
  id: number;
  line: number;
  /** Front text of the note in Anki, for the prompt. */
  preview: string;
}
