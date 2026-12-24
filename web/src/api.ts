import type { Accepted, Draft, FieldError, Form, Plan, Queue, Scenario, Session } from "./types";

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

/** Whole numbers go as numbers. Anything else goes as typed, to be refused. */
function metres(text: string): number | string {
  const trimmed = text.trim();
  return /^\d{1,9}$/.test(trimmed) ? Number(trimmed) : trimmed;
}

export const api = {
  scenario: () => call<Scenario>("/scenario"),
  plan: (graphId: string, form: Form, signal: AbortSignal) =>
    call<Plan>("/plan", {
      method: "POST",
      signal,
      body: {
        graph_id: graphId,
        date: form.date,
        trip: {
          from: form.from,
          to: form.to,
          out: form.out,
          back: form.back,
          max_gap_m: metres(form.maxGap),
          budget_m: form.budget.trim() === "" ? null : metres(form.budget),
          avoid_stairs: form.avoidStairs,
          skip_stops: form.skip,
        },
      },
    }),
  session: () => call<Session>("/session"),
  signIn: (secret: string) => call<Session>("/session", { method: "POST", body: { secret } }),
  signOut: (csrf: string) => call<null>("/session", { method: "DELETE", csrf }),
  queue: () => call<Queue>("/review/offers"),
  draft: (csrf: string, body: unknown, signal: AbortSignal) =>
    call<Draft>("/draft", { method: "POST", csrf, body, signal }),
  review: (csrf: string, body: unknown) =>
    call<Accepted>("/review", { method: "POST", csrf, body }),
};
