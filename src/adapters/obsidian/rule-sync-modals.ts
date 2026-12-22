import { Modal, Setting, type App } from "obsidian";

import type { OrphanCandidate, OrphanDecision } from "../../application/rule-sync/ports.js";
import type { PreparedCard } from "../../core/sync/prepare-card.js";

/** Asks once per sync what to do with `^id` lines whose card text is gone. */
export function createOrphanDecider(
  app: App,
): (orphans: readonly OrphanCandidate[]) => Promise<OrphanDecision> {
  return (orphans) =>
    new Promise<OrphanDecision>((resolve) => {
      new OrphanModal(app, orphans, resolve).open();
    });
}

/** Asks whether to recreate cards whose notes were deleted in Anki (review history is lost). */
export function createRecreateConfirmer(
  app: App,
): (cards: readonly PreparedCard[]) => Promise<boolean> {
  return (cards) =>
    new Promise<boolean>((resolve) => {
      new RecreateModal(app, cards, resolve).open();
    });
}

class OrphanModal extends Modal {
  private done = false;

  constructor(
    app: App,
    private readonly orphans: readonly OrphanCandidate[],
    private readonly resolve: (decision: OrphanDecision) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    const count = this.orphans.length;
    this.setTitle(`${count} ${count === 1 ? "card" : "cards"} removed from this note`);
    this.contentEl.createEl("p", {
      text: "Their ^id lines are still here, so the notes still exist in Anki.",
    });
    const list = this.contentEl.createEl("ul");
    for (const orphan of this.orphans) {
      list.createEl("li", { text: orphan.preview || `^${orphan.id}` });
    }
    new Setting(this.contentEl)
      .addButton((button) =>
        button
          .setButtonText("Delete from Anki")
          .setDestructive()
          .onClick(() => this.finish("delete")),
      )
      .addButton((button) =>
        button.setButtonText("Keep in Anki").onClick(() => this.finish("keep")),
      )
      .addButton((button) =>
        button.setButtonText("Decide later").setCta().onClick(() => this.finish("later")),
      );
  }

  override onClose(): void {
    this.finish("later");
  }

  private finish(decision: OrphanDecision): void {
    if (this.done) return;
    this.done = true;
    this.resolve(decision);
    this.close();
  }
}

class RecreateModal extends Modal {
  private done = false;

  constructor(
    app: App,
    private readonly cards: readonly PreparedCard[],
    private readonly resolve: (recreate: boolean) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    const count = this.cards.length;
    this.setTitle(`${count} ${count === 1 ? "note is" : "notes are"} missing in Anki`);
    this.contentEl.createEl("p", {
      text: "Recreating them gives new ids and loses their review history.",
    });
    const list = this.contentEl.createEl("ul");
    for (const item of this.cards) {
      list.createEl("li", { text: Object.values(item.fields)[0]?.slice(0, 80) ?? "" });
    }
    new Setting(this.contentEl)
      .addButton((button) =>
        button.setButtonText("Recreate").setCta().onClick(() => this.finish(true)),
      )
      .addButton((button) => button.setButtonText("Skip").onClick(() => this.finish(false)));
  }

  override onClose(): void {
    this.finish(false);
  }

  private finish(recreate: boolean): void {
    if (this.done) return;
    this.done = true;
    this.resolve(recreate);
    this.close();
  }
}
