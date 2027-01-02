import { describe, it, expect, vi } from "vitest";
import { ArcPayClient } from "../../src/server";
import { IDEMPOTENCY_KEY, ok, fetchMock, useServerRuntime } from "./client-harness";

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("retries transient API errors with the same idempotency key", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              type: "api_error",
              code: "service_unavailable",
              message: "dependency unavailable",
              request_id: "req_retry_1",
            },
          }),
          { status: 503, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        ok({
          id: "11111111-1111-1111-1111-111111111111",
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          status: "created",
          created_at: "2026-05-12T09:00:00Z",
          updated_at: "2026-05-12T09:00:00Z",
        }),
      );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
      maxNetworkRetries: 1,
      retryDelayMs: () => 0,
    });

    await client.createPayment(
      {
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        external_id: "order-retry",
        capture_mode: "one_stage",
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1].headers["Idempotency-Key"]).toBe(IDEMPOTENCY_KEY);
    expect(fetchMock.mock.calls[1]?.[1].headers["Idempotency-Key"]).toBe(IDEMPOTENCY_KEY);
  });

  it("honors Retry-After before retrying rate limits", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              type: "rate_limit_error",
              code: "rate_limited",
              message: "rate limit exceeded",
            },
          }),
          { status: 429, headers: { "content-type": "application/json", "retry-after": "2" } },
        ),
      )
      .mockResolvedValueOnce(
        ok({
          id: "11111111-1111-1111-1111-111111111111",
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          status: "created",
          created_at: "2026-05-12T09:00:00Z",
          updated_at: "2026-05-12T09:00:00Z",
        }),
      );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
      maxNetworkRetries: 1,
    });

    const pending = client.createPayment(
      {
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        external_id: "order-rate-limit",
        capture_mode: "one_stage",
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );
    await vi.runOnlyPendingTimersAsync();

    await expect(pending).resolves.toMatchObject({
      id: "11111111-1111-1111-1111-111111111111",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry Arc Pay timeout responses", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            type: "api_error",
            code: "timeout",
            message: "processing timeout; poll payment status",
            request_id: "req_timeout",
          },
        }),
        { status: 504, headers: { "content-type": "application/json" } },
      ),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
      maxNetworkRetries: 2,
      retryDelayMs: () => 0,
    });

    await expect(
      client.createPayment(
        {
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          external_id: "order-timeout",
          capture_mode: "one_stage",
        },
        { idempotencyKey: IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      code: "timeout",
      retryable: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts requests after the configured timeout", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted", "AbortError"));
          });
        }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
      timeoutMs: 10,
      maxNetworkRetries: 0,
    });

    const paymentPromise = client.createPayment(
      {
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        external_id: "order-timeout-ms",
        capture_mode: "one_stage",
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );
    const assertion = expect(paymentPromise).rejects.toMatchObject({
      type: "api_error",
      code: "request_timeout",
      retryable: true,
    });
    await vi.advanceTimersByTimeAsync(10);

    await assertion;
    vi.useRealTimers();
  });
});
