import type { TableRule } from "../../config/rules.js";
import type { RuleCard } from "../../domain/rule-card.js";
import { buildCard, contextAt } from "./card-builder.js";
import { convertCloze } from "./cloze-convert.js";
import type { Doc, GenContext } from "./doc.js";
import {
  escapeRegExp,
  HEADING_RE,
  splitCells,
  splitTitleTags,
  TABLE_SEPARATOR_RE,
} from "./patterns.js";

interface Template {
  /** Index of the line holding the closing `%%` or `-->`. */
  endLine: number;
  /** Anki field name to template text. */
  fields: Map<string, string>;
  /** True when the template defines the first field (and the second, unless cloze). */
  recognized: boolean;
  tags: string[];
}

const ROW_ID_RE = /[ \t]*(?:%%\^(\d{13})%%|<!--[ \t]*\^(\d{13})[ \t]*-->)/;
const BARE_ROW_ID_RE = /[ \t]+\^(\d{13})(?=[ \t]*\|?[ \t]*$)/;
const TEMPLATE_LINE_RE = /^[ \t]*([^:[\]\n]{1,40}?)[ \t]*:[ \t]?(.*)$/;
const PLACEHOLDER_RE = /\[\[[^\]\n]*\]\]|\[([^[\]\n]+)\]/g;

/**
 * Reads an optional `%% Field: text ... %%` (or `<!-- -->`) block between the
 * heading and the table. Lines without a `Field:` prefix continue the previous
 * field.
 */
function parseTemplate(
  doc: Doc,
  rule: TableRule,
  knownFieldNames: readonly string[],
  fromLine: number,
  sectionEnd: number,
): Template | null {
  let k = fromLine;
  while (k < sectionEnd && doc.isBlank(k)) k++;
  if (k >= sectionEnd) return null;

  const first = doc.t(k).trim();
  const delimiters = first.startsWith("%%")
    ? (["%%", "%%"] as const)
    : first.startsWith("<!--")
      ? (["<!--", "-->"] as const)
      : null;
  if (!delimiters) return null;

  const buffer: string[] = [];
  let j = k;
  for (; j < sectionEnd; j++) {
    let line = doc.t(j);
    if (j === k) line = line.trim().slice(delimiters[0].length);
    const close = line.lastIndexOf(delimiters[1]);
    if (close >= 0) {
      buffer.push(line.slice(0, close));
      break;
    }
    buffer.push(line);
  }
  if (j >= sectionEnd) return null;

  const known = new Map<string, string>();
  for (const name of [...rule.fields, ...knownFieldNames]) {
    if (name) known.set(name.toLowerCase(), name);
  }
  known.set("tags", "Tags");

  const entries: Array<[string, string]> = [];
  let current: [string, string] | null = null;
  for (const line of buffer) {
    const match = TEMPLATE_LINE_RE.exec(line);
    const canonical = match ? known.get((match[1] ?? "").trim().toLowerCase()) : undefined;
    if (match && canonical) {
      current = [canonical, match[2] ?? ""];
      entries.push(current);
    } else if (current) {
      current[1] += `\n${line}`;
    }
  }

  const fields = new Map<string, string>();
  for (const [name, text] of entries) fields.set(name, text.replace(/\s+$/, ""));
  const defines = (name: string | undefined): boolean =>
    !!name && [...fields.keys()].some((key) => key.toLowerCase() === name.toLowerCase());
  const recognized = defines(rule.fields[0]) && (rule.cloze || defines(rule.fields[1]));
  const tags = (fields.get("Tags") ?? "").split(/[\s,]+/).filter(Boolean);
  fields.delete("Tags");
  return { endLine: j, fields, recognized, tags };
}

/** Replaces `[Column]` and `[2]` with that row's cell; `[[wikilinks]]` are left alone. */
function fillTemplate(text: string, header: readonly string[], cells: readonly string[]): string {
  return text.replace(PLACEHOLDER_RE, (whole, name: string | undefined) => {
    if (name === undefined) return whole;
    const key = name.trim().toLowerCase();
    let index = header.indexOf(key);
    if (index < 0 && /^\d+$/.test(key)) index = Number(key) - 1;
    return index >= 0 && index < cells.length ? (cells[index] ?? "") : whole;
  });
}

