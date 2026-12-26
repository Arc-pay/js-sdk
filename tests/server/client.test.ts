import { describe, it, expect, vi } from "vitest";
import { SDK_VERSION } from "../../src";
import { ArcPayClient, createArcPayClient } from "../../src/server";
import { ArcPayError } from "../../src/core/errors";
import {
  IDEMPOTENCY_KEY,
  CAPTURE_IDEMPOTENCY_KEY,
  ok,
  fetchMock,
  useServerRuntime,
} from "./client-harness";

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("cancels a payment and waits long enough for the bank", async () => {
    vi.useFakeTimers();
    let aborted = false;
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((resolve) => {
          init.signal?.addEventListener("abort", () => (aborted = true));
          setTimeout(
            () =>
              resolve(
                ok({
                  id: "pay_1",
                  status: "pending_3ds",
                  cancellation: {
                    state: "pending",
                    requested_at: "2026-11-27T00:00:00Z",
                    resolved_at: null,
                  },
                  new_attempt_allowed: false,
                }),
              ),
            45_000,
          );
        }),
    );
    const client = new ArcPayClient({ secretKey: "sk_test_x", fetch: fetchMock });
    const idempotencyKey = "018fe7e2-90c8-789c-9b17-4c861d4b5366";

    const pending = client.cancelPayment(
      "pay 1",
      { reason: "switch_payment_method" },
      { idempotencyKey },
    );
    await vi.advanceTimersByTimeAsync(45_000);
    const payment = await pending;

    expect(aborted).toBe(false);
    expect(payment.cancellation?.state).toBe("pending");
    expect(payment.new_attempt_allowed).toBe(false);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.arcpay.space/v1/payments/pay%201/cancel");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ reason: "switch_payment_method" }));
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(idempotencyKey);
  });

  it("forwards stored-credential recurring fields on saved-card charges", async () => {
    fetchMock.mockResolvedValue(ok({ payment_id: "pay_1", status: "pending" }));
    const client = new ArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space",
      fetch: fetchMock,
    });
    await client.chargeSavedCard(
      {
        amount: 10000,
        currency: "RUB",
        card_token_id: "card_tok_1",
        customer_id: "cust_1",
        stored_credential_reason: "recurring",
        recurring_frequency_days: 30,
        recurring_expiry: "20271231",
      },
      { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY },
    );
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body)).toMatchObject({
      stored_credential_reason: "recurring",
      recurring_frequency_days: 30,
      recurring_expiry: "20271231",
    });
  });

  it("sends capture_mode two_stage on a saved-card hold", async () => {
    fetchMock.mockResolvedValue(ok({ payment_id: "pay_1", status: "authorized" }));
    const client = new ArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space",
      fetch: fetchMock,
    });
    await client.chargeSavedCard(
      {
        amount: 10000,
        currency: "RUB",
        card_token_id: "card_tok_1",
        customer_id: "cust_1",
        capture_mode: "two_stage",
      },
      { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY },
    );
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body)).toMatchObject({ capture_mode: "two_stage" });
  });

  it("rejects publishable keys on server APIs", () => {
    expect(() =>
      createArcPayClient({ secretKey: "pk_test_x", fetch: fetchMock as unknown as typeof fetch }),
    ).toThrowError(ArcPayError);
  });

  it("fails closed when the server SDK is constructed in a browser runtime", () => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {},
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {},
    });

    expect(() =>
      createArcPayClient({ secretKey: "sk_test_x", fetch: fetchMock as unknown as typeof fetch }),
    ).toThrowError(ArcPayError);
    expect(() =>
      createArcPayClient({ secretKey: "sk_test_x", fetch: fetchMock as unknown as typeof fetch }),
    ).toThrow(/server cannot be used in browser bundles/i);
  });

  it("browser server export rejects secret-key usage", async () => {
    const browserServer = await import("../../src/server/browser");
    expect(() =>
      browserServer.createArcPayClient({
        secretKey: "sk_test_x",
        fetch: fetchMock as unknown as typeof fetch,
      }),
    ).toThrowError(ArcPayError);
  });

  it.each([IDEMPOTENCY_KEY, "550e8400-e29b-41d4-a716-446655440000"])(
    "creates a payment forwarding idempotency key %s",
    async (idempotencyKey) => {
      fetchMock.mockResolvedValue(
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
        apiBase: "https://api.example.test/v1/",
        fetch: fetchMock as unknown as typeof fetch,
      });

      await client.createPayment(
        {
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          external_id: "order-1",
          capture_mode: "one_stage",
        },
        { idempotencyKey },
      );

      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe("https://api.example.test/v1/payments");
      expect(init.method).toBe("POST");
      expect(init.headers.Authorization).toBe("Bearer sk_test_x");
      expect(init.headers["X-Arc-Pay-API-Version"]).toBe("2026-05-06");
      expect(init.headers["Idempotency-Key"]).toBe(idempotencyKey);
      expect(init.headers["User-Agent"]).toBe(`ArcPay-JS/${SDK_VERSION}`);
    },
  );
});
