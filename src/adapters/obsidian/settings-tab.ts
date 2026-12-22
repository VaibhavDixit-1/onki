import { renderSyncScope } from "./sync-scope-ui.js";
import {
  Notice,
  PluginSettingTab,
  SecretComponent,
  type SettingDefinitionItem,
  type SettingGroupItem,
} from "obsidian";

import type { TableIdStyle } from "../../core/config/rules.js";
import {
  DEFAULT_SETTINGS,
  MAX_ANKI_WAIT_SECONDS,
  MIN_ANKI_WAIT_SECONDS,
  type FlashcardsSettings,
} from "../../core/config/settings.js";
import { testAnkiConnection } from "./anki-availability.js";
import { detectAnkiCommand } from "./anki-launcher.js";
import type { PluginHost } from "./plugin-host.js";
import { renderRulesEditor } from "./rules-editor.js";

type StringKey =
  | "contextSeparator"
  | "deckProperty"
  | "defaultDeck"
  | "folderDeckPrefix"
  | "sourceFieldName"
  | "tableTagsColumn"
  | "tagsProperty";
type BooleanKey =
  | "folderBasedDecks"
  | "highlightCards"
  | "inlineId"
  | "showRibbonIcon"
  | "syncTagRemovals"
  | "tagsInsideCards";
type SettingsKey =
  | BooleanKey
  | StringKey
  | "ankiLaunch.command"
  | "ankiLaunch.enabled"
  | "ankiLaunch.waitSeconds"
  | "missingNotes"
  | "renderPreview.anchor"
  | "renderPreview.cloze"
  | "renderPreview.enabled"
  | "tableIdStyle";

const STRING_KEYS: readonly StringKey[] = [
  "contextSeparator",
  "deckProperty",
  "defaultDeck",
  "folderDeckPrefix",
  "sourceFieldName",
  "tableTagsColumn",
  "tagsProperty",
];
const BOOLEAN_KEYS: readonly BooleanKey[] = [
  "folderBasedDecks",
  "highlightCards",
  "inlineId",
  "showRibbonIcon",
  "syncTagRemovals",
  "tagsInsideCards",
];
// These must not be saved empty.
const REQUIRED: readonly StringKey[] = [
  "defaultDeck",
  "deckProperty",
  "tagsProperty",
  "tableTagsColumn",
];

function isStringKey(key: SettingsKey): key is StringKey {
  return (STRING_KEYS as readonly string[]).includes(key);
}

function isBooleanKey(key: SettingsKey): key is BooleanKey {
  return (BOOLEAN_KEYS as readonly string[]).includes(key);
}

function isTableIdStyle(value: unknown): value is TableIdStyle {
  return value === "obs" || value === "html" || value === "plain";
}

export class FlashcardsSettingTab extends PluginSettingTab {
  private disposeScope: (() => void) | undefined;

  override hide(): void {
    this.disposeScope?.();
    this.disposeScope = undefined;
    super.hide();
  }

  constructor(
    app: PluginHost["app"],
    private readonly plugin: PluginHost,
  ) {
    super(app, plugin);
  }

