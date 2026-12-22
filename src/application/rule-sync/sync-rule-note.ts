import { normalizeDeckName } from "../../core/config/anki-names.js";
import type { FlashcardsSettings } from "../../core/config/settings.js";
import type { RuleCard } from "../../core/domain/rule-card.js";
import {
  applyEdits,
  findOrphanIds,
  idEdits,
  removeLineEdits,
  type OrphanId,
  type TextEdit,
} from "../../core/edits/rule-id-edits.js";
import type { Logger } from "../../core/logging/logger.js";
import { parseNoteMetadata } from "../../core/parse/note-metadata.js";
import { extractRuleCards, fileBodyTags } from "../../core/parse/rules/extract-rule-cards.js";
import { mergeTags } from "../../core/parse/rules/patterns.js";
import type { RuleExtractOptions } from "../../core/parse/rules/doc.js";
import { prepareCard, type PreparedCard } from "../../core/sync/prepare-card.js";
import { planNote, type LiveNote } from "../../core/sync/rule-sync-plan.js";
import type { MediaBlob, OrphanCandidate, OrphanDecision, RuleAnki, VaultAssets } from "./ports.js";
import { renderFields } from "./render-fields.js";

export interface RuleSyncNote {
  markdown: string;
  name: string;
  path: string;
}

export interface RuleSyncInput {
  anki: RuleAnki;
  assets: VaultAssets;
  /** Asked once per sync when `missingNotes` is "ask"; false leaves those cards alone. */
  confirmRecreate?: (cards: readonly PreparedCard[]) => Promise<boolean>;
  /** Asked once per sync. Without it, orphans are only reported. */
  decideOrphans?: (orphans: readonly OrphanCandidate[]) => Promise<OrphanDecision>;
  /** True when the id is written in a different note, which makes an orphan here a moved card. */
  isIdElsewhere: (id: number) => boolean;
  logger: Logger;
  note: RuleSyncNote;
  settings: FlashcardsSettings;
  vaultName: string;
}

export interface RuleSyncResult {
  created: number;
  deleted: number;
  failures: string[];
  /** Orphans left for the user: no decision was asked, or "later" was chosen. */
  orphans: OrphanId[];
  /** Anki already matched the note. */
  unchanged: number;
  updated: number;
  /**
   * New note text. `current` is the note as it is now: if it changed since the
   * sync read it, ids go to the cards that still match instead of by offset.
   */
  rewrite: (current: string) => string;
}

function resolveNoteDeck(
  cardDeck: string | null,
  notePath: string,
  settings: Pick<FlashcardsSettings, "defaultDeck" | "folderBasedDecks" | "folderDeckPrefix">,
): string {
  if (cardDeck) return cardDeck;
  const slash = notePath.lastIndexOf("/");
  const folder = slash > 0 ? notePath.slice(0, slash) : "";
  if (settings.folderBasedDecks && folder) {
    return normalizeDeckName([settings.folderDeckPrefix, folder].filter(Boolean).join("/"));
  }
  return normalizeDeckName(settings.defaultDeck) || "Default";
}

