import { describe, expect, it } from "vitest";

import { defaultRules } from "../../../../src/core/config/rules.js";
import type { RuleExtractOptions } from "../../../../src/core/parse/rules/doc.js";
import { extractRuleCards } from "../../../../src/core/parse/rules/extract-rule-cards.js";

const options: RuleExtractOptions = {
  globalTags: ["obsidian"],
  inlineId: false,
  tableIdStyle: "obs",
  tableTagsColumn: "Tags",
  tagsInsideCards: false,
};

function cards(markdown: string) {
  return extractRuleCards(markdown, defaultRules(), options);
}

describe("extractRuleCards", () => {
  it("makes one inline card with front and back fields", () => {
    const found = cards("Capital of France › Paris");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      model: "md-basic",
      fields: { Front: "Capital of France", Back: "Paris" },
    });
  });

  it("honours the reversed marker", () => {
    expect(cards("Bonjour ‹› Hello")[0]!.model).toBe("md-reversed");
  });

  it("makes one cloze card per paragraph", () => {
    const found = cards("The capital of ==France== is ==Paris==.\n\nAnother ==one==.");
    expect(found).toHaveLength(2);
    expect(found[0]!.model).toBe("md-cloze");
    expect(found[0]!.fields.Text).toContain("{{c1::France}}");
  });

  it("never makes cards from frontmatter, code, math or a symbol-marked cloze", () => {
    const md = [
      "---",
      "deck: test",
      "title: ==not a card== › nope",
      "---",
      "```",
      "x › y",
      "==z==",
      "```",
      "$$",
      "a › b",
      "$$",
      "==🟣symbol rule off==",
    ].join("\n");
    expect(cards(md)).toEqual([]);
  });

  it("a line makes at most one card: inline wins over cloze", () => {
    const found = cards("Capital › ==Paris==");
    expect(found).toHaveLength(1);
    expect(found[0]!.model).toBe("md-basic");
  });
});
