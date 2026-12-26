import { ArcPayError } from "../core/errors";

export interface ArcPayClientOptions {
  secretKey: string;
  apiBase?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxNetworkRetries?: number;
  retryDelayMs?: number | ((attempt: number, error: ArcPayError) => number);
}

export interface IdempotencyOptions {
  idempotencyKey: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type RequestOptionsInput = RequestOptions | IdempotencyOptions | null | undefined;

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export const isBrowserRuntime = (): boolean =>
  typeof window !== "undefined" && typeof document !== "undefined";

export const throwServerSDKBrowserError = (): never => {
  throw new ArcPayError({
    type: "configuration_error",
    code: "server_sdk_browser_runtime",
    message:
      "@thavguard/arc-pay/server cannot be used in browser bundles. Keep sk_* secret keys on your backend.",
    retryable: false,
  });
};

export function validateSecretKey(key: unknown): asserts key is string {
  if (typeof key !== "string" || key.length === 0) {
    throw new ArcPayError({
      type: "authentication_error",
      code: "invalid_secret_key",
      message: "Secret key must be a non-empty string",
      retryable: false,
    });
  }
  if (!key.startsWith("sk_test_") && !key.startsWith("sk_live_")) {
    throw new ArcPayError({
      type: "authentication_error",
      code: "invalid_secret_key",
      message:
        "Secret key must start with sk_test_ or sk_live_. Publishable keys cannot call server APIs.",
      retryable: false,
    });
  }
}

export const normalizeBase = (base: string): string => {
  let end = base.length;
  while (end > 0 && base.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return base.slice(0, end);
};
