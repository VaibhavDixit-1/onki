/*
 * Shared markdown/code/math runtime for the "md" note types.
 * One copy of this file lives in collection.media and is loaded by every
 * note type via <script src="_md.js"></script> on the front template.
 * Because Anki inserts {{FrontSide}} into the back template, this script
 * (and its single init() call) runs once per side and processes every
 * [data-md] element that exists in the DOM at that point -- front fields
 * and back fields alike. No per-note-type copy of this file is needed.
 *
 * Pipeline per element: raw Anki field HTML -> cleanHTML() (turn Anki's
 * div/br/nbsp soup back into plain text with real newlines) -> markdown-it
 * (markdown -> HTML, math left untouched) -> DOMPurify (sanitize) ->
 * KaTeX auto-render (turn $..$, $$..$$, \(..\), \[..\] into math) ->
 * highlight.js (already run inside markdown-it's fence renderer).
 */
(function () {
  "use strict";

  const RESOURCE_PROMISE_KEY = "mdResourcePromise";
  const HLJS_THEME_LINK_ID = "md-hljs-theme";
  const originalSource = new WeakMap();

  // DOMPurify's default allowed-URI regex rejects custom schemes, which would
  // strip the href from every obsidian:// wikilink and source link. This is the
  // default with obsidian: added.
  const ALLOWED_URI_REGEXP =
    /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix|obsidian):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;

  // ---- 1. Dependencies: try the local media file first, fall back to a
  // pinned CDN build only if the local copy is missing (e.g. sync hiccup).
  const CSS = [
    { id: "katex-css", path: "_katex.css",
      cdn: "https://cdn.jsdelivr.net/npm/katex@0.18.1/dist/katex.min.css" },
  ];

  const SCRIPTS = [
    { id: "purify", path: "_purify.js",
      cdn: "https://unpkg.com/dompurify@3.4.12/dist/purify.min.js",
      loaded: () => typeof window.DOMPurify?.sanitize === "function" },
    { id: "hljs", path: "_hljs.js",
      cdn: "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.11.1/highlight.min.js",
      loaded: () => typeof window.hljs?.highlight === "function" },
    { id: "katex", path: "_katex.js",
      cdn: "https://cdn.jsdelivr.net/npm/katex@0.18.1/dist/katex.min.js",
      loaded: () => typeof window.katex?.render === "function" },
    { id: "katex-auto-render", path: "_katex-auto-render.js",
      cdn: "https://cdn.jsdelivr.net/npm/katex@0.18.1/dist/contrib/auto-render.min.js",
      loaded: () => typeof window.renderMathInElement === "function" },
    { id: "markdown-it", path: "_markdown-it.js",
      cdn: "https://cdn.jsdelivr.net/npm/markdown-it@14.3.0/dist/markdown-it.min.js",
      loaded: () => typeof window.markdownit === "function" },
  ];

  // A dead/offline network request can hang far longer than a simple
  // missing-file error would. Cap every load attempt so a missing resource
  // fails fast instead of stalling the whole card for many seconds.
  const LOAD_TIMEOUT_MS = 1200;
  function withTimeout(promise) {
    return Promise.race([promise, new Promise((resolve) => setTimeout(resolve, LOAD_TIMEOUT_MS))]);
  }

  function loadCSS({ path, cdn }) {
    return withTimeout(new Promise((resolve) => {
      if (document.querySelector(`link[href="${path}"],link[href="${cdn}"]`)) return resolve();
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = path;
      link.onload = resolve;
      link.onerror = () => {
        link.remove();
        const fallback = document.createElement("link");
        fallback.rel = "stylesheet";
        fallback.href = cdn;
        fallback.onload = resolve;
        fallback.onerror = resolve; // don't block the whole page on a missing theme
        document.head.appendChild(fallback);
      };
      document.head.appendChild(link);
    }));
  }

  function loadScript({ path, cdn, loaded }) {
    return withTimeout(new Promise((resolve) => {
      if (loaded()) return resolve();
      const tryUrl = (src, next) => {
        const script = document.createElement("script");
        script.src = src;
        script.async = false;
        script.onload = () => (loaded() ? resolve() : (script.remove(), next()));
        script.onerror = () => (script.remove(), next());
        document.head.appendChild(script);
      };
      tryUrl(path, () => tryUrl(cdn, resolve));
    }));
  }

  function loadResources() {
    return Promise.all([...CSS.map(loadCSS), ...SCRIPTS.map(loadScript)]);
  }

  // ---- 2a. domToText: walk the field's live DOM instead of regexing its
  // serialized innerHTML string. This is what makes literal "<"/">" in your
  // text (e.g. `#include <stdio.h>`, `$a > b$`) survive correctly: a text
  // node's .data is already-decoded plain text, so we control the *one*
  // place it gets re-escaped, instead of relying on the browser's own
  // innerHTML serialization (which re-escapes it in a way our old
  // string-based cleanHTML couldn't distinguish from a real tag).
  // Real elements (an <a>, <b>, <table> from a pasted HTML deck, an Anki
  // cloze <span>) are reproduced as actual tags so they keep working.
  const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link", "source", "col", "area", "base", "wbr"]);
  function escapeText(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function decodeEscapes(s) {
    // reverse of escapeText; order matters so "&amp;lt;" round-trips correctly
    return s.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
  }
  function domToText(node) {
    let out = "";
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += escapeText(child.data);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName.toLowerCase();
        if (tag === "br") {
          out += "\n";
        } else if (tag === "div") {
          // Anki wraps each visual line in its own plain <div>; treat it as
          // a newline rather than a real element.
          out += "\n" + domToText(child);
        } else {
          const attrs = Array.from(child.attributes)
            .map((a) => ` ${a.name}="${a.value.replace(/"/g, "&quot;")}"`).join("");
          out += VOID_TAGS.has(tag)
            ? `<${tag}${attrs}>`
            : `<${tag}${attrs}>${domToText(child)}</${tag}>`;
        }
      }
    }
    return out;
  }

  // ---- 2b. cleanHTML: normalize the plain-text string domToText produced
  // (indentation, heading spacers, blockquote markers, table blank lines)
  // and protect code spans/fences so nothing below touches their content.
  function cleanHTML(text) {
    if (typeof text !== "string") return "";

    const protectedChunks = [];
    const protect = (s) => {
      protectedChunks.push(s);
      return `@@MD_CODE_${protectedChunks.length - 1}@@`;
    };
    text = text
      .replace(/(`{3,}|~{3,})[^\n]*\n[\s\S]*?\1/g, protect) // fenced code
      .replace(/(?<!`)(`{1,2})(?!`)([\s\S]*?)\1(?!`)/g, protect); // inline code

    text = text
      .replace(/^(#{1,6})[ \t\u00A0]+/gim, "$1 ") // heading marker + spacer (incl. &nbsp; char)
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\n+/, "")
      .replace(/\n+$/g, "");

    // Strip indentation shared by every line (Anki/paste artifacts), so it
    // isn't misread as an indented code block.
    const lines = text.split("\n");
    const nonEmpty = lines.filter((l) => l.trim() !== "");
    const commonIndent = nonEmpty.length
      ? Math.min(...nonEmpty.map((l) => l.match(/^[ \t]*/)[0].length))
      : 0;
    if (commonIndent > 0) {
      text = lines.map((l) => (l.trim() === "" ? l : l.slice(commonIndent))).join("\n");
    }

    // Restore ">" blockquote markers (escaped to "&gt;" by domToText).
    text = text.replace(/^([ \t]{0,3})((?:&gt;[ \t]*)+)/gim, (_, indent, markers) =>
      indent + markers.replace(/&gt;/gi, ">"));

    // Markdown tables break if a blank line separates two table rows.
    const rows = text.split("\n");
    const isRow = (l) => /^\s*\|.*\|\s*$/.test(l || "");
    text = rows.filter((l, i) => l.trim() !== "" || !(isRow(rows[i - 1]) && isRow(rows[i + 1]))).join("\n");

    // Restore code with real characters: it's about to sit inside a fence
    // or code span, where literal "<"/">"/"&" are exactly what markdown-it
    // and highlight.js expect (they do their own, single, correct escaping).
    text = text.replace(/@@MD_CODE_(\d+)@@/g, (m, i) => decodeEscapes(protectedChunks[Number(i)] ?? m));
    return text;
  }

  // ---- 3. Protect $$...$$ / \[...\] blocks that span multiple lines from
  // earlier steps (line-joining, indent-stripping) before markdown parses
  // them. They're restored, untouched, right before rendering.
  function protectDisplayMath(text) {
    const blocks = [];
    const protect = (s, re) => s.replace(re, (_, body, wrap) => {
      blocks.push(wrap);
      return `@@MD_MATH_${blocks.length - 1}@@`;
    });
    text = text.replace(/^[ \t]*\$\$[ \t]*\n([\s\S]*?)\n[ \t]*\$\$[ \t]*$/gm,
      (m, body) => { blocks.push(`$$\n${body}\n$$`); return `@@MD_MATH_${blocks.length - 1}@@`; });
    text = text.replace(/\\\[[ \t]*\n([\s\S]*?)\n[ \t]*\\\]/g,
      (m, body) => { blocks.push(`\\[\n${body}\n\\]`); return `@@MD_MATH_${blocks.length - 1}@@`; });
    return { text, blocks };
  }
  function restoreDisplayMath(text, blocks) {
    return text.replace(/@@MD_MATH_(\d+)@@/g, (m, i) => blocks[i] ?? m);
  }

  // ---- 4. markdown-it inline rule: swallow a whole $..$, $$..$$, \(..\) or
  // \[..\] span before markdown-it's own emphasis/escape rules can mangle
  // it (e.g. underscores or asterisks inside a formula). The math itself is
  // rendered later by KaTeX's auto-render pass over the finished DOM.
  function addMathRule(md) {
    md.inline.ruler.before("escape", "math", (state, silent) => {
      const src = state.src, start = state.pos;
      let close;
      if (src.startsWith("$$", start)) close = "$$";
      else if (src[start] === "$") close = "$";
      else if (src.startsWith("\\(", start)) close = "\\)";
      else if (src.startsWith("\\[", start)) close = "\\]";
      else return false;
      const open = src.startsWith("$$", start) ? "$$" : src[start] === "$" ? "$" : src.slice(start, start + 2);

      let depth = 0;
      for (let i = start + open.length; i < state.posMax; i++) {
        if (depth === 0 && src.startsWith(close, i)) {
          if (!silent) {
            const token = state.push("math", "", 0);
            token.content = src.slice(start, i + close.length);
          }
          state.pos = i + close.length;
          return true;
        }
        if (src[i] === "\\") i++;
        else if (src[i] === "{") depth++;
        else if (src[i] === "}") depth--;
      }
      return false;
    });
    // tokens[i].content is a slice of the already-escaped source text (from
    // domToText). Decode it back to literal characters -- KaTeX needs raw
    // "<"/">" for things like \(a > b\) -- then re-escape only "&" and "<"
    // (never ">"; a lone ">" is safe in HTML text) so it can sit in the
    // rendered HTML string until KaTeX's auto-render pass reads it back out.
    md.renderer.rules.math = (tokens, i) =>
      decodeEscapes(tokens[i].content).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  }

  function escapeHtml(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  // ---- 5. Render one [data-md] element: markdown -> sanitized HTML.
  function renderMarkdown(el) {
    if (!el || el.dataset.mdDone === "true") return;
    if (typeof window.markdownit !== "function") return;

    const md = window.markdownit({
      html: typeof window.DOMPurify?.sanitize === "function", // let raw HTML through only if we can sanitize it
      breaks: true,
      typographer: true,
      linkify: true,
      highlight(code, lang) {
        if (!window.hljs) return escapeHtml(code);
        try {
          return lang && window.hljs.getLanguage(lang)
            ? window.hljs.highlight(code, { language: lang }).value
            : window.hljs.highlightAuto(code).value;
        } catch {
          return escapeHtml(code);
        }
      },
    });
    md.block.ruler.disable(["code"]); // require fenced code; indentation in Anki fields is often just alignment
    addMathRule(md);

    const raw = originalSource.get(el) ?? domToText(el);
    const protectedMath = protectDisplayMath(cleanHTML(raw));
    let html = md.render(protectedMath.text);
    html = restoreDisplayMath(html, protectedMath.blocks);

    el.innerHTML = window.DOMPurify?.sanitize
      ? window.DOMPurify.sanitize(html, {
          ALLOWED_URI_REGEXP,
          USE_PROFILES: { html: true },
        })
      : html;
    el.dataset.mdDone = "true";
  }

  // ---- 6. KaTeX pass: turns $..$, $$..$$, \(..\), \[..\] text nodes left
  // in the rendered HTML into actual math.
  function renderMath(el) {
    if (!el || el.dataset.mathDone === "true" || !window.renderMathInElement) return;
    window.renderMathInElement(el, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\(", right: "\\)", display: false },
      ],
      throwOnError: false,
    });
    el.dataset.mathDone = "true";
  }

  // ---- 7. Deck path, tags and source: small metadata row formatting.
  // "Parent::Child" deck/tag names become separate pieces.
  function formatMeta() {
    const deck = document.querySelector(".deck");
    if (deck && !deck.dataset.done) {
      deck.innerHTML = deck.textContent.split("::").filter(Boolean)
        .map((part) => `<span class="subdeck">${part}</span>`).join("&nbsp;/&nbsp;");
      deck.dataset.done = "true";
    }
    const tags = document.querySelector(".tags");
    if (tags && !tags.dataset.done) {
      const leaf = (t) => t.split("::").filter(Boolean).pop().trim();
      const items = tags.children.length
        ? Array.from(tags.children).map((el) => leaf(el.textContent))
        : tags.textContent.split(/\s+/).filter(Boolean).map(leaf);
      tags.innerHTML = items.map((t) => `<span class="tag">${t}</span>`).join("");
      tags.dataset.done = "true";
    }
  }

  // ---- 8. Swap highlight.js theme with Anki's night mode.
  function syncHljsTheme() {
    const dark = document.body.classList.contains("nightMode");
    const theme = dark ? "dark" : "light";
    let link = document.getElementById(HLJS_THEME_LINK_ID);
    if (!link) {
      link = document.createElement("link");
      link.id = HLJS_THEME_LINK_ID;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.dataset.theme === theme) return;
    link.dataset.theme = theme;
    link.href = `_hljs-${theme}.css`;
  }

  // ---- 9. Boot.
  function markdownElements() {
    return Array.from(document.querySelectorAll("[data-md]"));
  }

  // Process every not-yet-rendered [data-md] element currently in the DOM.
  // Capturing each element's source (via domToText, before Anki's own
  // MathJax pass can touch \(..\)/\[..\]) happens the moment we first see
  // that element, so this is safe to call repeatedly.
  async function processAll() {
    const els = markdownElements();
    if (els.length === 0) return;
    els.forEach((el) => {
      if (!originalSource.has(el)) originalSource.set(el, domToText(el));
    });
    syncHljsTheme();
    formatMeta();
    window[RESOURCE_PROMISE_KEY] = window[RESOURCE_PROMISE_KEY] || loadResources();
    await window[RESOURCE_PROMISE_KEY];
    els.forEach((el) => {
      renderMarkdown(el);
      renderMath(el);
    });
  }

  // Anki does NOT reload the page when flipping question -> answer; it
  // swaps the answer HTML into the existing page via innerHTML, and a
  // <script> tag inserted that way never auto-executes (this is true even
  // for the copy {{FrontSide}} carries onto the back template). So this
  // script's own top-level run may be the only time it ever executes for a
  // given card. A MutationObserver, once attached, keeps listening across
  // that swap regardless -- it notices the new [data-md] elements Anki just
  // inserted and processes them, which a second script tag could not do.
  if (!window.__mdObserverAttached) {
    window.__mdObserverAttached = true;
    new MutationObserver(() => processAll()).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", processAll, { once: true });
  } else {
    processAll();
  }
})();
