import { scopeExclusion } from "../../core/config/sync-scope.js";
import type { FlashcardsSettings } from "../../core/config/settings.js";
import { extractRuleCards } from "../../core/parse/rules/extract-rule-cards.js";

const NO_CARDS = "Note: no cards";

/** "Note: 3 cards, 1 new" for the active note, from the text alone (no Anki). */
export function computeActiveNoteStatus(
  markdown: string,
  notePath: string,
  settings: FlashcardsSettings,
): string {
  if (scopeExclusion(notePath, settings.syncScope)) return "Flashcards: excluded";
  const cards = extractRuleCards(markdown, settings.rules, {
    globalTags: [],
    inlineId: settings.inlineId,
    tableIdStyle: settings.tableIdStyle,
    tableTagsColumn: settings.tableTagsColumn,
    tagsInsideCards: settings.tagsInsideCards,
  });
  if (cards.length === 0) return NO_CARDS;

  const fresh = cards.filter((card) => card.id === null).length;
  const label = `${cards.length} ${cards.length === 1 ? "card" : "cards"}`;
  return `Note: ${label}${fresh > 0 ? `, ${fresh} new` : ""}`;
}

/** Toggles visibility with a stylesheet class so a theme can override it. */
export function renderActiveNoteStatus(el: HTMLElement, text: string | null): void {
  el.classList.toggle("flashcards-status-hidden", text === null);
  el.setText(text ?? "");
}
