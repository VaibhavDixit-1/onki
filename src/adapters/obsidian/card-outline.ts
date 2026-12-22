import { RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from "@codemirror/view";

import type { FlashcardsSettings } from "../../core/config/settings.js";
import { extractRuleCards } from "../../core/parse/rules/extract-rule-cards.js";

/** A line and the CSS classes to put on it. Lines are 1-based, as CodeMirror counts them. */
type LineClasses = readonly [line: number, className: string];

/**
 * One entry per card line, in document order. Classes: `fc-card` on every
 * line, `fc-card-first`/`fc-card-last` at the ends, `fc-card-new` when the
 * card has no Anki id yet.
 */
function cardLineClasses(
  markdown: string,
  settings: FlashcardsSettings,
): LineClasses[] {
  const out: LineClasses[] = [];
  const cards = extractRuleCards(markdown, settings.rules, {
    globalTags: [],
    inlineId: settings.inlineId,
    tableIdStyle: settings.tableIdStyle,
    tableTagsColumn: settings.tableTagsColumn,
    tagsInsideCards: settings.tagsInsideCards,
  });
  for (const card of cards) {
    for (let line = card.firstLine; line <= card.lastLine; line++) {
      const classes = ["fc-card"];
      if (line === card.firstLine) classes.push("fc-card-first");
      if (line === card.lastLine) classes.push("fc-card-last");
      if (card.id === null) classes.push("fc-card-new");
      out.push([line + 1, classes.join(" ")]);
    }
  }
  return out;
}

function buildDecorations(
  view: EditorView,
  settings: FlashcardsSettings,
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  if (!settings.highlightCards) return builder.finish();

  const doc = view.state.doc;
  for (const [lineNumber, className] of cardLineClasses(doc.toString(), settings)) {
    if (lineNumber < 1 || lineNumber > doc.lines) continue;
    const line = doc.line(lineNumber);
    builder.add(line.from, line.from, Decoration.line({ class: className }));
  }
  return builder.finish();
}

/**
 * Outlines every card in the editor (Live Preview and source mode). Rebuilt on
 * each document change. A settings change takes effect on the next edit or
 * after a workspace reload.
 */
export function cardOutlineExtension(getSettings: () => FlashcardsSettings) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, getSettings());
      }

      update(update: ViewUpdate): void {
        if (update.docChanged) {
          this.decorations = buildDecorations(update.view, getSettings());
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
