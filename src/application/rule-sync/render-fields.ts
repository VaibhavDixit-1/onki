import type { MediaRef } from "../../core/render/extract-media.js";
import { extractMedia } from "../../core/render/extract-media.js";
import { rewriteMedia, type MediaRewriteMap } from "../../core/render/rewrite-media.js";
import { rewriteWikilinks } from "../../core/render/rewrite-wikilinks.js";
import type { MediaBlob, VaultAssets } from "./ports.js";

export interface RenderFieldsContext {
  assets: VaultAssets;
  sourcePath: string;
  vaultName: string;
}

export interface RenderedFields {
  fields: Record<string, string>;
  /** Media the fields use, uploaded before the card is sent. */
  media: MediaBlob[];
  /** Filenames the vault could not supply. A card with any of these is not sent. */
  missing: string[];
}

/**
 * Turns Obsidian links and embeds in field markdown into what Anki can show:
 * wikilinks become `obsidian://open` links, and media becomes `<img>` or
 * `[sound:…]` pointing at the content-hashed file name.
 */
export async function renderFields(
  fields: Record<string, string>,
  ctx: RenderFieldsContext,
): Promise<RenderedFields> {
  const withLinks: Record<string, string> = {};
  for (const [name, value] of Object.entries(fields)) {
    withLinks[name] = rewriteWikilinks(value, {
      resolveLink: (target, sourcePath) => ctx.assets.resolveLink(target, sourcePath),
      sourcePath: ctx.sourcePath,
      vaultName: ctx.vaultName,
    });
  }

  const refs: MediaRef[] = Object.values(withLinks).flatMap((value) => extractMedia(value));
  const map: MediaRewriteMap = {};
  const media = new Map<string, MediaBlob>();
  const missing = new Set<string>();
  for (const ref of refs) {
    if (map[ref.filename] !== undefined || missing.has(ref.filename)) continue;
    const blob = await ctx.assets.readMedia(ref.filename, ctx.sourcePath);
    if (blob === null) {
      missing.add(ref.filename);
      continue;
    }
    media.set(blob.finalName, blob);
    map[ref.filename] = { kind: ref.kind, finalName: blob.finalName };
  }

  const rendered: Record<string, string> = {};
  for (const [name, value] of Object.entries(withLinks)) {
    rendered[name] = rewriteMedia(value, map);
  }
  return { fields: rendered, media: [...media.values()], missing: [...missing] };
}
