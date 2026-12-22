import { Notice } from "obsidian";

import {
  buildIdIndex,
  idElsewhere,
  syncRuleVault,
  type SaveNote,
} from "../../application/rule-sync/sync-rule-vault.js";
import {
  syncRuleNote,
  type RuleSyncNote,
} from "../../application/rule-sync/sync-rule-note.js";
import { scopeExclusion } from "../../core/config/sync-scope.js";
import { AnkiConnectRuleAnki } from "../anki/rule-anki.js";
import { createAnkiClient, ensureAnkiAvailable } from "./anki-availability.js";
import type { PluginHost } from "./plugin-host.js";
import { createOrphanDecider, createRecreateConfirmer } from "./rule-sync-modals.js";
import { showScopeExclusion } from "./sync-scope-ui.js";
import { createVaultAssets } from "./vault-assets.js";

export type SyncTarget = "current" | "vault";

export async function runRuleSync(plugin: PluginHost, target: SyncTarget): Promise<void> {
  if (plugin.syncInFlight) {
    new Notice("Sync already in progress.");
    return;
  }
  plugin.syncInFlight = true;
  try {
    await execute(plugin, target);
  } catch (error) {
    plugin.logger.error("Sync failed", error);
    new Notice(`Sync failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    plugin.syncInFlight = false;
    plugin.refreshStatusBars();
  }
}

async function execute(plugin: PluginHost, target: SyncTarget): Promise<void> {
  const { app, settings } = plugin;
  const active = target === "current" ? app.workspace.getActiveFile() : null;
  if (target === "current") {
    if (!active || active.extension !== "md") {
      new Notice("No active Markdown note.");
      return;
    }
    const reason = scopeExclusion(active.path, settings.syncScope);
    if (reason) {
      showScopeExclusion(plugin, reason);
      return;
    }
  }

  const client = createAnkiClient(plugin);
  if (!(await ensureAnkiAvailable(plugin, client))) return;
  const anki = new AnkiConnectRuleAnki(client);
  const vaultName = app.vault.getName();
  const assets = createVaultAssets(app);

  // Every note counts for id lookup, in scope or not: a card moved to an
  // excluded note is moved, not deleted.
  const all: RuleSyncNote[] = await Promise.all(
    app.vault.getMarkdownFiles().map(async (file) => ({
      markdown: await app.vault.cachedRead(file),
      name: file.basename,
      path: file.path,
    })),
  );
  const index = buildIdIndex(all);

  const save: SaveNote = async (path, rewrite) => {
    const file = app.vault.getFileByPath(path);
    if (!file) throw new Error(`Note no longer exists: ${path}`);
    await app.vault.process(file, rewrite);
  };

  if (target === "current" && active) {
    const note: RuleSyncNote = {
      markdown: await app.vault.read(active),
      name: active.basename,
      path: active.path,
    };
    const result = await syncRuleNote({
      anki,
      assets,
      confirmRecreate: createRecreateConfirmer(app),
      decideOrphans: createOrphanDecider(app),
      isIdElsewhere: idElsewhere(index, note.path),
      logger: plugin.logger,
      note,
      settings,
      vaultName,
    });
    if (result.rewrite(note.markdown) !== note.markdown) await save(note.path, result.rewrite);

    const parts = [`+${result.created}`, `~${result.updated}`, `-${result.deleted}`];
    const problems = result.failures.length;
    new Notice(
      `Synced ${note.path}: ${parts.join(" ")}` +
        (result.orphans.length > 0 ? `, ${result.orphans.length} orphan id(s) left` : "") +
        (problems > 0 ? `, ${problems} problem(s), see sync.log` : ""),
    );
    return;
  }

  const notes = all.filter((note) => !scopeExclusion(note.path, settings.syncScope));
  if (notes.length === 0) {
    new Notice("No notes match your sync scope.");
    return;
  }
  const status = plugin.addStatusBarItem();
  try {
    const result = await syncRuleVault({
      anki,
      assets,
      logger: plugin.logger,
      notes,
      onProgress: (done, total, path) => {
        status.setText(`Flashcards: ${done + 1}/${total} ${path.split("/").pop() ?? path}`);
      },
      save,
      settings,
      vaultName,
    });
    new Notice(
      `Vault sync: ${result.noteCount} notes, +${result.created} ~${result.updated}` +
        (result.orphans.length > 0
          ? `, ${result.orphans.length} orphan id(s) left (sync the note to review)`
          : "") +
        (result.failures.length > 0 ? `, ${result.failures.length} problem(s), see sync.log` : ""),
    );
  } finally {
    status.remove();
  }
}
