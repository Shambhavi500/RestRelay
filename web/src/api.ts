import type {
  Accepted,
  Destination,
  Draft,
  FieldError,
  HostMessage,
  Message,
  Plan,
  Queue,
  Session,
  Suggestion,
  Trip,
} from "./types";

const TIMEOUT_MS = 12_000;

export class ApiFailure extends Error {
  constructor(
    /** 0 means the server could not be reached. */
    readonly status: number,
    message: string,
    readonly code = "unreachable",
    readonly fields: FieldError[] = [],
  ) {
    super(message);
  }
}

type Options = { method?: string; body?: unknown; csrf?: string; signal?: AbortSignal };

async function call<T>(path: string, options: Options = {}): Promise<T> {
  const { method = "GET", body, csrf, signal } = options;
  const limit = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  let text: string;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiFailure(0, "We couldn’t reach RestRelay. Check your connection and try again.");
  }
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiFailure(502, "We got an answer we couldn’t read. Try again.", "unreadable");
  }
  if (!response.ok) {
    const error = (data as { error?: { code: string; message: string; fields?: FieldError[] } })
      ?.error;
    throw new ApiFailure(
      response.status,
      error?.message || "Something went wrong. Try again.",
      error?.code,
      error?.fields,
    );
  }
  return data as T;
}

type Request = { graph_id: string; date: string; trip: Trip };

const post = <T>(path: string, body: unknown, options: Options = {}) =>
  call<T>(path, { ...options, method: "POST", body });

export const api = {
  destinations: () =>
    call<{ destinations: Destination[] }>("/destinations").then((body) => body.destinations),
  plan: (request: Request, signal: AbortSignal) => post<Plan>("/plan", request, { signal }),
  suggest: (request: Request, signal: AbortSignal) =>
    post<{ options: Suggestion[] }>("/suggest", request, { signal }).then((body) => body.options),
  sendMessage: (message: HostMessage) => post<{ received: true }>("/messages", message),
  session: () => call<Session>("/session"),
  signIn: (secret: string) => post<Session>("/session", { secret }),
  signOut: (csrf: string) => call<null>("/session", { method: "DELETE", csrf }),
  queue: (graphId: string) =>
    call<Queue>(`/review/offers?graph_id=${encodeURIComponent(graphId)}`),
  messages: () => call<{ messages: Message[] }>("/review/messages").then((body) => body.messages),
  closeMessage: (csrf: string, id: number) =>
    post<null>("/review/messages/done", { id }, { csrf }),
  draft: (csrf: string, body: unknown, signal: AbortSignal) =>
    post<Draft>("/draft", body, { csrf, signal }),
  review: (csrf: string, body: unknown) => post<Accepted>("/review", body, { csrf }),
};
