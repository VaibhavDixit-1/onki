All three note types share one styling.css (just an @import) and one copy
of the runtime script, included once on the front template — the back
template pulls it in automatically via {{FrontSide}}.

Field lists (add these in Tools > Manage Note Types > Fields):
- Basic: Front, Back, Hint (optional), Source (optional)
- Basic (and reversed): Front, Back, Hint (optional), Source (optional)
- Cloze: Text, Back Extra, Hint (optional), Source (optional)

Layout: front is its own bordered box; hint (if present) sits above the
answer inside the second box, right below it, so front/hint/back text all
line up on the same left edge; deck, tags and source sit outside both
boxes on that same edge, kept visually consistent with each other.

md-basic-front

```html
<div class="flashcard">
  <div class="deck">{{Deck}}</div>
  {{#Tags}}<div class="tags">{{Tags}}</div>{{/Tags}}
  <div class="box">
    <div class="field field--front" data-md>{{Front}}</div>
  </div>
</div>

<script src="_md.js"></script>
```

md-basic-back

```html
{{FrontSide}}
<div class="flashcard">
  <div class="box">
    {{#Hint}}<div class="hint-row">{{hint:Hint}}</div>{{/Hint}}
    <div class="field field--back" data-md>{{Back}}</div>
  </div>
  {{#Source}}<div class="source" data-md>{{Source}}</div>{{/Source}}
</div>
```

md-reversed-front

```html
<div class="flashcard">
  <div class="deck">{{Deck}}</div>
  {{#Tags}}<div class="tags">{{Tags}}</div>{{/Tags}}
  <div class="box">
    <div class="field field--front" data-md>{{Back}}</div>
  </div>
</div>

<script src="_md.js"></script>
```

md-reversed-back

```html
{{FrontSide}}
<div class="flashcard">
  <div class="box">
    {{#Hint}}<div class="hint-row">{{hint:Hint}}</div>{{/Hint}}
    <div class="field field--back" data-md>{{Front}}</div>
  </div>
  {{#Source}}<div class="source" data-md>{{Source}}</div>{{/Source}}
</div>
```

md-cloze-front

```html
<div class="flashcard">
  <div class="deck">{{Deck}}</div>
  {{#Tags}}<div class="tags">{{Tags}}</div>{{/Tags}}
  <div class="box">
    {{#Hint}}<div class="hint-row">{{hint:Hint}}</div>{{/Hint}}
    <div class="field field--front" data-md>{{cloze:Text}}</div>
  </div>
</div>

<script src="_md.js"></script>
```

md-cloze-back

Cloze can't reuse {{FrontSide}} for the main box: Anki reveals the blank by
re-evaluating {{cloze:Text}} on the back, not by reusing the front's
already-rendered (still-hidden) HTML. So the back repeats the deck/tags/box
lines from the front (just those, not the whole card) and needs its own
script tag, since {{FrontSide}} isn't bringing one along here.

```html
<div class="flashcard">
  <div class="deck">{{Deck}}</div>
  {{#Tags}}<div class="tags">{{Tags}}</div>{{/Tags}}
  <div class="box">
    {{#Hint}}<div class="hint-row">{{hint:Hint}}</div>{{/Hint}}
    <div class="field field--front" data-md>{{cloze:Text}}</div>
  </div>
</div>
{{#Back Extra}}
<div class="flashcard">
  <div class="box">
    <div class="field field--back" data-md>{{Back Extra}}</div>
  </div>
</div>
{{/Back Extra}}
{{#Source}}<div class="flashcard"><div class="source" data-md>{{Source}}</div></div>{{/Source}}

<script src="_md.js"></script>
```

styling.css (identical for all three note types)

```css
@import url("_md.css");
```

---

Image Occlusion (separate note type: Add > Clone: Image Occlusion, then
edit its cards). Uses the stock fields, no new ones needed: Header, Image,
Occlusion, Back Extra, Comments. Header and Back Extra render as markdown.
Comments goes in the small source row. Written from the stock IO template
structure, not run in Anki. The back repeats the container and setup script
instead of using {{FrontSide}} to stay close to stock.

md-io-front

```html
<div class="flashcard">
  <div style="display: none">{{cloze:Occlusion}}</div>
  <div id="err"></div>
  <div class="deck">{{Deck}}</div>
  {{#Tags}}<div class="tags">{{Tags}}</div>{{/Tags}}
  {{#Header}}<div class="box"><div class="field field--front" data-md>{{Header}}</div></div>{{/Header}}
  <div class="box">
    <div id="image-occlusion-container">
      {{Image}}
      <canvas id="image-occlusion-canvas"></canvas>
    </div>
  </div>
</div>

<script>
try {
  anki.imageOcclusion.setup();
} catch (exc) {
  document.getElementById("err").innerHTML = `Error loading image occlusion. Is your Anki version up to date?<br><br>${exc}`;
}
</script>
<script src="_md.js"></script>
```

md-io-back

```html
<div class="flashcard">
  <div style="display: none">{{cloze:Occlusion}}</div>
  <div id="err"></div>
  <div class="deck">{{Deck}}</div>
  {{#Tags}}<div class="tags">{{Tags}}</div>{{/Tags}}
  {{#Header}}<div class="box"><div class="field field--front" data-md>{{Header}}</div></div>{{/Header}}
  <div class="box">
    <div id="image-occlusion-container">
      {{Image}}
      <canvas id="image-occlusion-canvas"></canvas>
    </div>
    <button id="toggle">Toggle Masks</button>
  </div>
  {{#Back Extra}}<div class="box"><div class="field field--back" data-md>{{Back Extra}}</div></div>{{/Back Extra}}
  {{#Comments}}<div class="source">{{Comments}}</div>{{/Comments}}
</div>

<script>
try {
  anki.imageOcclusion.setup();
} catch (exc) {
  document.getElementById("err").innerHTML = `Error loading image occlusion. Is your Anki version up to date?<br><br>${exc}`;
}
</script>
<script src="_md.js"></script>
```

styling.css for the Image Occlusion note type only

```css
@import url("_md.css");

/* Everything is in one .flashcard here, so boxes need their own gap. */
.box + .box,
.box + .source { margin-top: var(--box-gap); }

/* _md.css shrinks images to 50% and dims them at night. That would
   misalign the occlusion canvas, so reset it for the IO image only. */
#image-occlusion-container img {
  max-width: 100%;
  margin: 0;
  filter: none;
}

#toggle {
  display: block;
  margin-top: 0.75rem;
  font: inherit;
  font-size: var(--font-size-small);
  color: var(--tag-fg);
  background: var(--tag-bg);
  border: 0;
  border-radius: 0.3em;
  padding: 0.3em 0.7em;
  cursor: pointer;
}

#image-occlusion-canvas {
  --inactive-shape-color: #ffeba2;
  --active-shape-color: #ff8e8e;
  --inactive-shape-border: 1px #212121;
  --active-shape-border: 1px #212121;
  --highlight-shape-color: #ff9b2166;
  --highlight-shape-border: 1px #ff9b21;
}
```
