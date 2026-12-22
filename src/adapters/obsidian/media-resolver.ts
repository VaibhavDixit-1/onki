import type { App } from "obsidian";

import type { MediaBlob } from "../../application/rule-sync/ports.js";

// Tiny MIME table — only the extensions supported by `extractMedia`.
const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  tiff: "image/tiff",
  webp: "image/webp",
  avif: "image/avif",
  mp3: "audio/mpeg",
  webm: "audio/webm",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  "3gp": "audio/3gpp",
  flac: "audio/flac",
  // Opus is Ogg-encapsulated; `audio/opus` is not a registered type.
  opus: "audio/ogg",
};

function extOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot < 0 ? "" : filename.slice(dot + 1).toLowerCase();
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i]!;
    out += v.toString(16).padStart(2, "0");
  }
  return out;
}

async function sha1Hex(bytes: Uint8Array): Promise<string> {
  // Slice into a fresh, non-shared ArrayBuffer for WebCrypto. Cheap and
  // sidesteps `SharedArrayBuffer` typing complications when the input is a
  // view over an offset slice.
  const copy = bytes.slice();
  const digest = await crypto.subtle.digest("SHA-1", copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Hash per vault file, keyed by path and checked against size and mtime. A file
 * that has not changed keeps its hash, so a sync does not re-read and re-hash
 * every image in the vault.
 */
const hashCache = new Map<string, { finalName: string; mtime: number; size: number }>();

/** Reads one vault file by the name a note uses for it. Null when missing or unreadable. */
export async function readMediaFile(
  app: App,
  sourcePath: string,
  filename: string,
): Promise<MediaBlob | null> {
  const dest = app.metadataCache.getFirstLinkpathDest(filename, sourcePath);
  if (dest === null) return null;
  const ext = extOf(filename);
  const mime = MIME_BY_EXT[ext] ?? "application/octet-stream";
  const read = async (): Promise<Uint8Array> => new Uint8Array(await app.vault.readBinary(dest));

  const cached = hashCache.get(dest.path);
  if (cached && cached.mtime === dest.stat.mtime && cached.size === dest.stat.size) {
    return { finalName: cached.finalName, mime, read };
  }

  let bytes: Uint8Array;
  try {
    bytes = await read();
  } catch {
    return null;
  }
  const hash = await sha1Hex(bytes);
  const finalName = ext.length > 0 ? `${hash}.${ext}` : hash;
  hashCache.set(dest.path, { finalName, mtime: dest.stat.mtime, size: dest.stat.size });
  return { finalName, mime, read };
}
