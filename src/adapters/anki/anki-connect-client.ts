const ANKI_CONNECT_VERSION = 6;
const DEFAULT_ENDPOINT = "http://127.0.0.1:8765";

export interface AnkiConnectClientOptions {
  endpoint?: string;
  apiKey?: string;
  fetch?: typeof fetch;
  transport?: AnkiConnectTransport;
}

export interface AnkiConnectTransportResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

/** HTTP seam used by Obsidian to avoid Electron's browser CORS restrictions. */
export type AnkiConnectTransport = (
  endpoint: string,
  envelope: Record<string, unknown>,
) => Promise<AnkiConnectTransportResponse>;

export interface AnkiRequest {
  action: string;
  params?: Record<string, unknown>;
}

export interface AnkiResponse<TResult> {
  error: string | null;
  result: TResult;
}

/**
 * Adapts a `fetch` implementation to the transport seam. Only used by callers
 * that supply their own `fetch`. Inside Obsidian the plugin injects a
 * `requestUrl`-backed transport instead, because Electron blocks a plain
 * cross-origin `fetch` to AnkiConnect.
 */
function createFetchTransport(fetchImpl: typeof fetch): AnkiConnectTransport {
  return async (endpoint, envelope) =>
    fetchImpl(endpoint, {
      body: JSON.stringify(envelope),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
}

export class AnkiConnectClient {
  private readonly endpoint: string;
  private readonly apiKey: string | undefined;
  private readonly transport: AnkiConnectTransport;

  constructor(opts: AnkiConnectClientOptions = {}) {
    this.endpoint = opts.endpoint ?? DEFAULT_ENDPOINT;
    this.apiKey = opts.apiKey;
    const transport =
      opts.transport ??
      (opts.fetch ? createFetchTransport(opts.fetch) : undefined);
    if (!transport) {
      throw new Error(
        "AnkiConnectClient requires either a `transport` or a `fetch` implementation.",
      );
    }
    this.transport = transport;
  }

  async invoke<TResult>(request: AnkiRequest): Promise<TResult> {
    const envelope: Record<string, unknown> = {
      action: request.action,
      version: ANKI_CONNECT_VERSION,
      params: request.params ?? {},
    };
    if (this.apiKey !== undefined) {
      envelope.key = this.apiKey;
    }

    const response = await this.transport(this.endpoint, envelope);

    if (!response.ok) {
      throw new Error(`AnkiConnect HTTP ${response.status}`);
    }

    const payload = (await response.json()) as AnkiResponse<TResult>;
    if (payload.error !== null) {
      throw new Error(payload.error);
    }
    return payload.result;
  }

  version(): Promise<number> {
    return this.invoke<number>({ action: "version" });
  }

  deckNames(): Promise<string[]> {
    return this.invoke<string[]>({ action: "deckNames" });
  }

  modelNames(): Promise<string[]> {
    return this.invoke<string[]>({ action: "modelNames" });
  }
}
