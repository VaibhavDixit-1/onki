import { Notice } from "obsidian";

import { deleteCardAtCursor } from "./delete-card-command.js";
import type { PluginHost } from "./plugin-host.js";
import { runRuleSync } from "./rule-sync-command.js";

export interface PluginActions {
  updateAnkiFromCurrentNote: () => void;
}

export function registerPluginCommands(plugin: PluginHost): PluginActions {
  const updateAnkiFromCurrentNote = (): void => {
    const activeFile = plugin.app.workspace.getActiveFile();
    if (!activeFile || activeFile.extension !== "md") {
      new Notice("Open a Markdown note before updating Anki.");
      return;
    }
    void runRuleSync(plugin, "current");
  };

  plugin.addCommand({
    checkCallback: (checking) => {
      const activeFile = plugin.app.workspace.getActiveFile();
      if (!activeFile || activeFile.extension !== "md") return false;
      if (!checking) updateAnkiFromCurrentNote();
      return true;
    },
    id: "flashcards-sync-current-note",
    name: "Update Anki from current note",
  });

  plugin.addCommand({
    callback: () => {
      void runRuleSync(plugin, "vault");
    },
    id: "flashcards-sync-vault",
    name: "Update Anki from vault",
  });

  plugin.addCommand({
    callback: () => {
      void deleteCardAtCursor(plugin);
    },
    id: "flashcards-delete-card-at-cursor",
    name: "Delete the card at the cursor from Anki",
  });

  return { updateAnkiFromCurrentNote };
}
