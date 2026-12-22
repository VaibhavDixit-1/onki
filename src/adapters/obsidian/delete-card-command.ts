import { MarkdownView, Modal, Notice, Setting, type App } from "obsidian";

import {
  applyEdits,
  removeCardEdits,
  removeIdEdits,
} from "../../core/edits/rule-id-edits.js";
import { extractRuleCards } from "../../core/parse/rules/extract-rule-cards.js";
import { AnkiConnectRuleAnki } from "../anki/rule-anki.js";
import { createAnkiClient, ensureAnkiAvailable } from "./anki-availability.js";
import type { PluginHost } from "./plugin-host.js";

type Choice = "cancel" | "delete-and-remove" | "delete-and-keep";

/** "Delete the card at the cursor from Anki". */
export async function deleteCardAtCursor(plugin: PluginHost): Promise<void> {
  const { app, settings } = plugin;
  const view = app.workspace.getActiveViewOfType(MarkdownView);
  const file = view?.file;
  if (!view || !file) {
    new Notice("Open a Markdown note first.");
    return;
  }

  const markdown = view.editor.getValue();
  const line = view.editor.getCursor().line;
  const card = extractRuleCards(markdown, settings.rules, {
    globalTags: [],
    inlineId: settings.inlineId,
    tableIdStyle: settings.tableIdStyle,
    tableTagsColumn: settings.tableTagsColumn,
    tagsInsideCards: settings.tagsInsideCards,
  }).find((candidate) => line >= candidate.firstLine && line <= candidate.lastLine);

  if (!card) {
    new Notice("No card at the cursor.");
    return;
  }
  if (card.id === null) {
    new Notice("This card is not in Anki yet.");
    return;
  }

  const choice = await ask(app, Object.values(card.fields)[0] ?? "");
  if (choice === "cancel") return;

  const client = createAnkiClient(plugin);
  if (!(await ensureAnkiAvailable(plugin, client))) return;
  try {
    await new AnkiConnectRuleAnki(client).deleteNotes([card.id]);
  } catch (error) {
    new Notice(`Could not delete from Anki: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  // The card text keeps syncing as a new card unless it goes too.
  const edits = choice === "delete-and-remove" ? removeCardEdits(markdown, card) : removeIdEdits(card);
  let applied = false;
  await app.vault.process(file, (current) => {
    if (current !== markdown) return current;
    applied = true;
    return applyEdits(current, edits);
  });
  new Notice(
    applied
      ? "Deleted from Anki."
      : "Deleted from Anki, but the note changed meanwhile. Remove the text or its ^id by hand.",
  );
}

function ask(app: App, front: string): Promise<Choice> {
  return new Promise((resolve) => new DeleteCardModal(app, front, resolve).open());
}

class DeleteCardModal extends Modal {
  private done = false;

  constructor(
    app: App,
    private readonly front: string,
    private readonly resolve: (choice: Choice) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.setTitle("Delete this card from Anki?");
    this.contentEl.createEl("p", { text: this.front.replace(/\s+/g, " ").slice(0, 120) });
    this.contentEl.createEl("p", {
      text: "Review history is lost. If the text stays in the note, it syncs again as a new card.",
    });
    new Setting(this.contentEl)
      .addButton((button) =>
        button
          .setButtonText("Delete and remove text")
          .setDestructive()
          .onClick(() => this.finish("delete-and-remove")),
      )
      .addButton((button) =>
        button.setButtonText("Delete, keep text").onClick(() => this.finish("delete-and-keep")),
      )
      .addButton((button) =>
        button.setButtonText("Cancel").setCta().onClick(() => this.finish("cancel")),
      );
  }

  override onClose(): void {
    this.finish("cancel");
  }

  private finish(choice: Choice): void {
    if (this.done) return;
    this.done = true;
    this.resolve(choice);
    this.close();
  }
}
