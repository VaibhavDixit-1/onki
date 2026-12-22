import { defaultRules, mergeRules, type Rule, type TableIdStyle } from "./rules.js";
import { mergeSyncScope, type SyncScopeSettings } from "./sync-scope.js";

export type LogLevelSetting = "debug" | "info" | "warn" | "error";

export interface AnkiLaunchSettings {
  /** Start Anki automatically when AnkiConnect does not answer. */
  enabled: boolean;
  /** Empty means "detect a known install location at launch time". */
  command: string;
  /** How long a sync waits for AnkiConnect before giving up. */
  waitSeconds: number;
}

export const MIN_ANKI_WAIT_SECONDS = 5;
export const MAX_ANKI_WAIT_SECONDS = 300;

export interface RenderPreviewSettings {
  enabled: boolean;
  features: {
    cloze: boolean;
    anchor: boolean;
  };
}

export interface FlashcardsSettings {
  syncScope: SyncScopeSettings;
  /** Name of an Obsidian SecretStorage entry, never the secret value itself. */
  ankiConnectApiKeySecret: string;
  ankiLaunch: AnkiLaunchSettings;
  contextSeparator: string;
  /** Comma separated property names for the deck. `cards-deck` is the last fallback. */
  deckProperty: string;
  defaultDeck: string;
  defaultTags: string[];
  folderBasedDecks: boolean;
  folderDeckPrefix: string;
  /** Outline text that is or will become a card in the editor. */
  highlightCards: boolean;
  /** Write ids at the end of inline and single-line cloze cards instead of on their own line. */
  inlineId: boolean;
  logLevel: LogLevelSetting;
  logToFile: boolean;
  /** What to do with a card whose `^id` no longer exists in Anki. */
  missingNotes: "ask" | "recreate";
  perfTracing: boolean;
  renderPreview: RenderPreviewSettings;
  rules: Rule[];
  showRibbonIcon: boolean;
  /** Anki field that receives the link back to the note. Skipped when the note type lacks it. */
  sourceFieldName: string;
  /** Remove tags in Anki that the note no longer has. Off keeps Anki-only tags such as `leech`. */
  syncTagRemovals: boolean;
  tableIdStyle: TableIdStyle;
  /** Table column whose cells become that row's tags. */
  tableTagsColumn: string;
  /** Also take `#tags` typed inside a card's own text. */
  tagsInsideCards: boolean;
  /** Comma separated property names; the first one with values wins. */
  tagsProperty: string;
}

export const DEFAULT_SETTINGS: FlashcardsSettings = {
  syncScope: mergeSyncScope(undefined),
  ankiConnectApiKeySecret: "",
  ankiLaunch: { enabled: true, command: "", waitSeconds: 60 },
  contextSeparator: " > ",
  deckProperty: "deck",
  defaultDeck: "Default",
  defaultTags: ["obsidian"],
  folderBasedDecks: true,
  folderDeckPrefix: "",
  highlightCards: true,
  inlineId: false,
  logLevel: "info",
  logToFile: true,
  missingNotes: "recreate",
  perfTracing: false,
  renderPreview: {
    enabled: true,
    features: {
      cloze: true,
      anchor: true,
    },
  },
  rules: defaultRules(),
  showRibbonIcon: true,
  sourceFieldName: "Source",
  syncTagRemovals: false,
  tableIdStyle: "obs",
  tableTagsColumn: "Tags",
  tagsInsideCards: false,
  tagsProperty: "tags",
};

export function mergeSettings(
  data: unknown,
  defaults: FlashcardsSettings = DEFAULT_SETTINGS,
): FlashcardsSettings {
  if (!data || typeof data !== "object") {
    return defaults;
  }

  const candidate = data as Partial<FlashcardsSettings>;
  const renderPreviewCandidate =
    candidate.renderPreview && typeof candidate.renderPreview === "object"
      ? (candidate.renderPreview as Partial<RenderPreviewSettings>)
      : undefined;
  const renderPreviewFeaturesCandidate =
    renderPreviewCandidate?.features &&
    typeof renderPreviewCandidate.features === "object"
      ? (renderPreviewCandidate.features as Partial<RenderPreviewSettings["features"]>)
      : undefined;

  return {
    ...defaults,
    ...candidate,
    syncScope: mergeSyncScope(candidate.syncScope ?? defaults.syncScope),
    ankiLaunch: mergeAnkiLaunch(defaults.ankiLaunch, candidate.ankiLaunch),
    deckProperty: mergeProperty(candidate.deckProperty, defaults.deckProperty),
    inlineId: mergeFlag(candidate.inlineId, defaults.inlineId),
    missingNotes: candidate.missingNotes === "ask" ? "ask" : defaults.missingNotes,
    sourceFieldName: mergeProperty(candidate.sourceFieldName, defaults.sourceFieldName),
    syncTagRemovals: mergeFlag(candidate.syncTagRemovals, defaults.syncTagRemovals),
    tableIdStyle:
      candidate.tableIdStyle === "html" || candidate.tableIdStyle === "plain" || candidate.tableIdStyle === "obs"
        ? candidate.tableIdStyle
        : defaults.tableIdStyle,
    tableTagsColumn: mergeProperty(candidate.tableTagsColumn, defaults.tableTagsColumn),
    tagsInsideCards: mergeFlag(candidate.tagsInsideCards, defaults.tagsInsideCards),
    rules: mergeRules(candidate.rules, defaults.rules),
    tagsProperty: mergeProperty(candidate.tagsProperty, defaults.tagsProperty),
    defaultTags: Array.isArray(candidate.defaultTags)
      ? candidate.defaultTags.filter(
          (value): value is string => typeof value === "string",
        )
      : defaults.defaultTags,
    renderPreview: {
      ...defaults.renderPreview,
      ...(renderPreviewCandidate ?? {}),
      features: {
        ...defaults.renderPreview.features,
        ...(renderPreviewFeaturesCandidate ?? {}),
      },
    },
  };
}

/**
 * Values persisted by an older build (or hand-edited) are clamped rather than
 * rejected: a nonsensical wait would otherwise hang a sync for hours.
 */
function mergeAnkiLaunch(
  defaults: AnkiLaunchSettings,
  candidate: Partial<AnkiLaunchSettings> | undefined,
): AnkiLaunchSettings {
  if (!candidate || typeof candidate !== "object") return defaults;
  return {
    enabled:
      typeof candidate.enabled === "boolean"
        ? candidate.enabled
        : defaults.enabled,
    command:
      typeof candidate.command === "string"
        ? candidate.command
        : defaults.command,
    waitSeconds: clampWaitSeconds(candidate.waitSeconds, defaults.waitSeconds),
  };
}

function clampWaitSeconds(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(
    MAX_ANKI_WAIT_SECONDS,
    Math.max(MIN_ANKI_WAIT_SECONDS, Math.round(value)),
  );
}

function mergeFlag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function mergeProperty(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : fallback;
}

