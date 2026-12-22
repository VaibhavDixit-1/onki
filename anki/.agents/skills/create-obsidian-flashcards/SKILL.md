---
name: create-obsidian-flashcards
description: Create or improve Anki flashcards inside Obsidian notes using Onki's rule syntax. Use when a user asks to turn notes or study material into cards, revise weak cards, or choose a supported card type. Do not use for editing Anki notes directly or for summaries with no flashcard output.
---

# Create Onki flashcards

Create a small set of useful retrieval prompts from the source. Preserve its
meaning, and use only Onki syntax from
[plugin syntax](references/plugin-syntax.md). For card-writing quality, see
[card design](references/card-design.md).

## Workflow

1. Pick the learning goal and the part of the source in scope.
2. Find durable ideas worth retrieving; do not card every sentence.
3. Check existing cards in the note; avoid exact and semantic duplicates.
4. Draft a clear cue and the smallest answer that fully satisfies it.
5. Choose a rule (inline, reversed, multiline, heading, table, cloze) from
   `plugin-syntax.md`.
6. If editing files, place cards near the relevant source. Preserve unrelated
   prose and frontmatter (`deck`, `tags`).
7. Re-read each card without nearby prose; fix ambiguity and answer leakage.
8. Report what changed, how many cards, and any claims needing the user's
   judgment. For a preview only, show Markdown and do not edit files.

## Onki invariants

- Obsidian is the authoring source; never edit the Anki note directly.
- Every card is a rule tied to a note type (`md-basic`, `md-reversed`,
  `md-cloze`). Do not invent new syntax or write HTML for field text.
- Markers (`›`, `‹›`, `»`, `«»`, `::`, `:::`, `==`) stay as typed.
- Put `deck:` and `tags:` in frontmatter; `a/b` means `a::b`.
- Never write or change `^id` markers: Onki writes 13-digit Anki ids during
  sync. Leave existing ids alone when editing around a card.
- No `#card` hashtag cards, no `^q-` anchors, no v1/upstream syntax.
- Do not run a sync unless the user asks; writing cards and changing Anki are
  separate actions.
