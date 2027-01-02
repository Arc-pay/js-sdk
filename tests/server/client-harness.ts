import { afterEach, beforeEach, vi } from "vitest";

/** Shared setup of the server client tests. */
export const IDEMPOTENCY_KEY = "00000000-0000-7000-8000-000000000001";
export const CAPTURE_IDEMPOTENCY_KEY = "00000000-0000-7000-8000-000000000002";
export const EXECUTE_IDEMPOTENCY_KEY = "00000000-0000-7000-8000-000000000003";
export const CHECKOUT_IDEMPOTENCY_KEY = "00000000-0000-7000-8000-000000000004";
export const CUSTOMER_TRANSFER_IDEMPOTENCY_KEY = "00000000-0000-7000-8000-000000000005";

export const ok = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

// Typed as fetch, so that async implementations are not reported as void callbacks.
export const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

/** The server client refuses to run beside `window`, so every test hides the jsdom globals. */
export const useServerRuntime = (): void => {
  let windowDescriptor: PropertyDescriptor | undefined;
  let documentDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
    documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: undefined,
    });
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (windowDescriptor) {
      Object.defineProperty(globalThis, "window", windowDescriptor);
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
    if (documentDescriptor) {
      Object.defineProperty(globalThis, "document", documentDescriptor);
    } else {
      delete (globalThis as { document?: unknown }).document;
    }
  });
};
