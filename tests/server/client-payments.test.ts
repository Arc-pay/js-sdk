import { describe, it, expect } from "vitest";
import { ArcPayClient } from "../../src/server";
import {
  IDEMPOTENCY_KEY,
  EXECUTE_IDEMPOTENCY_KEY,
  CHECKOUT_IDEMPOTENCY_KEY,
  ok,
  fetchMock,
  useServerRuntime,
} from "./client-harness";
import { requestBody } from "../fetch-mock";

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("creates an SBP payment with optional bank return URL", async () => {
    fetchMock.mockResolvedValue(
      ok({
        id: "11111111-1111-1111-1111-111111111113",
        amount: 10000,
        currency: "RUB",
        payment_method: "sbp",
        status: "created",
        created_at: "2026-05-12T09:00:00Z",
        updated_at: "2026-05-12T09:00:00Z",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createPayment(
      {
        amount: 10000,
        currency: "RUB",
        payment_method: "sbp",
        external_id: "order-sbp-return",
        capture_mode: "one_stage",
        return_url: "https://merchant.example/return",
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body as string)).toMatchObject({
      payment_method: "sbp",
      return_url: "https://merchant.example/return",
    });
  });

  it("creates an SBP payment without redirect URLs", async () => {
    fetchMock.mockResolvedValue(
      ok({
        id: "11111111-1111-1111-1111-111111111114",
        amount: 10000,
        currency: "RUB",
        payment_method: "sbp",
        status: "created",
        created_at: "2026-05-12T09:00:00Z",
        updated_at: "2026-05-12T09:00:00Z",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createPayment(
      {
        amount: 10000,
        currency: "RUB",
        payment_method: "sbp",
        external_id: "order-sbp-no-urls",
        capture_mode: "one_stage",
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body as string)).not.toHaveProperty("success_url");
    expect(JSON.parse(init.body as string)).not.toHaveProperty("fail_url");
    expect(JSON.parse(init.body as string)).not.toHaveProperty("return_url");
  });
});

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("creates a card setup intent", async () => {
    fetchMock.mockResolvedValue(
      ok({
        id: "11111111-1111-1111-1111-111111111112",
        amount: 0,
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

    await client.createCardSetup(
      {
        currency: "RUB",
        customer_id: "cust-42",
        success_url: "https://merchant.example.com/success",
        fail_url: "https://merchant.example.com/fail",
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/v1/cards/setup");
    expect(init.method).toBe("POST");
    expect(init.headers["Idempotency-Key"]).toBe(IDEMPOTENCY_KEY);
  });

  it("does not expose paid save_card in createPayment request typing", () => {
    const request = {
      amount: 10000,
      currency: "RUB",
      payment_method: "bank_card",
      external_id: "order-card-setup",
      capture_mode: "one_stage",
      success_url: "https://merchant.example/success",
      fail_url: "https://merchant.example/fail",
    } satisfies Parameters<ArcPayClient["createPayment"]>[0];

    // @ts-expect-error Saved-card setup is only POST /cards/setup.
    const unsupportedRequest: Parameters<ArcPayClient["createPayment"]>[0] = {
      ...request,
      save_card: true,
    };
    expect(unsupportedRequest).toBeDefined();
  });

  it("serializes currency and payer_country on payment method discovery", async () => {
    fetchMock.mockImplementation(async () =>
      ok([
        {
          method: "airtel_gh",
          display_name: "Airtel Money",
          is_active: true,
          supported_currencies: ["GHS"],
          supported_countries: ["GH"],
          any_country: false,
          payer_input: {
            customer_action: "direct",
            fields: [{ name: "phone", type: "phone", required: true }],
          },
        },
      ]),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const methods = await client.listAvailablePaymentMethods({
      environment: "sandbox",
      currency: "GHS",
      payer_country: "GH",
    });
    await client.listAvailablePaymentMethods({ environment: "live" });

    const first = new URL(fetchMock.mock.calls[0][0]);
    expect(first.pathname).toMatch(/\/payment-methods\/available$/);
    expect(first.searchParams.get("environment")).toBe("sandbox");
    expect(first.searchParams.get("currency")).toBe("GHS");
    expect(first.searchParams.get("payer_country")).toBe("GH");
    const second = new URL(fetchMock.mock.calls[1][0]);
    expect([...second.searchParams.keys()]).toEqual(["environment"]);
    expect(methods[0]).toMatchObject({ any_country: false, supported_countries: ["GH"] });
    expect(methods[0]?.payer_input?.fields[0]?.name).toBe("phone");
  });

  it("sends no payment_mode on execute, links and checkout sessions", async () => {
    fetchMock.mockImplementation(async () =>
      ok({ payment_id: "pay_1", status: "pending", bank_page_url: "https://bank.example/page" }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const methods = [{ method: "bank_card" }, { method: "sbp" }];

    const executed = await client.executePayment(
      "pay_1",
      { payment_method: "bank_card", card_token_id: "tok_1" },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );
    await client.createCheckoutSession(
      { amount: 100, currency: "RUB", capture_mode: "one_stage", payment_methods: methods },
      { idempotencyKey: CHECKOUT_IDEMPOTENCY_KEY },
    );
    await client.createLink(
      {
        link_type: "one_time",
        amount: 100,
        currency: "RUB",
        capture_mode: "one_stage",
        payment_methods: methods,
      },
      { idempotencyKey: CHECKOUT_IDEMPOTENCY_KEY },
    );

    expect(executed.bank_page_url).toBe("https://bank.example/page");
    const bodies = fetchMock.mock.calls.map(([, init]) => requestBody(init));
    expect(bodies[0]).toEqual({ payment_method: "bank_card", card_token_id: "tok_1" });
    for (const body of bodies.slice(1)) {
      expect(body).toHaveProperty("payment_methods", [{ method: "bank_card" }, { method: "sbp" }]);
    }
    expect(methods[0]).toEqual({ method: "bank_card" });
  });
});

describe("server ArcPayClient", () => {
  useServerRuntime();

  it("completes 3DS Method with a required idempotency key", async () => {
    fetchMock.mockResolvedValue(ok({ payment_id: "pay_1", status: "pending_3ds" }));
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.completeThreeDSMethod(
      "pay_1",
      {
        completion_indicator: "Y",
        three_ds_server_trans_id: "019e6b4e-ae3b-7776-8a56-7c0f8db5e303",
      },
      {
        idempotencyKey: "019e6b4e-ae3b-7776-8a56-7c0f8db5e304",
      },
    );

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBe("019e6b4e-ae3b-7776-8a56-7c0f8db5e304");
  });

  it("parses empty successful responses as undefined", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.cancelLink("link_1", { idempotencyKey: "019e6b4e-ae3b-7776-8a56-7c0f8db5e305" }),
    ).resolves.toBeUndefined();
  });

  it("creates a checkout session with an idempotency key", async () => {
    fetchMock.mockResolvedValue(
      ok({
        id: "11111111-1111-1111-1111-111111111111",
        url: "https://pay.example.test/checkout/11111111-1111-1111-1111-111111111111",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createCheckoutSession(
      {
        amount: 10000,
        currency: "RUB",
        payment_methods: [{ method: "bank_card" }],
        capture_mode: "one_stage",
        success_url: "https://shop.example/success",
        fail_url: "https://shop.example/fail",
      },
      { idempotencyKey: CHECKOUT_IDEMPOTENCY_KEY },
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/v1/checkout/sessions");
    expect(init.method).toBe("POST");
    expect(init.headers["Idempotency-Key"]).toBe(CHECKOUT_IDEMPOTENCY_KEY);
  });
  it("sends payer_country and merchant_inn of a checkout session unchanged", async () => {
    fetchMock.mockResolvedValue(
      ok({
        id: "11111111-1111-1111-1111-111111111111",
        url: "https://pay.example.test/checkout/11111111-1111-1111-1111-111111111111",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createCheckoutSession(
      {
        amount: 1700,
        currency: "GHS",
        payment_methods: [{ method: "mtn_momo_ghana" }],
        capture_mode: "one_stage",
        payer_country: "GH",
        merchant_inn: "7707083893",
      },
      { idempotencyKey: CHECKOUT_IDEMPOTENCY_KEY },
    );

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body as string)).toMatchObject({
      payer_country: "GH",
      merchant_inn: "7707083893",
    });
  });
});