/** `## Title MARKER` followed by a table: one card per row. */
export function generateTable(rule: TableRule, ctx: GenContext): RuleCard[] {
  const { doc, options } = ctx;
  const headingPattern = new RegExp(
    String.raw`^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*${escapeRegExp(rule.marker)}((?:[ \t]+#[^\s#]+)*)[ \t]*$`,
    "u",
  );
  const names = rule.fields.filter((name, index) => name || index === 0);
  if (names.length === 0) return [];
  const tagsColumn = (options.tableTagsColumn || "Tags").toLowerCase();
  const known = options.fieldNames?.(rule.model) ?? [];
  const idStyle = (`table-${options.tableIdStyle}`) as RuleCard["idStyle"];
  const cards: RuleCard[] = [];

  for (let i = 0; i < doc.n; i++) {
    if (doc.isBlocked(i)) continue;
    const heading = headingPattern.exec(doc.t(i));
    if (!heading) continue;

    const level = (heading[1] ?? "").length;
    const { tags: titleTags, title } = splitTitleTags(
      `${heading[2] ?? ""} ${heading[3] ?? ""}`.trim(),
    );
    let sectionEnd = doc.n;
    for (let k = i + 1; k < doc.n; k++) {
      if (!doc.isBlocked(k) && HEADING_RE.test(doc.t(k))) {
        sectionEnd = k;
        break;
      }
    }

    const context = [...contextAt(ctx.headings, i, level), ...(title ? [title] : [])];
    const template = parseTemplate(doc, rule, known, i + 1, sectionEnd);
    const useTemplate = template?.recognized ?? false;
    let j = template ? template.endLine + 1 : i + 1;

    while (j < sectionEnd) {
      const isTable =
        !doc.isBlocked(j) &&
        doc.t(j).includes("|") &&
        j + 1 < sectionEnd &&
        doc.t(j + 1).includes("|") &&
        TABLE_SEPARATOR_RE.test(doc.t(j + 1)) &&
        doc.t(j + 1).includes("-");
      if (!isTable) {
        j++;
        continue;
      }

      const header = splitCells(doc.t(j)).map((cell) => cell.trim().toLowerCase());
      const tagsIndex = header.indexOf(tagsColumn);
      let r = j + 2;
      for (; r < sectionEnd && !doc.isBlank(r) && doc.t(r).includes("|") && !doc.isBlocked(r); r++) {
        let raw = doc.t(r);
        let id: number | null = null;
        let idSpan: readonly [number, number] | null = null;
        const hit = ROW_ID_RE.exec(raw) ?? BARE_ROW_ID_RE.exec(raw);
        if (hit) {
          id = Number(hit[1] ?? hit[2]);
          idSpan = [doc.s(r) + hit.index, doc.s(r) + hit.index + hit[0].length];
          raw = raw.slice(0, hit.index) + raw.slice(hit.index + hit[0].length);
        }

        const cells = splitCells(raw);
        if (cells.every((cell) => !cell)) continue;

        const values: Record<string, string> = {};
        for (const name of names) values[name] = "";
        if (useTemplate && template) {
          for (const [name, text] of template.fields) {
            values[name] = fillTemplate(text, header, cells);
          }
        } else {
          const columns = cells.map((_cell, index) => index).filter((index) => index !== tagsIndex);
          names.forEach((name, k) => {
            const last = k === names.length - 1;
            values[name] = last
              ? columns.slice(k).map((index) => cells[index] ?? "").join("<br>")
              : (cells[columns[k] ?? -1] ?? "");
          });
        }

        const firstName = names[0] ?? "";
        if (rule.cloze) {
          const converted = convertCloze(
            values[firstName] ?? "",
            { curly: false, smart: true, symbol: rule.symbol },
            ctx.symbols,
          );
          if (converted.count === 0) continue;
          values[firstName] = converted.text;
        } else if (!(values[firstName] ?? "").trim()) {
          continue;
        }

        const rowTags =
          tagsIndex >= 0 ? (cells[tagsIndex] ?? "").split(/[\s,]+/).filter(Boolean) : [];
        const text = doc.t(r);
        const trimmed = text.replace(/[ \t]+$/, "");
        let position =
          trimmed.endsWith("|") && !trimmed.endsWith("\\|") ? trimmed.length - 1 : trimmed.length;
        while (position > 0 && text[position - 1] === " ") position--;

        cards.push(
          buildCard(ctx, rule, {
            context,
            extraTags: [...titleTags, ...(template?.tags ?? []), ...rowTags],
            firstLine: r,
            identity: { id, idAt: doc.s(r) + position, idSpan },
            idStyle,
            lastLine: r,
            pairs: Object.entries(values),
            startOffset: doc.s(r),
          }),
        );
      }
      j = r;
    }
    i = Math.max(i, j - 1);
  }
  return cards;
}
