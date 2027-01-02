/** HTTP attempt, response parsing and retry timing of the server client. */
import { ArcPayError, type ArcPayErrorType } from "../core/errors";
import type { ArcPayClientOptions } from "./config";

export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The operation was aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("The operation was aborted", "AbortError"));
      },
      { once: true },
    );
  });

const defaultRetryDelayMs = (attempt: number): number => {
  const baseMs = Math.min(100 * 2 ** Math.max(0, attempt - 1), 1_000);
  return baseMs + Math.floor(Math.random() * baseMs);
};

export const resolveRetryDelayMs = (
  retryDelayMs: ArcPayClientOptions["retryDelayMs"],
  attempt: number,
  error: ArcPayError,
): number => {
  const value = typeof retryDelayMs === "function" ? retryDelayMs(attempt, error) : retryDelayMs;
  if (value === undefined) {
    const retryAfterMs =
      error.retryAfterSeconds === undefined ? undefined : error.retryAfterSeconds * 1_000;
    const delayMs = defaultRetryDelayMs(attempt);
    return retryAfterMs === undefined ? delayMs : Math.max(delayMs, retryAfterMs);
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_retry_options",
      message: "retryDelayMs must be a non-negative finite number",
      retryable: false,
    });
  }
  return value;
};

interface APIErrorBody {
  error?: {
    type?: string;
    code?: string;
    message?: string;
    param?: string;
    request_id?: string;
    decline_code?: string;
  };
}

const isPublicErrorType = (value: unknown): value is ArcPayErrorType =>
  value === "validation_error" ||
  value === "authentication_error" ||
  value === "authorization_error" ||
  value === "state_error" ||
  value === "rate_limit_error" ||
  value === "api_error";

const isRetryableError = (type: ArcPayErrorType, status: number, code?: string): boolean => {
  if (type === "rate_limit_error") return true;
  if (code === "timeout") return false;
  return type === "api_error" && status >= 500;
};

const parseRetryAfterSeconds = (value: string | null): number | undefined => {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const dateMs = Date.parse(value);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
};

const parseErrorResponse = async (res: Response): Promise<ArcPayError> => {
  let body: APIErrorBody = {};
  try {
    body = (await res.json()) as APIErrorBody;
  } catch {
    /* keep default error below */
  }
  const detail = body.error ?? {};
  const type = isPublicErrorType(detail.type)
    ? detail.type
    : res.status >= 500
      ? "api_error"
      : "validation_error";
  return new ArcPayError({
    type,
    code: detail.code,
    message: detail.message ?? `Request failed with status ${res.status}`,
    param: detail.param,
    requestId: detail.request_id ?? res.headers.get("x-request-id") ?? undefined,
    declineCode: detail.decline_code,
    retryable: isRetryableError(type, res.status, detail.code),
    retryAfterSeconds: parseRetryAfterSeconds(res.headers.get("retry-after")),
  });
};

export const parseSuccessResponse = async <T>(res: Response): Promise<T> => {
  if (res.status === 204 || res.headers.get("content-length") === "0") {
    return undefined as T;
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return undefined as T;
  }
  return (await res.json()) as T;
};

/**
 * One HTTP attempt under its own timeout. Answers the successful response or the error to retry
 * or throw.
 */
export const sendAttempt = async (
  send: (signal: AbortSignal) => Promise<Response>,
  timeoutMs: number,
  callerSignal: AbortSignal | undefined,
): Promise<{ response: Response } | { error: ArcPayError }> => {
  const timeoutController = new AbortController();
  const timeout = setTimeout(() => timeoutController.abort(), timeoutMs);
  const signal = callerSignal
    ? AbortSignal.any([callerSignal, timeoutController.signal])
    : timeoutController.signal;

  try {
    const res = await send(signal);
    clearTimeout(timeout);
    if (res.ok) return { response: res };
    return { error: await parseErrorResponse(res) };
  } catch (err) {
    clearTimeout(timeout);
    const timedOut = timeoutController.signal.aborted && !callerSignal?.aborted;
    return {
      error: new ArcPayError({
        type: timedOut ? "api_error" : "network_error",
        code: timedOut ? "request_timeout" : undefined,
        message: timedOut
          ? `Request timed out after ${timeoutMs}ms`
          : err instanceof Error
            ? err.message
            : "Network request failed",
        retryable: timedOut ? true : !callerSignal?.aborted,
      }),
    };
  }
};