export async function syncRuleNote(input: RuleSyncInput): Promise<RuleSyncResult> {
  const { anki, logger, note, settings } = input;
  const original = note.markdown;
  const failures: string[] = [];

  const metadata = parseNoteMetadata(original, {
    deckProperty: settings.deckProperty,
    tagsProperty: settings.tagsProperty,
  });
  const deck = resolveNoteDeck(metadata.cardDeck, note.path, settings);

  const modelFields = new Map<string, string[]>();
  for (const model of new Set(settings.rules.filter((r) => r.enabled).map((r) => r.model))) {
    try {
      modelFields.set(model, await anki.modelFieldNames(model));
    } catch {
      // Cards of this type fail below with a message naming the type.
    }
  }

  const options: RuleExtractOptions = {
    fieldNames: (model) => modelFields.get(model) ?? [],
    globalTags: mergeTags(settings.defaultTags, metadata.tags),
    inlineId: settings.inlineId,
    tableIdStyle: settings.tableIdStyle,
    tableTagsColumn: settings.tableTagsColumn,
    tagsInsideCards: settings.tagsInsideCards,
  };
  const rawCards = extractRuleCards(original, settings.rules, options);
  const bodyTags = fileBodyTags(original, rawCards);
  const cards = rawCards.map((card) => ({
    ...card,
    tags: mergeTags(card.tags, bodyTags),
  }));

  const prepared: PreparedCard[] = [];
  const media = new Map<string, MediaBlob>();
  for (const card of cards) {
    if (!modelFields.has(card.model)) {
      failures.push(`Line ${card.firstLine + 1}: note type "${card.model}" not found in Anki.`);
      continue;
    }
    const item = prepareCard(card, {
      deck,
      modelFields: (model) => modelFields.get(model) ?? [],
      noteName: note.name,
      notePath: note.path,
      separator: settings.contextSeparator,
      sourceField: settings.sourceFieldName,
      vaultName: input.vaultName,
    });
    const rendered = await renderFields(item.fields, {
      assets: input.assets,
      sourcePath: note.path,
      vaultName: input.vaultName,
    });
    if (rendered.missing.length > 0) {
      failures.push(
        `Line ${card.firstLine + 1}: media not found in vault (${rendered.missing.join(", ")}). Card skipped.`,
      );
      continue;
    }
    for (const blob of rendered.media) media.set(blob.finalName, blob);
    prepared.push({ ...item, fields: rendered.fields });
  }

  const ids = prepared.flatMap((item) => (item.card.id === null ? [] : [item.card.id]));
  const live = ids.length > 0 ? await anki.notesInfo(ids) : new Map<number, LiveNote>();
  const plan = planNote(prepared, live, { syncTagRemovals: settings.syncTagRemovals });

  for (const { live: found, prepared: item } of plan.mismatches) {
    failures.push(
      `Line ${item.card.firstLine + 1}: note ${found.noteId} is a "${found.modelName}" note, the rule wants "${item.card.model}".`,
    );
  }

  let creates = plan.creates;
  if (plan.missing.length > 0) {
    const recreate =
      settings.missingNotes === "recreate" ||
      ((await input.confirmRecreate?.(plan.missing)) ?? false);
    if (recreate) creates = [...creates, ...plan.missing];
  }

  if (media.size > 0 && (creates.length > 0 || plan.updates.length > 0)) {
    await anki.storeMedia([...media.values()]);
  }

  const assignments: Array<{ card: RuleCard; id: number }> = [];
  let created = 0;
  if (creates.length > 0) {
    const results = await anki.addNotes(
      creates.map((item) => ({
        deck: item.deck,
        fields: item.fields,
        model: item.card.model,
        tags: item.tags,
      })),
    );
    creates.forEach((item, index) => {
      const id = results[index] ?? null;
      if (id === null) {
        failures.push(`Line ${item.card.firstLine + 1}: Anki did not accept the card.`);
      } else {
        assignments.push({ card: item.card, id });
        created++;
      }
    });
  }

  let updated = 0;
  for (const op of plan.updates) {
    try {
      if (Object.keys(op.fields).length > 0) await anki.updateFields(op.noteId, op.fields);
      if (op.addTags.length > 0 || op.removeTags.length > 0) {
        await anki.updateTags(op.noteId, op.addTags, op.removeTags);
      }
      if (op.deck !== null) await anki.changeDeck([op.noteId], op.deck);
      updated++;
    } catch (error) {
      failures.push(
        `Line ${op.prepared.card.firstLine + 1}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const orphanLines: number[] = [];
  let deleted = 0;
  let unresolved: OrphanId[] = [];
  const orphans = findOrphanIds(original, cards).filter((orphan) => !input.isIdElsewhere(orphan.id));
  if (orphans.length > 0) {
    const inAnki = await anki.notesInfo(orphans.map((orphan) => orphan.id));
    const candidates = orphans.filter((orphan) => inAnki.has(orphan.id));
    const stale = orphans.filter((orphan) => !inAnki.has(orphan.id));
    orphanLines.push(...stale.map((orphan) => orphan.line));

    if (candidates.length > 0 && input.decideOrphans) {
      const decision = await input.decideOrphans(
        candidates.map((orphan) => ({
          id: orphan.id,
          line: orphan.line,
          preview: previewOf(inAnki.get(orphan.id)),
        })),
      );
      if (decision === "later") {
        unresolved = candidates;
      } else {
        if (decision === "delete") {
          try {
            await anki.deleteNotes(candidates.map((orphan) => orphan.id));
            deleted = candidates.length;
          } catch (error) {
            failures.push(`Could not delete from Anki: ${error instanceof Error ? error.message : String(error)}`);
            unresolved = candidates;
          }
        }
        if (unresolved.length === 0) orphanLines.push(...candidates.map((orphan) => orphan.line));
      }
    } else {
      unresolved = candidates;
    }
  }

  if (failures.length > 0) logger.warn("rule sync problems", { notePath: note.path, failures });

  const rewrite = (current: string): string => {
    const edits: TextEdit[] = [];
    if (current === original) {
      edits.push(...idEdits(original, assignments), ...removeLineEdits(original, orphanLines));
    } else {
      edits.push(...rematchIds(current, assignments, settings, options));
    }
    return applyEdits(current, edits);
  };

  return {
    created,
    deleted,
    failures,
    orphans: unresolved,
    rewrite,
    unchanged: plan.unchanged,
    updated,
  };
}

function previewOf(note: LiveNote | undefined): string {
  if (!note) return "";
  const first = Object.values(note.fields)[0] ?? "";
  return first.replace(/\s+/g, " ").trim().slice(0, 80);
}

/** The note changed during the sync: give each new id to the card that still says the same. */
function rematchIds(
  current: string,
  assignments: ReadonlyArray<{ card: RuleCard; id: number }>,
  settings: FlashcardsSettings,
  options: RuleExtractOptions,
): TextEdit[] {
  const now = extractRuleCards(current, settings.rules, options);
  const used = new Set<RuleCard>();
  const matched: Array<{ card: RuleCard; id: number }> = [];
  for (const assignment of assignments) {
    const target = now.find(
      (card) =>
        !used.has(card) &&
        card.ruleId === assignment.card.ruleId &&
        card.id === assignment.card.id &&
        JSON.stringify(card.fields) === JSON.stringify(assignment.card.fields),
    );
    if (target) {
      used.add(target);
      matched.push({ card: target, id: assignment.id });
    }
  }
  return idEdits(current, matched);
}
