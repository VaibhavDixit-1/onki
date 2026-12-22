# Onki syntax

Full reference: `docs.md` at the repo root. Examples: `test-vault/`.

## Frontmatter

```yaml
---
deck: test/biology      # becomes test::biology in Anki
tags: [biology, a/b]    # becomes biology, a::b
---
```

`deck` (then `cards-deck`) sets the deck; `tags` sets note-wide tags. Both
accept `[[wikilinks]]`. Frontmatter, fenced code and math never make cards.

## Rules and markers

| Kind | Write | Card |
| --- | --- | --- |
| Inline basic | `Front › Back` | md-basic |
| Inline reversed | `Front ‹› Back` | md-reversed |
| Multiline basic | `Front »` then back lines | md-basic |
| Multiline reversed | `Front «»` then back lines | md-reversed |
| Heading basic | `## Title »` then back lines | md-basic |
| Heading reversed | `## Title «»` then back lines | md-reversed |
| Table basic | `## Title [»]` above a table | one per row, md-basic |
| Table reversed | `## Title [«»]` above a table | one per row, md-reversed |
| Cloze | `==text==` | md-cloze |

`::` / `:::` inline forms, table cloze `[==]` and symbol cloze `==🟣text==`
are off by default. One line makes at most one card; match order is heading,
table, multiline, inline, cloze.

## Examples

```markdown
Capital of France › Paris
Bonjour ‹› Hello

What is ATP? »
The cell's energy currency.

## Photosynthesis [»]

| Plant part | Role |
| --- | --- |
| Leaf | Captures light |

The capital of ==France== is ==Paris==.
Explicit number: ==2:this is number two==.
With a hint: ==Photosynthesis::process that makes sugar==.
```

Table cards can fill fields from cells with a `%% … %%` block above the table:

```markdown
## Capitals [»]
%%
Front: What is the capital of [Country]?
Back: [Capital]
%%
| Country | Capital |
| --- | --- |
| France | Paris |
```

## Anki note ids

Onki writes a 13-digit `^id` line under each card, or at the end of the line /
last table cell depending on settings. All placements are read. **Do not write
or change ids yourself.**

## Media and links (fields are raw markdown)

- Images: `![[img.png]]`, `![[img.png|300]]` (width), `![alt](path/img.png)`.
- Audio/video: `![[a.mp3]]`, `![[a.wav]]`, `![[v.mp4]]` become Anki `[sound:]`.
- Wikilinks: `[[Note]]`, `[[Note|alias]]`, `[[Note#Heading]]`,
  `[[Note#^block]]` become clickable `obsidian://` links in Anki.
- `![[note]]` of a markdown note is not media; do not use it for images.

Never write HTML for field text. Anki's note types render the markdown, and
Onki writes media references in the form Anki recognises so Check Media keeps
the files.
