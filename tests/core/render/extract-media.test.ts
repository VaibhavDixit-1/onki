import { describe, expect, it } from "vitest";

import { extractMedia } from "../../../src/core/render/extract-media.js";

describe("extractMedia", () => {
  it("extracts wikilink images, with optional width", () => {
    const plain = extractMedia("![[a.png]]")[0];
    expect(plain).toMatchObject({ kind: "image", filename: "a.png" });
    expect(plain!.width).toBeUndefined();
    expect(extractMedia("![[a.png|200]]")[0]).toMatchObject({
      kind: "image",
      filename: "a.png",
      width: 200,
    });
  });

  it("extracts markdown images, decoding the path and keeping alt text", () => {
    expect(extractMedia("![alt text](my%20file.png)")[0]).toMatchObject({
      kind: "image",
      filename: "my file.png",
      alt: "alt text",
    });
  });

  it("extracts audio embeds in both syntaxes", () => {
    expect(extractMedia("![[a.mp3]]")[0]).toMatchObject({ kind: "audio", filename: "a.mp3" });
    expect(extractMedia("![](a.wav)")[0]).toMatchObject({ kind: "audio", filename: "a.wav" });
    expect(extractMedia("![[a.opus]]")[0]).toMatchObject({ kind: "audio" });
  });

  it("ignores remote and non-media targets", () => {
    expect(extractMedia("![](https://a.b/c.png)")).toEqual([]);
    expect(extractMedia("![](//a.b/c.png)")).toEqual([]);
    expect(extractMedia("![[note.md]]")).toEqual([]);
  });

  it("ignores embeds inside code and comments", () => {
    expect(extractMedia("`![[a.png]]`")).toEqual([]);
    expect(extractMedia("```\n![[a.png]]\n```")).toEqual([]);
    expect(extractMedia("<!-- ![[a.png]] -->")).toEqual([]);
  });
});
