/**
 * HTTP mechanics of the app's one client (`shopClient.ts`). The transport knows nothing about the
 * session: it is given the headers to send and turns the answer into a value or one of three
 * errors. Same rules as the Stockkart Team app's transport, minus its device signing.
 *
 * - "Not reachable": no answer within the timeout, a connection or TLS error, a 5xx, or an answer
 *   that is not the API envelope. Thrown as {@link NotReachable}. Screens show one line and Retry.
 * - "Not authenticated": a 401 carrying the API error envelope. Thrown as {@link NotAuthenticated}.
 *   On `/auth/login` that is a wrong password; everywhere else the session is over.
 * - A refusal: any other 4xx carrying the envelope. Thrown as {@link ServerRefusal} with the
 *   server's text word for word, the status, and `data.code` when the server named one.
 *
 * Pure: no Expo or React Native import. `fetch` is injected so tests and the phone can differ.
 */
import type { ApiResponse } from './contracts';

/** `fetch` as the client uses it; injected so tests and the phone can differ. */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** `PATCH`: wave 7 (cafe tables, sold-out switches). */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** The server counts as not reachable after this long without an answer. */
export const DEFAULT_TIMEOUT_MS = 15_000;

/** Why the server counted as not reachable. */
export type NotReachableReason =
  /** No answer within the timeout. */
  | 'TIMEOUT'
  /** `fetch` rejected: no network, DNS, TLS not trusted, connection reset. */
  | 'CONNECTION'
  /** A 5xx response: the server answered but not with a result. */
  | 'SERVER_ERROR'
  /** A response that is not the API envelope (a proxy page, truncated JSON). */
  | 'BAD_ANSWER';

export class NotReachable extends Error {
  readonly kind = 'not_reachable' as const;
  readonly reason: NotReachableReason;
  readonly status: number | undefined;
  /** A 503's `Retry-After` in seconds (the server is busy for a moment), when it sent one. */
  retryAfterSeconds: number | undefined;

  constructor(reason: NotReachableReason, status?: number, cause?: unknown) {
    super(`server not reachable (${reason}${status ? ` ${status}` : ''})`);
    this.name = 'NotReachable';
    this.reason = reason;
    this.status = status;
    this.cause = cause;
  }
}

/** The server answered with a refusal (a 4xx other than 401 carrying the API error envelope). */
export class ServerRefusal extends Error {
  readonly kind = 'refusal' as const;
  readonly status: number;
  /** `data.code` (an `ErrorCode` name) when the server sent one; most refusals carry none. */
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ServerRefusal';
    this.status = status;
    this.code = code;
  }

  /** 402: the shop's plan has expired or does not include this feature. */
  get planProblem(): boolean {
    return this.status === 402;
  }
}

/** The server answered 401 with the API error envelope. `message` is its text word for word. */
export class NotAuthenticated extends Error {
  readonly kind = 'not_authenticated' as const;
  readonly status = 401 as const;

  constructor(message: string) {
    super(message);
    this.name = 'NotAuthenticated';
  }
}

export function isNotReachable(error: unknown): error is NotReachable {
  return error instanceof NotReachable;
}

export function isServerRefusal(error: unknown): error is ServerRefusal {
  return error instanceof ServerRefusal;
}

export function isNotAuthenticated(error: unknown): error is NotAuthenticated {
  return error instanceof NotAuthenticated;
}

export interface Transport {
  /**
   * One call. `headers` are sent as given plus `Accept: application/json`; a body is sent as JSON
   * (with `Content-Type: application/json`), or as it is when it is a `FormData`. Resolves with the envelope's `data`, or throws one of the
   * three errors above. Never retries.
   */
  send<T>(
    method: HttpMethod,
    url: string,
    headers: Record<string, string>,
    body: unknown,
    timeoutMs?: number,
  ): Promise<T>;
}

export function createTransport(fetchImpl: FetchLike = defaultFetch()): Transport {
  return {
    async send<T>(
      method: HttpMethod,
      url: string,
      headers: Record<string, string>,
      body: unknown,
      timeoutMs: number = DEFAULT_TIMEOUT_MS,
    ): Promise<T> {
      const sent: Record<string, string> = { Accept: 'application/json', ...headers };
      // A FormData body (the bill-photo upload) goes as it is: fetch sets the multipart boundary.
      const form = typeof FormData !== 'undefined' && body instanceof FormData ? body : null;
      let text: string | undefined;
      if (body !== undefined && !form) {
        sent['Content-Type'] = 'application/json';
        text = JSON.stringify(body);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method,
          headers: sent,
          body: form ?? text,
          signal: controller.signal,
        });
      } catch (error) {
        throw new NotReachable(isAbort(error) ? 'TIMEOUT' : 'CONNECTION', undefined, error);
      } finally {
        clearTimeout(timer);
      }

      if (response.status >= 500) {
        const failure = new NotReachable('SERVER_ERROR', response.status);
        failure.retryAfterSeconds = retryAfterOf(response);
        throw failure;
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        throw new NotReachable('BAD_ANSWER', response.status, error);
      }

      if (response.ok) {
        if (!isEnvelope(payload) || payload.success !== true) {
          throw new NotReachable('BAD_ANSWER', response.status);
        }
        return payload.data as T;
      }
      throw refusalOf(response.status, payload);
    },
  };
}

/**
 * The error for a non-2xx answer below 500: {@link NotAuthenticated} for 401,
 * {@link ServerRefusal} for the rest, or {@link NotReachable} when the body is not the envelope.
 * Exported for the PDF download, which reads the error body itself.
 */
export function refusalOf(status: number, payload: unknown): Error {
  const message = errorMessage(payload);
  if (message == null) {
    return new NotReachable('BAD_ANSWER', status);
  }
  if (status === 401) {
    return new NotAuthenticated(message);
  }
  return new ServerRefusal(status, message, errorCode(payload));
}

function isEnvelope(value: unknown): value is ApiResponse<unknown> {
  return typeof value === 'object' && value !== null && 'success' in value;
}

/** `data.message`, then `error`, then `message` (the web client's order); null when none. */
function errorMessage(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const p = payload as { data?: unknown; error?: unknown; message?: unknown };
  const data = p.data as { message?: unknown } | undefined;
  for (const candidate of [data?.message, p.error, p.message]) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate;
    }
  }
  return null;
}

function errorCode(payload: unknown): string | undefined {
  const data = (payload as { data?: unknown }).data;
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  const code = (data as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/** `Retry-After` in whole seconds (the server sends seconds, `HeavyKind.retryAfterSeconds`). */
function retryAfterOf(response: Response): number | undefined {
  const value = Number(response.headers?.get?.('Retry-After'));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export function defaultFetch(): FetchLike {
  return (input, init) => {
    const f = (globalThis as { fetch?: typeof fetch }).fetch;
    if (!f) {
      throw new Error('fetch is not available on this runtime');
    }
    return f(input, init);
  };
}
