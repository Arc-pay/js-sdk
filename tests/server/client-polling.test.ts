import { describe, it, expect } from "vitest";
import { ArcPayClient } from "../../src/server";
import {
  CAPTURE_IDEMPOTENCY_KEY,
  EXECUTE_IDEMPOTENCY_KEY,
  ok,
  fetchMock,
  useServerRuntime,
} from "./client-harness";

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("serializes list payments query parameters", async () => {
    fetchMock.mockResolvedValue(ok({ payments: [], total: 0, page: 1, page_size: 20 }));
    const client = new ArcPayClient({
      secretKey: "sk_live_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.listPayments({
      cursor: "11111111-1111-4111-8111-111111111111",
      page_size: 50,
      status: "captured",
      payment_method: "bank_card",
      bank_code: "sber",
      decline_code: "do_not_honor",
      payment_flow_id: "flow-1",
      organization_id: "org-1",
      currency: "RUB",
      amount_min: 0,
      amount_max: 10000,
      search: "order-1",
      date_from: "2026-05-01T00:00:00Z",
      date_to: "2026-06-01T00:00:00Z",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://api.example.test/v1/payments?cursor=11111111-1111-4111-8111-111111111111" +
        "&page_size=50&status=captured&payment_method=bank_card&bank_code=sber" +
        "&decline_code=do_not_honor&payment_flow_id=flow-1&organization_id=org-1&currency=RUB" +
        "&amount_min=0&amount_max=10000&search=order-1" +
        "&date_from=2026-05-01T00%3A00%3A00Z&date_to=2026-06-01T00%3A00%3A00Z",
    );
    expect(init.method).toBe("GET");
  });

  it("polls payment status until a terminal state", async () => {
    fetchMock
      .mockResolvedValueOnce(
        ok({
          id: "pay_1",
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          status: "pending_3ds",
          created_at: "2026-05-12T09:00:00Z",
          updated_at: "2026-05-12T09:00:00Z",
        }),
      )
      .mockResolvedValueOnce(
        ok({
          id: "pay_1",
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          status: "captured",
          created_at: "2026-05-12T09:00:00Z",
          updated_at: "2026-05-12T09:00:02Z",
        }),
      );
    const client = new ArcPayClient({
      secretKey: "sk_live_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const payment = await client.waitForPaymentTerminal("pay_1", {
      intervalMs: 1,
      timeoutMs: 100,
    });

    expect(payment.status).toBe("captured");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.example.test/v1/payments/pay_1");
  });

  it("returns a non-terminal polling result with diagnostics", async () => {
    fetchMock.mockImplementation(() =>
      ok({
        id: "pay_1",
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        status: "pending_3ds",
        created_at: "2026-05-12T09:00:00Z",
        updated_at: "2026-05-12T09:00:00Z",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_live_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await client.waitForPaymentTerminalResult("pay_1", {
      intervalMs: 1,
      timeoutMs: 1,
    });

    expect(result).toMatchObject({
      status: "non_terminal",
      payment_status: "pending_3ds",
      reason: "timeout",
    });
    expect(result.attempts).toBeGreaterThanOrEqual(1);
  });

  it("includes the last non-terminal status when waitForPaymentTerminal times out", async () => {
    fetchMock.mockImplementation(() =>
      ok({
        id: "pay_1",
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        status: "pending",
        created_at: "2026-05-12T09:00:00Z",
        updated_at: "2026-05-12T09:00:00Z",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_live_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const message: unknown = expect.stringContaining("stayed pending");
    await expect(
      client.waitForPaymentTerminal("pay_1", {
        intervalMs: 1,
        timeoutMs: 1,
      }),
    ).rejects.toMatchObject({
      code: "payment_poll_timeout",
      message,
    });
  });

  it("reads a checkout session with GET and surfaces 404 for foreign or expired ids", async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        id: "11111111-1111-4111-8111-111111111111",
        status: "pending",
        amount: 150000,
        currency: "RUB",
        created_at: "2026-12-02T10:00:00Z",
        expires_at: "2026-12-02T16:00:00Z",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const session = await client.getCheckoutSession("11111111-1111-4111-8111-111111111111");

    expect(session.status).toBe("pending");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/checkout\/sessions\/11111111-1111-4111-8111-111111111111$/);
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Idempotency-Key")).toBeNull();

    fetchMock.mockResolvedValueOnce(
      ok(
        {
          error: { type: "state_error", code: "not_found", message: "checkout session not found" },
        },
        404,
      ),
    );
    await expect(client.getCheckoutSession("a/b")).rejects.toMatchObject({ code: "not_found" });
    expect((fetchMock.mock.calls[1] as [string])[0]).toMatch(/\/checkout\/sessions\/a%2Fb$/);
  });
});

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("maps public API error envelopes into ArcPayError", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            type: "state_error",
            code: "invalid_state",
            message: "payment is not authorized",
            request_id: "req_1",
          },
        }),
        { status: 409, headers: { "content-type": "application/json" } },
      ),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.capturePayment("pay_1", {}, { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY }),
    ).rejects.toMatchObject({
      type: "state_error",
      code: "invalid_state",
      requestId: "req_1",
    });
  });

  it("marks payment timeout responses as non-retryable", async () => {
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
    });

    await expect(
      client.executePayment(
        "pay_1",
        {
          payment_method: "bank_card",
          card_token_id: "tok_1",
          browser_info: {},
        } as never,
        { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      type: "api_error",
      code: "timeout",
      retryable: false,
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body as string)).toMatchObject({
      payment_method: "bank_card",
      card_token_id: "tok_1",
    });
  });
});
