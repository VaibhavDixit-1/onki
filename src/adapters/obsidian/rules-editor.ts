import { Modal, Setting, type App } from "obsidian";

import {
  DEFAULT_END_DELIMITER,
  restoreBuiltinRules,
  type Rule,
  type RuleKind,
} from "../../core/config/rules.js";
import type { PluginHost } from "./plugin-host.js";

const KIND_LABELS: Record<RuleKind, string> = {
  cloze: "Cloze (==text==)",
  heading: "Heading card",
  inline: "Inline (front MARKER back)",
  multiline: "Multiline (front MARKER, back below)",
  table: "Table (one card per row)",
};

export function renderRulesEditor(container: HTMLElement, plugin: PluginHost): void {
  container.empty();
  const rerender = (): void => renderRulesEditor(container, plugin);
  const save = async (rules: Rule[]): Promise<void> => {
    await plugin.updateSettings({ rules });
    rerender();
  };

  for (const rule of plugin.settings.rules) {
    new Setting(container)
      .setName(rule.name)
      .setDesc(`${KIND_LABELS[rule.kind]}, ${rule.model}: ${rule.fields.join(", ")}`)
      .addToggle((toggle) =>
        toggle.setValue(rule.enabled).onChange((enabled) => {
          void save(plugin.settings.rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)));
        }),
      )
      .addExtraButton((button) =>
        button
          .setIcon("pencil")
          .setTooltip("Edit")
          .onClick(() => {
            new RuleModal(plugin.app, rule, (edited) => {
              void save(plugin.settings.rules.map((r) => (r.id === rule.id ? edited : r)));
            }).open();
          }),
      )
      .addExtraButton((button) =>
        button
          .setIcon("trash")
          .setTooltip("Delete")
          .onClick(() => {
            void save(plugin.settings.rules.filter((r) => r.id !== rule.id));
          }),
      );
  }

  let kind: RuleKind = "inline";
  new Setting(container)
    .setName("Add rule")
    .addDropdown((dropdown) =>
      dropdown
        .addOptions(KIND_LABELS)
        .setValue(kind)
        .onChange((value) => {
          kind = value as RuleKind;
        }),
    )
    .addButton((button) =>
      button.setButtonText("Add").onClick(() => {
        const fresh = newRule(kind, plugin.settings.rules);
        new RuleModal(plugin.app, fresh, (created) => {
          void save([...plugin.settings.rules, created]);
        }).open();
      }),
    );

  new Setting(container)
    .setName("Restore built-in syntax")
    .setDesc("Puts every built-in rule back to its shipped settings. Your own rules are kept.")
    .addButton((button) =>
      button.setButtonText("Restore").onClick(() => {
        new ConfirmModal(
          plugin.app,
          "Restore built-in syntax?",
          "Built-in rules you edited or deleted go back to their defaults. Your own rules are kept.",
          () => void save(restoreBuiltinRules(plugin.settings.rules)),
        ).open();
      }),
    );
}

function newRule(kind: RuleKind, existing: readonly Rule[]): Rule {
  let n = existing.length + 1;
  while (existing.some((rule) => rule.id === `r${n}`)) n++;
  const base = { enabled: true, id: `r${n}`, tags: "" };
  const basic = { model: "md-basic", fields: ["Front", "Back"] };
  switch (kind) {
    case "inline":
      return { ...base, ...basic, kind, marker: "›", name: "Inline" };
    case "multiline":
      return { ...base, ...basic, kind, marker: "»", end: DEFAULT_END_DELIMITER, blankEnds: true, name: "Multiline" };
    case "heading":
      return { ...base, ...basic, kind, marker: "»", end: DEFAULT_END_DELIMITER, name: "Heading" };
    case "table":
      return { ...base, model: "md-basic", fields: ["Front", "Back", "Hint"], kind, marker: "[»]", cloze: false, symbol: "", name: "Table" };
    case "cloze":
      return { ...base, model: "md-cloze", fields: ["Text", "Back Extra"], kind, symbol: "", end: DEFAULT_END_DELIMITER, smart: true, curly: false, name: "Cloze" };
  }
}

