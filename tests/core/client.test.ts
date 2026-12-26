import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createClient } from "../../src/core/client";
import { ArcPayError } from "../../src/core/errors";
import { createFetchMock } from "../fetch-mock";

const IDEMPOTENCY_KEY = "00000000-0000-7000-8000-000000000001";

const ok = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("client", () => {
  let fetchMock: ReturnType<typeof createFetchMock>;
  beforeEach(() => {
    fetchMock = createFetchMock();
    globalThis.fetch = fetchMock;
  });
  afterEach(() => vi.restoreAllMocks());

  it("sends API key, version header, and JSON content-type", async () => {
    fetchMock.mockResolvedValue(ok({ payment_id: "pay_123" }));
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    await c.post("/v1/payments/pay_123/tokenize", { pan: "..." });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.arcpay.space/v1/payments/pay_123/tokenize");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer pk_test_x",
      "X-Arc-Pay-API-Version": "2026-05-06",
      "Content-Type": "application/json",
    });
    expect(init.body).toBe(JSON.stringify({ pan: "..." }));
  });

  it("includes Idempotency-Key header when provided", async () => {
    fetchMock.mockResolvedValue(ok({}));
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    await c.post(
      "/v1/payments/pay_123/execute",
      { card_token_id: "t" },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toHaveProperty("Idempotency-Key", IDEMPOTENCY_KEY);
  });

  it("forwards UUIDv4 idempotency keys unchanged", async () => {
    fetchMock.mockResolvedValue(ok({}));
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    const key = "550e8400-e29b-41d4-a716-446655440000";
    await c.post("/v1/payments/pay_123/execute", {}, { idempotencyKey: key });
    expect(fetchMock.mock.calls[0][1].headers).toHaveProperty("Idempotency-Key", key);
  });

  it("rejects invalid UUID idempotency keys before sending", async () => {
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });

    await expect(
      c.post("/v1/payments/pay_123/execute", {}, { idempotencyKey: "exec-1" }),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_idempotency_key",
    });
    await expect(
      c.post(
        "/v1/payments/pay_123/execute",
        {},
        {
          idempotencyKey: "00000000-0000-9000-8000-000000000001",
        },
      ),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_idempotency_key",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("parses RFC 7807-shaped error into ArcPayError", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            type: "validation_error",
            code: "invalid_card_number",
            message: "Card number failed Luhn check",
            param: "pan",
            request_id: "req_abc",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    );
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    await expect(c.post("/v1/payments/pay_123/tokenize", {})).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_card_number",
      param: "pan",
      requestId: "req_abc",
      retryable: false,
    });
  });

  it("wraps network failure into ArcPayError(network_error)", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    await expect(c.post("/v1/p/x/tokenize", {})).rejects.toBeInstanceOf(ArcPayError);
    await expect(c.post("/v1/p/x/tokenize", {})).rejects.toMatchObject({
      type: "network_error",
      retryable: true,
    });
  });

  it("flags 5xx as retryable api_error", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { type: "internal_error", message: "boom" } }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
    );
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    await expect(c.post("/x", {})).rejects.toMatchObject({
      type: "api_error",
      retryable: true,
    });
  });

  it("marks rate limit errors retryable and preserves Retry-After", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            type: "rate_limit_error",
            code: "rate_limited",
            message: "Too many requests",
          },
        }),
        { status: 429, headers: { "content-type": "application/json", "retry-after": "60" } },
      ),
    );
    const c = createClient({ apiBase: "https://api.arcpay.space", publishableKey: "pk_test_x" });
    await expect(c.post("/x", {})).rejects.toMatchObject({
      type: "rate_limit_error",
      retryable: true,
      retryAfterSeconds: 60,
    });
  });
});
