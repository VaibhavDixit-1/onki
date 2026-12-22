import { describe, expect, it } from "vitest";

import type { RuleCard } from "../../../src/core/domain/rule-card.js";
import type { LiveNote } from "../../../src/core/sync/rule-sync-plan.js";
import { planNote } from "../../../src/core/sync/rule-sync-plan.js";
import type { PreparedCard } from "../../../src/core/sync/prepare-card.js";

function prepared(id: number | null, overrides: Partial<PreparedCard> = {}): PreparedCard {
  const card: RuleCard = {
    context: [],
    fields: {},
    firstLine: 0,
    id,
    idAt: 0,
    idSpan: null,
    idStyle: "line",
    lastLine: 0,
    model: "md-basic",
    ruleId: "r1",
    ruleName: "Inline",
    startOffset: 0,
    tags: [],
    ...overrides.card,
  };
  return {
    card,
    deck: "test",
    fields: { Front: "Q", Back: "A" },
    tags: ["obsidian"],
    ...overrides,
  };
}

function live(id: number, overrides: Partial<LiveNote> = {}): LiveNote {
  return {
    deck: "test",
    fields: { Front: "Q", Back: "A" },
    modelName: "md-basic",
    noteId: id,
    tags: ["obsidian"],
    ...overrides,
  };
}

describe("planNote", () => {
  it("creates cards with no id and reports ids no longer in Anki", () => {
    const plan = planNote([prepared(null), prepared(2)], new Map([[2, live(2)]]), {
      syncTagRemovals: false,
    });
    expect(plan.creates).toHaveLength(1);
    expect(plan.updates).toHaveLength(0);
    expect(plan.unchanged).toBe(1);
    expect(planNote([prepared(9)], new Map(), { syncTagRemovals: false }).missing).toHaveLength(1);
  });

  it("sends changed fields and deck, but not unchanged ones", () => {
    const plan = planNote(
      [prepared(1, { deck: "test::sub", fields: { Front: "New", Back: "A" } })],
      new Map([[1, live(1)]]),
      { syncTagRemovals: false },
    );
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]!.fields).toEqual({ Front: "New" });
    expect(plan.updates[0]!.deck).toBe("test::sub");
  });

  it("keeps Anki-only tags unless sync tag removals is on", () => {
    const item = prepared(1, { tags: ["obsidian"] });
    const note = live(1, { tags: ["obsidian", "leech"] });
    expect(planNote([item], new Map([[1, note]]), { syncTagRemovals: false }).updates).toHaveLength(0);
    const plan = planNote([item], new Map([[1, note]]), { syncTagRemovals: true });
    expect(plan.updates[0]!.removeTags).toEqual(["leech"]);
  });

  it("reports a card whose id belongs to another note type", () => {
    const plan = planNote([prepared(1)], new Map([[1, live(1, { modelName: "md-cloze" })]]), {
      syncTagRemovals: false,
    });
    expect(plan.mismatches).toHaveLength(1);
    expect(plan.updates).toHaveLength(0);
  });
});
