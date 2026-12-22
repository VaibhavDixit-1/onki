import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { defaultRules } from "../../src/core/config/rules.js";
import { mergeTags } from "../../src/core/parse/rules/patterns.js";
import { parseNoteMetadata } from "../../src/core/parse/note-metadata.js";
import { extractRuleCards } from "../../src/core/parse/rules/extract-rule-cards.js";

const VAULT = join(process.cwd(), "test-vault");

/** Parsing every fixture guards against syntax regressions in the shipped rules. */
describe("test-vault fixtures", () => {
  it("every note parses without throwing", () => {
    const notes = readdirSync(VAULT).filter((name) => name.endsWith(".md"));
    expect(notes.length).toBeGreaterThan(5);

    let total = 0;
    for (const name of notes) {
      const markdown = readFileSync(join(VAULT, name), "utf8");
      const meta = parseNoteMetadata(markdown, { deckProperty: "deck", tagsProperty: "tags" });
      const cards = extractRuleCards(markdown, defaultRules(), {
        globalTags: mergeTags(["obsidian"], meta.tags),
        inlineId: false,
        tableIdStyle: "obs",
        tableTagsColumn: "Tags",
        tagsInsideCards: false,
      });
      for (const card of cards) {
        expect(card.model).toMatch(/^md-(basic|reversed|cloze)$/);
        expect(Object.keys(card.fields).length).toBeGreaterThan(0);
      }
      total += cards.length;
    }
    expect(total).toBeGreaterThan(10);
  });
});
