# Onki

Obsidian plugin that syncs markdown notes to Anki through AnkiConnect. Personal fork of [reuseman/flashcards-obsidian](https://github.com/reuseman/flashcards-obsidian), rewritten around configurable syntax rules. Desktop only.

Obsidian is the source of truth: write cards in your notes, run a sync, and Anki matches. Review history stays in Anki.

## Requirements

- Obsidian (desktop)
- Anki with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on
- Three Anki note types, created by you: `md-basic` (Front, Back, Hint, Source), `md-reversed` (Front, Back, Hint, Source), `md-cloze` (Text, Back Extra, Hint, Source). Definitions and media are in `anki/note-types.md` and `anki/collection.media/`.

Onki never creates or changes note types.

## Install (manual)

```sh
npm install
npm run build
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/onki/`, then enable Onki in Obsidian. For development, `npm run dev` rebuilds and copies into `test-vault/`.

## Use

1. Set `deck:` and `tags:` in the note's properties.
2. Write a card, for example:

   ```markdown
   Capital of France › Paris

   ==Cloze== deletions work too.
   ```

3. Command palette: **Update Anki from current note** or **Update Anki from vault**.

Syntax, decks, tags, ids, sync and deletion rules: [docs.md](docs.md). Syntax examples: `test-vault/`.

## For contributors and agents

Start with [AGENTS.md](AGENTS.md). Design notes: [ARCHITECTURE.md](ARCHITECTURE.md), [docs/decisions.md](docs/decisions.md). Open work: [docs/plans/todo.md](docs/plans/todo.md).

## License

See [LICENSE](LICENSE).
