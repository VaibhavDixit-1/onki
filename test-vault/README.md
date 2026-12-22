# Test vault

Manual fixtures for Onki. Open this folder in Obsidian, enable the plugin and
run the commands. Decks are `test` or a subdeck of it. Syntax: [docs.md](../docs.md).

## Setup

1. Anki with AnkiConnect, using a throwaway profile.
2. Create the three note types from `anki/note-types.md`: `md-basic`,
   `md-reversed`, `md-cloze` (fields Front/Back/Hint/Source,
   Text/Back Extra/Hint/Source). Copy `anki/collection.media/` into Anki's
   `collection.media/` so markdown, math and Obsidian links render.
   If you installed the note types earlier, replace their templates.
3. `npm run build`, then open `test-vault/` in Obsidian and enable Onki.

## Notes

| Note | Tests | Expected |
| --- | --- | --- |
| `inline.md` | `›`, `‹›` | 2 basic, 1 reversed card |
| `multiline.md` | `»`, blank line, `<!---->` | 3 basic cards |
| `headings.md` | `## … »`, marker-only line | 2 basic cards |
| `cloze.md` | `==…==`, `==2:…==`, hint, symbol | 3 cloze cards; symbol line gives none |
| `tables.md` | `[»]`, `%%` template, `[«»]` | 4 basic rows, 2 reversed rows |
| `deck-slash.md` | `deck: test/french`, scalar tags | 1 card in `test::french`, tags greetings + a::b |
| `deck-link.md` | `deck: [[test]]`, list tags | 1 card in `test`, tags Travel + Trip-Planning |
| `deck-fallback.md` | `cards-deck` fallback | 1 card in `test::fallback` |
| `source.md` | Source link label | `source > Biology > Cells > Membrane structure` |
| `wikilinks.md` | `[[capital]]` in front, back, table | Clickable `obsidian://` links (needs `capital.md`) |
| `media.md` | `![[…]]`, `![](…)`, audio | 3 cards with images/sound in Anki |
| `edge-cases.md` | frontmatter, code, math, overlap | 2 cards; code, math, empty marker give none |
| `sync-cards.md`, `sync-move.md` | sync steps below | 3 basic cards |

`test-image.png` and `test-audio.wav` are included in this folder.

## Sync checks

1. "Update Anki from current note" on `sync-cards.md`: 3 cards, each with a new `^id`.
2. Edit card A, sync: Anki updates without a prompt.
3. Add `deck: test/sync` to frontmatter, sync: all 3 move to `test::sync`.
4. Move card B's line to `sync-move.md`, sync both: id kept, no prompt.
5. Delete card C's text, keep its id, sync: prompt to delete/keep/decide later.
6. Choose "decide later", then "Update Anki from vault": nothing deleted.
7. Delete a card in Anki, sync its note: recreated with a new id (or asks first).
8. "Delete the card at the cursor from Anki": asks before deleting.

To clear plugin state (notes are local and gitignored, so they are not reset):
`npm run test-vault:reset`, then reload Obsidian (Ctrl/Cmd+R).