  override getSettingDefinitions(): SettingDefinitionItem<SettingsKey>[] {
    const text = (
      key: StringKey,
      name: string,
      desc: string,
    ): SettingGroupItem<SettingsKey> => ({
      name,
      desc,
      control: {
        type: "text",
        key,
        defaultValue: DEFAULT_SETTINGS[key],
        validate: (value) =>
          REQUIRED.includes(key) && !value.trim() ? "Enter a value." : undefined,
      },
    });
    const toggle = (
      key: BooleanKey,
      name: string,
      desc: string,
    ): SettingGroupItem<SettingsKey> => ({
      name,
      desc,
      control: { type: "toggle", key, defaultValue: DEFAULT_SETTINGS[key] },
    });

    return [
      {
        type: "group",
        heading: "Decks and tags",
        items: [
          text(
            "deckProperty",
            "Deck property",
            "Note property that names the deck. Comma separated names are tried in order, then cards-deck. a/b and a::b both mean subdeck a::b.",
          ),
          text("tagsProperty", "Tags property", "Note property that holds the tags. a/b becomes a::b."),
          text("defaultDeck", "Default deck", "Used when a note sets no deck and has no folder."),
          toggle("folderBasedDecks", "Folder decks", "Use the note's folder as its deck when no deck property is set."),
          text("folderDeckPrefix", "Folder deck prefix", "Optional parent deck for folder-derived decks."),
          toggle("tagsInsideCards", "Tags inside cards", "Also take #tags typed in a card's own text. They apply to that card only."),
        ],
      },
      {
        type: "group",
        heading: "Cards",
        items: [
          text("sourceFieldName", "Source field", "Anki field that gets a link back to the note. Skipped for note types without it."),
          text("contextSeparator", "Source separator", "Between note and headings in the Source link text."),
          toggle("inlineId", "IDs on the same line", "Put the ^id at the end of inline and single-line cloze cards. Off: on its own line. Existing ids are always read."),
          {
            name: "Table ID style",
            desc: "How a table row stores its id in its last cell.",
            control: {
              type: "dropdown",
              key: "tableIdStyle",
              defaultValue: DEFAULT_SETTINGS.tableIdStyle,
              options: { obs: "%%^id%% (default)", html: "<!-- ^id -->", plain: "^id" },
            },
          },
          text("tableTagsColumn", "Table tags column", "Table column whose cells become that row's tags."),
          {
            name: "Card deleted in Anki",
            desc: "What to do with a card whose note no longer exists in Anki. Recreating loses review history.",
            control: {
              type: "dropdown",
              key: "missingNotes",
              defaultValue: DEFAULT_SETTINGS.missingNotes,
              options: { recreate: "Recreate (default)", ask: "Ask" },
            },
          },
          toggle("syncTagRemovals", "Sync tag removals", "Remove tags in Anki that the note no longer has. Off keeps Anki-only tags such as leech."),
          toggle("highlightCards", "Outline cards in the editor", "Outline text that is or will become a card. Takes effect on the next edit."),
          toggle("showRibbonIcon", "Show ribbon button", "Left-sidebar button that updates Anki from the current note."),
        ],
      },
      {
        type: "group",
        heading: "Syntax rules",
        items: [
          {
            name: "",
            render: (setting) => {
              setting.infoEl.remove();
              setting.controlEl.remove();
              const container = createDiv();
              setting.settingEl.append(container);
              renderRulesEditor(container, this.plugin);
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Sync scope",
        items: [
          {
            name: "",
            render: (setting) => {
              this.disposeScope?.();
              setting.infoEl.remove();
              setting.controlEl.remove();
              const container = createDiv();
              setting.settingEl.classList.add("flashcards-scope-setting");
              setting.settingEl.append(container);
              this.disposeScope = renderSyncScope(container, this.plugin);
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Anki connection",
        items: [
          {
            name: "AnkiConnect API key",
            desc: "Optional. Select a secret stored by Obsidian. Default: none.",
            render: (setting) => {
              setting.addComponent((el) =>
                new SecretComponent(this.app, el)
                  .setValue(this.plugin.settings.ankiConnectApiKeySecret)
                  .onChange((value) =>
                    this.plugin.updateSettings({
                      ankiConnectApiKeySecret: value,
                    }),
                  ),
              );
            },
          },
          {
            name: "Start Anki automatically",
            desc: "When Anki is closed, start it and continue the sync once it responds. Default: on.",
            control: {
              type: "toggle",
              key: "ankiLaunch.enabled",
              defaultValue: DEFAULT_SETTINGS.ankiLaunch.enabled,
            },
          },
          {
            name: "Anki launch command",
            desc: "Leave empty to detect a standard install. Set it for a custom location, an AppImage, or flatpak (flatpak run net.ankiweb.Anki). Quote paths containing spaces.",
            visible: () => this.plugin.settings.ankiLaunch.enabled,
            control: {
              type: "text",
              key: "ankiLaunch.command",
              defaultValue: DEFAULT_SETTINGS.ankiLaunch.command,
              placeholder: detectAnkiCommand() ?? "No Anki install detected",
            },
          },
          {
            name: "Wait for Anki",
            desc: `Seconds a sync waits for AnkiConnect before giving up. Default: ${DEFAULT_SETTINGS.ankiLaunch.waitSeconds}.`,
            control: {
              type: "number",
              key: "ankiLaunch.waitSeconds",
              defaultValue: DEFAULT_SETTINGS.ankiLaunch.waitSeconds,
              min: MIN_ANKI_WAIT_SECONDS,
              max: MAX_ANKI_WAIT_SECONDS,
              validate: (value) =>
                value >= MIN_ANKI_WAIT_SECONDS && value <= MAX_ANKI_WAIT_SECONDS
                  ? undefined
                  : `Enter ${MIN_ANKI_WAIT_SECONDS}–${MAX_ANKI_WAIT_SECONDS} seconds.`,
            },
          },
          {
            name: "Test connection",
            desc: "Check that AnkiConnect answers, starting Anki first if needed.",
            render: (setting) => {
              setting.addButton((button) =>
                button.setButtonText("Test").onClick(() => {
                  button.setDisabled(true);
                  void testAnkiConnection(this.plugin)
                    .then((message) => {
                      new Notice(message);
                    })
                    .finally(() => {
                      button.setDisabled(false);
                    });
                }),
              );
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Reading-mode rendering",
        items: [
          {
            name: "Render flashcard syntax",
            desc: "Style card syntax in Reading mode and Live Preview. Default: on.",
            control: {
              type: "toggle",
              key: "renderPreview.enabled",
              defaultValue: DEFAULT_SETTINGS.renderPreview.enabled,
            },
          },
          {
            name: "Cloze",
            desc: "Style ==text== cloze. Default: on.",
            control: {
              type: "toggle",
              key: "renderPreview.cloze",
              defaultValue: DEFAULT_SETTINGS.renderPreview.features.cloze,
            },
          },
          {
            name: "Sync anchor",
            desc: "Dim ^XXXXXXXXXXXXX card ids. Default: on.",
            control: {
              type: "toggle",
              key: "renderPreview.anchor",
              defaultValue: DEFAULT_SETTINGS.renderPreview.features.anchor,
            },
          },
        ],
      },
    ];
  }

  override getControlValue(key: SettingsKey): unknown {
    if (isStringKey(key) || isBooleanKey(key)) return this.plugin.settings[key];
    switch (key) {
      case "ankiLaunch.command":
        return this.plugin.settings.ankiLaunch.command;
      case "ankiLaunch.enabled":
        return this.plugin.settings.ankiLaunch.enabled;
      case "ankiLaunch.waitSeconds":
        return this.plugin.settings.ankiLaunch.waitSeconds;
      case "missingNotes":
        return this.plugin.settings.missingNotes;
      case "tableIdStyle":
        return this.plugin.settings.tableIdStyle;
      case "renderPreview.enabled":
        return this.plugin.settings.renderPreview.enabled;
      case "renderPreview.anchor":
        return this.plugin.settings.renderPreview.features.anchor;
      case "renderPreview.cloze":
        return this.plugin.settings.renderPreview.features.cloze;
    }
  }

  override async setControlValue(key: SettingsKey, value: unknown): Promise<void> {
    if (isStringKey(key)) {
      if (typeof value !== "string") return;
      const next = value.trim();
      if (REQUIRED.includes(key) && !next) return;
      const patch: Partial<FlashcardsSettings> = { [key]: key === "contextSeparator" ? value : next };
      await this.plugin.updateSettings(patch);
      return;
    }
    if (isBooleanKey(key)) {
      if (typeof value === "boolean") await this.plugin.updateSettings({ [key]: value });
      return;
    }

    switch (key) {
      case "ankiLaunch.enabled":
        if (typeof value === "boolean") await this.updateAnkiLaunch({ enabled: value });
        return;
      case "ankiLaunch.command":
        if (typeof value === "string") await this.updateAnkiLaunch({ command: value.trim() });
        return;
      case "ankiLaunch.waitSeconds":
        if (
          typeof value === "number" &&
          Number.isFinite(value) &&
          value >= MIN_ANKI_WAIT_SECONDS &&
          value <= MAX_ANKI_WAIT_SECONDS
        ) {
          await this.updateAnkiLaunch({ waitSeconds: Math.round(value) });
        }
        return;
      case "missingNotes":
        if (value === "ask" || value === "recreate") {
          await this.plugin.updateSettings({ missingNotes: value });
        }
        return;
      case "tableIdStyle":
        if (isTableIdStyle(value)) await this.plugin.updateSettings({ tableIdStyle: value });
        return;
      case "renderPreview.enabled":
        if (typeof value === "boolean") {
          await this.plugin.updateSettings({
            renderPreview: { ...this.plugin.settings.renderPreview, enabled: value },
          });
        }
        return;
      case "renderPreview.anchor":
        return this.updateRenderPreviewFeature("anchor", value);
      case "renderPreview.cloze":
        return this.updateRenderPreviewFeature("cloze", value);
    }
  }

  private async updateAnkiLaunch(
    next: Partial<PluginHost["settings"]["ankiLaunch"]>,
  ): Promise<void> {
    await this.plugin.updateSettings({
      ankiLaunch: { ...this.plugin.settings.ankiLaunch, ...next },
    });
  }

  private async updateRenderPreviewFeature(
    key: keyof PluginHost["settings"]["renderPreview"]["features"],
    value: unknown,
  ): Promise<void> {
    if (typeof value !== "boolean") return;
    await this.plugin.updateSettings({
      renderPreview: {
        ...this.plugin.settings.renderPreview,
        features: { ...this.plugin.settings.renderPreview.features, [key]: value },
      },
    });
  }
}
