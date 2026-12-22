import { describe, expect, it } from "vitest";

import { rewriteMedia } from "../../../src/core/render/rewrite-media.js";

const map = {
  "img.png": { kind: "image" as const, finalName: "abc.png" },
  "sound.mp3": { kind: "audio" as const, finalName: "abc.mp3" },
};

describe("rewriteMedia", () => {
  it("writes Anki-recognised image references and preserves width", () => {
    expect(rewriteMedia("![[img.png|300]]", map)).toBe('<img src="abc.png" width="300">');
  });

  it("escapes alt text in image references", () => {
    const local = { "img.png": { kind: "image" as const, finalName: "abc.png" } };
    expect(rewriteMedia('![a "quote"](img.png)', local)).toBe(
      '<img src="abc.png" alt="a &quot;quote&quot;">',
    );
  });

  it("writes Anki-recognised sound references", () => {
    expect(rewriteMedia("![[sound.mp3]]", map)).toBe("[sound:abc.mp3]");
  });

  it("leaves unmapped embeds untouched", () => {
    expect(rewriteMedia("![[missing.png]] and ![[img.png]]", map)).toBe(
      "![[missing.png]] and <img src=\"abc.png\">",
    );
  });
});
