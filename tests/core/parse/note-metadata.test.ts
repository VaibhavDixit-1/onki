import { describe, expect, it } from "vitest";

import { parseNoteMetadata } from "../../../src/core/parse/note-metadata.js";

describe("parseNoteMetadata", () => {
  it("returns no deck or tags without frontmatter", () => {
    expect(parseNoteMetadata("# Note\nCapital › Paris")).toMatchObject({
      cardDeck: null,
      frontmatter: null,
      tags: [],
    });
  });

  it("normalises deck names, wikilinks and the cards-deck fallback", () => {
    expect(parseNoteMetadata("---\ndeck: a/b\n---").cardDeck).toBe("a::b");
    expect(parseNoteMetadata("---\ndeck: [[Languages]]\n---").cardDeck).toBe("Languages");
    expect(parseNoteMetadata("---\ncards-deck: Fallback\n---").cardDeck).toBe("Fallback");
  });

  it("normalises scalar tags (paths and wikilinks); a trailing # is a comment", () => {
    const meta = parseNoteMetadata("---\ntags: a/b [[Travel]] #comment\n---");
    expect(meta.tags).toEqual(["a::b", "Travel"]);
  });

  it("reads tags from a block list", () => {
    const meta = parseNoteMetadata("---\ntags:\n  - foo\n  - a/b\n  - - [[Trip]]\n---");
    expect(meta.tags).toEqual(["foo", "a::b", "Trip"]);
  });

  it("uses custom property names in order", () => {
    const meta = parseNoteMetadata("---\nclass: test/x\nkeywords: one\n---", {
      deckProperty: "class",
      tagsProperty: "keywords",
    });
    expect(meta.cardDeck).toBe("test::x");
    expect(meta.tags).toEqual(["one"]);
  });
});
