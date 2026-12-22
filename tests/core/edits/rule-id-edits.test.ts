import { describe, expect, it } from "vitest";

import type { RuleCard } from "../../../src/core/domain/rule-card.js";
import {
  applyEdits,
  collectIds,
  findOrphanIds,
  idEdits,
  removeLineEdits,
} from "../../../src/core/edits/rule-id-edits.js";

function card(overrides: Partial<RuleCard> = {}): RuleCard {
  return {
    context: [],
    fields: {},
    firstLine: 0,
    id: null,
    idAt: 0,
    idSpan: null,
    idStyle: "line",
    lastLine: 0,
    model: "md-basic",
    ruleId: "r1",
    ruleName: "Inline",
    startOffset: 0,
    tags: [],
    ...overrides,
  };
}

describe("rule id edits", () => {
  it("inserts an id in the style the rule uses", () => {
    const id = 1234567890123;
    const line = applyEdits("Front › Back", idEdits("Front › Back", [{ card: card({ idAt: 12 }), id }]));
    expect(line).toBe("Front › Back\n^1234567890123");

    const inline = applyEdits("Front › Back", idEdits("Front › Back", [
      { card: card({ idAt: 12, idStyle: "inline" }), id },
    ]));
    expect(inline).toBe("Front › Back ^1234567890123");

    const table = applyEdits("| A | B |", idEdits("| A | B |", [
      { card: card({ idAt: 9, idStyle: "table-obs" }), id },
    ]));
    expect(table).toBe("| A | B | %%^1234567890123%%");
  });

  it("replaces an existing id in place whatever its placement", () => {
    const md = "Front › Back\n^1111111111111";
    const existing = card({ id: 1111111111111, idSpan: [14, 27], idStyle: "line" });
    expect(applyEdits(md, idEdits(md, [{ card: existing, id: 2222222222222 }]))).toBe(
      "Front › Back\n^2222222222222",
    );
  });

  it("collects every 13-digit id in the note", () => {
    const md = "A › B\n^1234567890123\n| x | y %%^1234567890124%% |";
    expect([...collectIds(md)]).toEqual([1234567890123, 1234567890124]);
  });

  it("finds orphan id lines outside cards and removes them", () => {
    const md = "A › B\n^1234567890123\n^1234567890124";
    const cards = [card({ firstLine: 0, lastLine: 1 })];
    const orphans = findOrphanIds(md, cards);
    expect(orphans).toEqual([{ id: 1234567890124, line: 2 }]);
    expect(applyEdits(md, removeLineEdits(md, [2]))).toBe("A › B\n^1234567890123");
  });
});
