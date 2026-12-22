import type { App } from "obsidian";

import type { VaultAssets } from "../../application/rule-sync/ports.js";
import { readMediaFile } from "./media-resolver.js";

/** Binds the rule sync's vault port to the Obsidian app. */
export function createVaultAssets(app: App): VaultAssets {
  return {
    resolveLink: (target, sourcePath) =>
      app.metadataCache.getFirstLinkpathDest(target, sourcePath)?.path ?? null,
    readMedia: (filename, sourcePath) => readMediaFile(app, sourcePath, filename),
  };
}
