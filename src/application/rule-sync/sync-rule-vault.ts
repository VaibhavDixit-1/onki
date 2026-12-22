import type { OrphanId } from "../../core/edits/rule-id-edits.js";
import { collectIds } from "../../core/edits/rule-id-edits.js";
import { syncRuleNote, type RuleSyncInput, type RuleSyncNote } from "./sync-rule-note.js";

/** Which notes write each `^id`, so a card moved to another note is not mistaken for a deleted one. */
export function buildIdIndex(notes: readonly RuleSyncNote[]): Map<number, Set<string>> {
  const index = new Map<number, Set<string>>();
  for (const note of notes) {
    for (const id of collectIds(note.markdown)) {
      const paths = index.get(id) ?? new Set<string>();
      paths.add(note.path);
      index.set(id, paths);
    }
  }
  return index;
}

export function idElsewhere(
  index: ReadonlyMap<number, ReadonlySet<string>>,
  path: string,
): (id: number) => boolean {
  return (id) => [...(index.get(id) ?? [])].some((other) => other !== path);
}

/** Writes a note's new text; `rewrite` gets the text as it is right now. */
export type SaveNote = (path: string, rewrite: (current: string) => string) => Promise<void>;

export interface RuleVaultInput
  extends Omit<RuleSyncInput, "confirmRecreate" | "decideOrphans" | "isIdElsewhere" | "note"> {
  notes: readonly RuleSyncNote[];
  onProgress?: (done: number, total: number, path: string) => void;
  save: SaveNote;
}

export interface RuleVaultResult {
  created: number;
  failedNotes: number;
  failures: string[];
  noteCount: number;
  /** Never deleted by a vault sync. */
  orphans: Array<OrphanId & { path: string }>;
  unchanged: number;
  updated: number;
}

/** Vault sync never deletes from Anki; orphan ids are left in place and reported. */
export async function syncRuleVault(input: RuleVaultInput): Promise<RuleVaultResult> {
  const index = buildIdIndex(input.notes);
  const total: RuleVaultResult = {
    created: 0,
    failedNotes: 0,
    failures: [],
    noteCount: input.notes.length,
    orphans: [],
    unchanged: 0,
    updated: 0,
  };

  let done = 0;
  for (const note of input.notes) {
    input.onProgress?.(done++, input.notes.length, note.path);
    try {
      const result = await syncRuleNote({
        anki: input.anki,
        assets: input.assets,
        isIdElsewhere: idElsewhere(index, note.path),
        logger: input.logger,
        note,
        settings: input.settings,
        vaultName: input.vaultName,
      });
      total.created += result.created;
      total.updated += result.updated;
      total.unchanged += result.unchanged;
      total.failures.push(...result.failures.map((message) => `${note.path}: ${message}`));
      total.orphans.push(...result.orphans.map((orphan) => ({ ...orphan, path: note.path })));
      if (result.rewrite(note.markdown) !== note.markdown) await input.save(note.path, result.rewrite);
    } catch (error) {
      total.failedNotes++;
      total.failures.push(`${note.path}: ${error instanceof Error ? error.message : String(error)}`);
      input.logger.error("note sync failed", { notePath: note.path, error });
    }
  }
  return total;
}