class ConfirmModal extends Modal {
  constructor(
    app: App,
    private readonly heading: string,
    private readonly body: string,
    private readonly onConfirm: () => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.setTitle(this.heading);
    this.contentEl.createEl("p", { text: this.body });
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText("Restore")
          .setDestructive()
          .onClick(() => {
            this.close();
            this.onConfirm();
          }),
      );
  }
}

class RuleModal extends Modal {
  private draft: Rule;

  constructor(
    app: App,
    rule: Rule,
    private readonly onSave: (rule: Rule) => void,
  ) {
    super(app);
    this.draft = { ...rule, fields: [...rule.fields] };
  }

  override onOpen(): void {
    const rule = this.draft;
    this.setTitle(KIND_LABELS[rule.kind]);
    const { contentEl } = this;
    const error = contentEl.createEl("p", { cls: "mod-warning" });

    new Setting(contentEl).setName("Name").addText((text) =>
      text.setValue(rule.name).onChange((value) => {
        rule.name = value.trim() || rule.id;
      }),
    );
    new Setting(contentEl)
      .setName("Anki note type")
      .setDesc("Must exist in Anki.")
      .addText((text) =>
        text.setValue(rule.model).onChange((value) => {
          rule.model = value.trim();
        }),
      );
    new Setting(contentEl)
      .setName("Fields")
      .setDesc("Comma separated Anki field names, filled in order.")
      .addText((text) =>
        text.setValue(rule.fields.join(", ")).onChange((value) => {
          rule.fields = value.split(",").map((field) => field.trim()).filter(Boolean);
        }),
      );
    new Setting(contentEl)
      .setName("Extra tags")
      .setDesc("Added to every card from this rule.")
      .addText((text) =>
        text.setValue(rule.tags).onChange((value) => {
          rule.tags = value;
        }),
      );

    if ("marker" in rule) {
      new Setting(contentEl).setName("Marker").addText((text) =>
        text.setValue(rule.marker).onChange((value) => {
          rule.marker = value.trim();
        }),
      );
    }
    if (rule.kind === "multiline" || rule.kind === "heading" || rule.kind === "cloze") {
      new Setting(contentEl)
        .setName("End delimiter")
        .setDesc("A line that ends the card. Empty for none.")
        .addText((text) =>
          text.setValue(rule.end).onChange((value) => {
            rule.end = value.trim();
          }),
        );
    }
    if (rule.kind === "multiline") {
      new Setting(contentEl)
        .setName("A blank line ends the card")
        .addToggle((toggle) =>
          toggle.setValue(rule.blankEnds).onChange((value) => {
            rule.blankEnds = value;
          }),
        );
    }
    if (rule.kind === "cloze" || rule.kind === "table") {
      new Setting(contentEl)
        .setName("Symbol")
        .setDesc("Only ==symbol text== matches this rule. Empty for plain ==text==.")
        .addText((text) =>
          text.setValue(rule.symbol).onChange((value) => {
            rule.symbol = value.trim();
          }),
        );
    }
    if (rule.kind === "table") {
      new Setting(contentEl)
        .setName("Cloze rows")
        .setDesc("Rows hold ==cloze== text instead of front and back.")
        .addToggle((toggle) =>
          toggle.setValue(rule.cloze).onChange((value) => {
            rule.cloze = value;
          }),
        );
    }
    if (rule.kind === "cloze") {
      new Setting(contentEl)
        .setName("Number deletions in order")
        .addToggle((toggle) =>
          toggle.setValue(rule.smart).onChange((value) => {
            rule.smart = value;
          }),
        );
      new Setting(contentEl)
        .setName("Also convert {text}")
        .addToggle((toggle) =>
          toggle.setValue(rule.curly).onChange((value) => {
            rule.curly = value;
          }),
        );
    }

    new Setting(contentEl).addButton((button) =>
      button
        .setButtonText("Save")
        .setCta()
        .onClick(() => {
          const problem = this.validate();
          if (problem) {
            error.setText(problem);
            return;
          }
          this.onSave(this.draft);
          this.close();
        }),
    );
  }

  private validate(): string | null {
    const rule = this.draft;
    if (!rule.model) return "Enter an Anki note type.";
    if (rule.fields.length === 0) return "Enter at least one field.";
    if ("marker" in rule && !rule.marker) return "Enter a marker.";
    return null;
  }
}
