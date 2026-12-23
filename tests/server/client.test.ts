import { describe, it, expect, vi, beforeEach, afterEach , type Mock } from "vitest";
import { SDK_VERSION } from "../../src";
import { ArcPayClient, createArcPayClient } from "../../src/server";
import { ArcPayError } from "../../src/core/errors";

const IDEMPOTENCY_KEY = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a31";
const CAPTURE_IDEMPOTENCY_KEY = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a32";
const EXECUTE_IDEMPOTENCY_KEY = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a33";
const CHECKOUT_IDEMPOTENCY_KEY = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a34";
const CUSTOMER_TRANSFER_IDEMPOTENCY_KEY = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a35";

const ok = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("server ArcPayClient", () => {
  // Typed as fetch, so that async implementations are not reported as void callbacks.
  let fetchMock: Mock<(url: string, init: RequestInit) => Promise<Response>>;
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
    fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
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

  it("sends the documented customer transfer limit and cursor", async () => {
    fetchMock.mockResolvedValue(ok({ disbursements: [], next_cursor: "next" }));
    const client = new ArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space",
      fetch: fetchMock,
    });
    await client.listCustomerDisbursements({
      limit: 37,
      cursor: "opaque+cursor",
      status: "completed",
    });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get("limit")).toBe("37");
    expect(url.searchParams.get("cursor")).toBe("opaque+cursor");
    expect(url.searchParams.get("status")).toBe("completed");
    expect(url.searchParams.has("page_size")).toBe(false);
  });

  it("creates customer transfer sessions with merchant payer metadata and idempotency", async () => {
    fetchMock.mockResolvedValue(ok({ session_id: "session", status: "active" }));
    const client = createArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await client.createCustomerTransferSession(
      {
        amount: 100,
        currency: "RUB",
        external_reference: "order",
        allowed_rails: ["card_oct"],
        payer: { payer_account: "bank-issued-account" },
        recipient_email: "recipient@example.test",
        recipient_profile: { first_name: "Ada" },
        sender_profile: { first_name: "Merchant" },
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );
    const [url, request] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-transfer-sessions");
    expect(request.headers["Idempotency-Key"]).toBe(IDEMPOTENCY_KEY);
    const body = JSON.parse(request.body);
    expect(body).not.toHaveProperty("purpose_code");
    expect(body.payer).toEqual({ payer_account: "bank-issued-account" });
    expect(body.recipient_email).toBe("recipient@example.test");
    expect(body.recipient_profile).toEqual({ first_name: "Ada" });
    expect(body.sender_profile).toEqual({ first_name: "Merchant" });
    expect(body).not.toHaveProperty("cvv");
  });

  it("submits a direct B2C customer transfer with idempotency and no payer override", async () => {
    fetchMock.mockResolvedValue(ok({ disbursement_id: "disb-1", amount: 100, status: "reserved" }));
    const client = createArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createCustomerDisbursement(
      {
        amount: 100,
        currency: "RUB",
        card_token_id: "11111111-1111-7111-8111-111111111111",
        customer_reference: "customer-1",
      },
      { idempotencyKey: CUSTOMER_TRANSFER_IDEMPOTENCY_KEY },
    );

    const [url, request] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-disbursements");
    expect(request.headers["Idempotency-Key"]).toBe(CUSTOMER_TRANSFER_IDEMPOTENCY_KEY);
    expect(JSON.parse(request.body)).not.toHaveProperty("purpose_code");
    expect(JSON.parse(request.body)).not.toHaveProperty("payer");
    expect(JSON.parse(request.body)).not.toHaveProperty("bank_terminal_id");
  });

  it("submits a direct SBP transfer with idempotency and reads the bank list", async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ banks: [{ member_id: "100000000111", member_name: "Sberbank" }] }))
      .mockResolvedValueOnce(ok({ disbursement_id: "disb-2", amount: 100, status: "failed", recipient_pam: "И Иванов" }));
    const client = createArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const banks = await client.listCustomerSbpBanks();
    expect(banks.banks[0]!.member_id).toBe("100000000111");
    const [bankUrl, bankRequest] = fetchMock.mock.calls[0]!;
    expect(bankUrl).toBe("https://dev-api.arcpay.space/v1/customer-disbursements/sbp/banks");
    expect(bankRequest.method).toBe("GET");

    const transfer = await client.createCustomerSbpDisbursement(
      {
        amount: 100,
        currency: "RUB",
        recipient_bank_member_id: "100000000111",
        recipient_phone: "+79011234567",
        recipient_pam: "И Иванов",
      },
      { idempotencyKey: CUSTOMER_TRANSFER_IDEMPOTENCY_KEY },
    );
    expect(transfer.recipient_pam).toBe("И Иванов");
    const [url, request] = fetchMock.mock.calls[1]!;
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-disbursements/sbp");
    expect(request.headers["Idempotency-Key"]).toBe(CUSTOMER_TRANSFER_IDEMPOTENCY_KEY);
    expect(JSON.parse(request.body)).toEqual({
      amount: 100,
      currency: "RUB",
      recipient_bank_member_id: "100000000111",
      recipient_phone: "+79011234567",
      recipient_pam: "И Иванов",
    });
  });

  it("cancels a direct customer transfer using the current API version", async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ disbursement_id: "disb-1", status: "reserved", version: 2 }))
      .mockResolvedValueOnce(ok({ disbursement_id: "disb-1", status: "canceled", version: 3 }));
    const client = createArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const current = await client.getCustomerDisbursement("disb-1");
    expect(current.version).toBe(2);
    const canceled = await client.cancelCustomerDisbursement(
      "disb-1",
      { expected_version: current.version!, reason: "operator_requested" },
      { idempotencyKey: CUSTOMER_TRANSFER_IDEMPOTENCY_KEY },
    );

    expect(canceled.version).toBe(3);
    const [url, request] = fetchMock.mock.calls[1]!;
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-disbursements/disb-1/cancel");
    expect(request.headers["Idempotency-Key"]).toBe(CUSTOMER_TRANSFER_IDEMPOTENCY_KEY);
    expect(JSON.parse(request.body)).toEqual({ expected_version: 2, reason: "operator_requested" });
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

    const [, init] = fetchMock.mock.calls[0]!;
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

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).not.toHaveProperty("success_url");
    expect(JSON.parse(init.body as string)).not.toHaveProperty("fail_url");
    expect(JSON.parse(init.body as string)).not.toHaveProperty("return_url");
  });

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

    const [url, init] = fetchMock.mock.calls[0]!;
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

  it("validates required idempotency keys for mandatory operations", async () => {
    const idempotentClient = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const createPaymentWithoutIdempotencyOptions = () =>
      // @ts-expect-error idempotency options are required at compile time.
      idempotentClient.createPayment({
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        external_id: "order-typecheck",
        capture_mode: "one_stage",
      });
    void createPaymentWithoutIdempotencyOptions;
    const completeThreeDSMethodWithoutIdempotencyOptions = () =>
      // @ts-expect-error idempotency options are required at compile time.
      idempotentClient.completeThreeDSMethod("pay_1", {
        completion_indicator: "Y",
        three_ds_server_trans_id: "019e6b4e-ae3b-7776-8a56-7c0f8db5e303",
      });
    void completeThreeDSMethodWithoutIdempotencyOptions;
    const cancelLinkWithoutIdempotencyOptions = () =>
      // @ts-expect-error idempotency options are required at compile time.
      idempotentClient.cancelLink("link_1");
    void cancelLinkWithoutIdempotencyOptions;

    const requiredMethods = [
      {
        name: "createPayment",
        invoke: (opts: unknown) =>
          idempotentClient.createPayment(
            {
              amount: 10000,
              currency: "RUB",
              payment_method: "bank_card",
              external_id: "order-1",
              capture_mode: "one_stage",
            },
            opts as never,
          ),
      },
      {
        name: "createCardSetup",
        invoke: (opts: unknown) =>
          idempotentClient.createCardSetup(
            {
              currency: "RUB",
              customer_id: "cust-42",
              success_url: "https://merchant.example.com/success",
              fail_url: "https://merchant.example.com/fail",
            },
            opts as never,
          ),
      },
      {
        name: "createLink",
        invoke: (opts: unknown) =>
          idempotentClient.createLink(
            {
              link_type: "one_time",
              amount: 10000,
              currency: "RUB",
              capture_mode: "one_stage",
              payment_methods: [{ method: "bank_card" }],
            },
            opts as never,
          ),
      },
      {
        name: "createCheckoutSession",
        invoke: (opts: unknown) =>
          idempotentClient.createCheckoutSession(
            {
              amount: 10000,
              currency: "RUB",
              payment_methods: [{ method: "bank_card" }],
              capture_mode: "one_stage",
            },
            opts as never,
          ),
      },
      {
        name: "capturePayment",
        invoke: (opts: unknown) =>
          idempotentClient.capturePayment("pay_1", { amount: 5000 }, opts as never),
      },
      {
        name: "cancelPayment",
        invoke: (opts: unknown) => idempotentClient.cancelPayment("pay_1", {}, opts as never),
      },
      {
        name: "voidPayment",
        invoke: (opts: unknown) => idempotentClient.voidPayment("pay_1", {}, opts as never),
      },
      {
        name: "createRefund",
        invoke: (opts: unknown) =>
          idempotentClient.createRefund("pay_1", { amount: 5000 }, opts as never),
      },
      {
        name: "executePayment",
        invoke: (opts: unknown) =>
          idempotentClient.executePayment(
            "pay_1",
            {
              payment_method: "bank_card",
              card_token_id: "tok_1",
              browser_info: {
                accept_header: "",
                language: "en",
                screen_width: 390,
                screen_height: 844,
                color_depth: 24,
                timezone_offset_minutes: 0,
                java_enabled: true,
                user_agent: "Mozilla/5.0",
                window_size: "01",
              },
            },
            opts as never,
          ),
      },
      {
        name: "completeThreeDSMethod",
        invoke: (opts: unknown) =>
          idempotentClient.completeThreeDSMethod(
            "pay_1",
            {
              completion_indicator: "Y",
              three_ds_server_trans_id: "019e6b4e-ae3b-7776-8a56-7c0f8db5e303",
            },
            opts as never,
          ),
      },
      {
        name: "cancelLink",
        invoke: (opts: unknown) => idempotentClient.cancelLink("link_1", opts as never),
      },
    ];

    for (const method of requiredMethods) {
      await expect(method.invoke(undefined)).rejects.toMatchObject({
        type: "validation_error",
        code: "missing_idempotency_key",
      });
      await expect(method.invoke(null)).rejects.toMatchObject({
        type: "validation_error",
        code: "missing_idempotency_key",
      });
      await expect(method.invoke({ idempotencyKey: "not-a-uuid" })).rejects.toMatchObject({
        type: "validation_error",
        code: "invalid_idempotency_key",
      });
      await expect(
        method.invoke({ idempotencyKey: "00000000-0000-9000-8000-000000000001" }),
      ).rejects.toMatchObject({
        type: "validation_error",
        code: "invalid_idempotency_key",
      });
    }
  });

  it("rejects unsafe or non-positive money amounts before sending requests", async () => {
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.createPayment(
        {
          amount: Number.MAX_SAFE_INTEGER + 1,
          currency: "RUB",
          payment_method: "bank_card",
          external_id: "order-unsafe",
          capture_mode: "one_stage",
        },
        { idempotencyKey: IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "amount",
    });

    await expect(
      client.createPayment(
        {
          amount: 10000,
          currency: "RUB",
          payment_method: "bank_card",
          external_id: "order-fiscal-unsafe",
          capture_mode: "one_stage",
          fiscal_items: [
            {
              name: "Item",
              quantity: "1",
              unit_price: 12.5,
              vat_rate: "no_vat",
              payment_object: "commodity",
              payment_method: "full_payment",
              measure: "piece",
              item_code: "sku-1",
            },
          ],
        },
        { idempotencyKey: IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "fiscal_items.0.unit_price",
    });

    await expect(
      client.capturePayment("pay_1", { amount: 0 }, { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY }),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "amount",
    });

    await expect(
      client.createRefund("pay_1", { amount: -1 }, { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY }),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "amount",
    });

    await expect(
      client.chargeSavedCard(
        {
          amount: Number.NaN,
          currency: "RUB",
          card_token_id: "card_tok_1",
          customer_id: "cust_1",
        },
        { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "amount",
    });

    await expect(
      client.createLink(
        {
          link_type: "recurring",
          amount: 10000,
          currency: "RUB",
          capture_mode: "one_stage",
          payment_methods: [{ method: "bank_card" }],
          billing_config: { trial_price: 1.5 },
        },
        { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "billing_config.trial_price",
    });

    await expect(
      client.createCheckoutSession(
        {
          amount: 10.5,
          currency: "RUB",
          payment_methods: [{ method: "bank_card" }],
          capture_mode: "one_stage",
        },
        { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({
      type: "validation_error",
      code: "invalid_amount",
      param: "amount",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows zero recurring trial price while preserving safe minor-unit validation", async () => {
    fetchMock.mockResolvedValue(
      ok({
        id: "link_recurring_1",
        short_code: "rcur1",
        link_type: "recurring",
        status: "active",
        environment: "sandbox",
        amount: 10000,
        currency: "RUB",
        url: "https://pay.example.test/l/rcur1",
        payment_methods: [{ method: "bank_card" }],
        capture_mode: "one_stage",
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createLink(
      {
        link_type: "recurring",
        amount: 10000,
        currency: "RUB",
        capture_mode: "one_stage",
        customer_id: "cust_1",
        payment_methods: [{ method: "bank_card" }],
        billing_config: {
          interval_type: "month",
          interval_count: 1,
          trial_days: 7,
          trial_price: 0,
        },
      },
      { idempotencyKey: CAPTURE_IDEMPOTENCY_KEY },
    );

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({
      billing_config: {
        trial_price: 0,
      },
    });
  });

  it.each([
    ["one_time", undefined],
    ["reusable", undefined],
    ["invoice", [{ name: "Item", quantity: "1", unit_price: 100 }]],
  ] as const)("sends amount 0 of a %s link", async (linkType, items) => {
    fetchMock.mockResolvedValue(ok({ id: "link_1" }));
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.createLink(
      {
        link_type: linkType,
        amount: 0,
        currency: "RUB",
        capture_mode: "one_stage",
        payment_methods: [{ method: "bank_card" }],
        ...(items ? { items: [...items] } : {}),
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({ amount: 0 });
  });

  it.each([
    ["recurring", 0],
    ["invoice", 0],
    ["one_time", -1],
    ["reusable", 1.5],
  ] as const)("rejects a %s link with amount %s and no items", async (linkType, amount) => {
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.createLink(
        {
          link_type: linkType,
          amount,
          currency: "RUB",
          capture_mode: "one_stage",
          payment_methods: [{ method: "bank_card" }],
          items: [],
        },
        { idempotencyKey: IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({ code: "invalid_amount", param: "amount" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends partial fiscal items with an open VAT rate and a zero price", async () => {
    fetchMock.mockResolvedValue(ok({ id: "pay_1" }));
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      apiBase: "https://api.example.test/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const fiscalItems = [{ name: "Gift", unit_price: 0, vat_rate: "vat105" }, { name: "Item" }];

    await client.createPayment(
      {
        amount: 100,
        currency: "RUB",
        payment_method: "bank_card",
        external_id: "order-fiscal-partial",
        capture_mode: "one_stage",
        fiscal_items: fiscalItems,
      },
      { idempotencyKey: IDEMPOTENCY_KEY },
    );

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string).fiscal_items).toEqual(fiscalItems);
  });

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

    const [url, init] = fetchMock.mock.calls[0]!;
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

    await expect(
      client.waitForPaymentTerminal("pay_1", {
        intervalMs: 1,
        timeoutMs: 1,
      }),
    ).rejects.toMatchObject({
      code: "payment_poll_timeout",
      message: expect.stringContaining("stayed pending"),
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
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/checkout\/sessions\/11111111-1111-4111-8111-111111111111$/);
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Idempotency-Key")).toBeNull();

    fetchMock.mockResolvedValueOnce(
      ok({ error: { type: "state_error", code: "not_found", message: "checkout session not found" } }, 404),
    );
    await expect(client.getCheckoutSession("a/b")).rejects.toMatchObject({ code: "not_found" });
    expect((fetchMock.mock.calls[1] as [string])[0]).toMatch(/\/checkout\/sessions\/a%2Fb$/);
  });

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
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({
      payment_method: "bank_card",
      card_token_id: "tok_1",
    });
  });

  it("executes a wallet payment request", async () => {
    fetchMock.mockResolvedValue(
      ok({
        payment_id: "pay_1",
        status: "pending",
        wallet_action: {
          provider: "sberpay",
          action: "qr",
          qr_url: "https://bank.example/sberpay/qr/123",
        },
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await client.executePayment(
      "pay_1",
      {
        payment_method: "sberpay",
        wallet_interaction: {
          provider: "sberpay",
          surface: "merchant_web",
          action: "qr",
        },
      },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );

    expect(result.wallet_action?.provider).toBe("sberpay");
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({
      payment_method: "sberpay",
      wallet_interaction: {
        provider: "sberpay",
        surface: "merchant_web",
        action: "qr",
      },
    });
  });

  it("executes an SBP QR payment request and preserves wallet_action fields", async () => {
    fetchMock.mockResolvedValue(
      ok({
        payment_id: "pay_sbp_1",
        status: "pending",
        wallet_action: {
          provider: "sbp",
          action: "qr",
          qr_url: "https://qr.nspk.ru/BD10006GQ7T2N9M9876543210",
          qr_image_base64: "iVBORw0KGgo=",
          qr_content_type: "image/png",
          bank_invoice_id: "qrc-123",
          back_url: "https://merchant.example/return",
          params: { expires_in: "900" },
        },
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await client.executePayment(
      "pay_sbp_1",
      {
        payment_method: "sbp",
        wallet_interaction: {
          provider: "sbp",
          surface: "merchant_web",
          action: "qr",
          back_url: "https://merchant.example/return",
        },
      },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );

    expect(result.wallet_action).toMatchObject({
      provider: "sbp",
      action: "qr",
      qr_url: "https://qr.nspk.ru/BD10006GQ7T2N9M9876543210",
      qr_image_base64: "iVBORw0KGgo=",
      qr_content_type: "image/png",
      bank_invoice_id: "qrc-123",
      back_url: "https://merchant.example/return",
      params: { expires_in: "900" },
    });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({
      payment_method: "sbp",
      wallet_interaction: {
        provider: "sbp",
        surface: "merchant_web",
        action: "qr",
        back_url: "https://merchant.example/return",
      },
    });
  });

  it("executes a provider-catalog method such as airtel_gh like any wallet method", async () => {
    fetchMock.mockResolvedValue(
      ok({
        payment_id: "pay_gh_1",
        status: "pending",
        wallet_action: { provider: "airtel_gh", action: "phone_push" },
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await client.executePayment(
      "pay_gh_1",
      {
        payment_method: "airtel_gh",
        wallet_interaction: {
          provider: "airtel_gh",
          surface: "merchant_web",
          action: "phone_push",
          phone: "+233200000000",
          payment_method_data: { phone_number: "+233200000000" },
        },
      },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );

    expect(result.wallet_action?.provider).toBe("airtel_gh");
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({
      payment_method: "airtel_gh",
      wallet_interaction: { payment_method_data: { phone_number: "+233200000000" } },
    });
  });

  it("still requires wallet_interaction.provider to match an unknown payment_method", async () => {
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.executePayment(
        "pay_gh_1",
        {
          payment_method: "airtel_gh",
          wallet_interaction: { provider: "pix", surface: "merchant_web", action: "redirect" },
        },
        { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({ code: "invalid_request" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("executes a provider card route of bank_card with card data, not wallet_interaction", async () => {
    fetchMock.mockResolvedValue(
      ok({
        payment_id: "pay_az_1",
        status: "pending",
        redirect_url: "https://provider.example/3ds/abc",
        wallet_action: {
          provider: "bank_card",
          action: "redirect",
          url: "https://provider.example/3ds/abc",
        },
      }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await client.executePayment(
      "pay_az_1",
      {
        payment_method: "bank_card",
        card_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a40",
        payer_country: "AZ",
        customer_name: "Aysel Mammadova",
        customer_phone: "+994501234567",
        billing: { line1: "Nizami 10", city: "Baku", post_code: "AZ1000", country: "AZ" },
      },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );

    expect(result.redirect_url).toBe("https://provider.example/3ds/abc");
    const [, init] = fetchMock.mock.calls[0]!;
    const sent = JSON.parse(init.body as string);
    expect(sent).toMatchObject({
      payment_method: "bank_card",
      card_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a40",
      payer_country: "AZ",
      billing: { country: "AZ" },
    });
    expect(sent).not.toHaveProperty("wallet_interaction");
  });

  it("leaves wallet_interaction to the server: sends a wallet execute without it or with a partial one", async () => {
    fetchMock.mockImplementation(async () =>
      ok({ payment_id: "pay_gh_1", status: "pending", wallet_action: { provider: "airtel_gh", action: "redirect" } }),
    );
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.executePayment(
      "pay_gh_1",
      { payment_method: "airtel_gh" },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );
    await client.executePayment(
      "pay_sbp_1",
      { payment_method: "sbp", wallet_interaction: { action: "qr" } },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body));
    expect(bodies[0]).toEqual({ payment_method: "airtel_gh" });
    expect(bodies[1]).toEqual({ payment_method: "sbp", wallet_interaction: { action: "qr" } });
  });

  it("rejects an empty card_token_id", async () => {
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.executePayment(
        "pay_az_1",
        { payment_method: "bank_card", card_token_id: "" },
        { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({ code: "missing_card_token_id" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a tokenless bank_card execute (provider page) and still rejects an empty token", async () => {
    const client = new ArcPayClient({
      secretKey: "sk_test_x",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      client.executePayment(
        "pay_1",
        { payment_method: "bank_card", card_token_id: "" },
        { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
      ),
    ).rejects.toMatchObject({ code: "missing_card_token_id" });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(
      ok({ payment_id: "pay_1", status: "pending", redirect_url: "https://pay.example/hosted" }),
    );
    const result = await client.executePayment(
      "pay_1",
      { payment_method: "bank_card", customer_name: "A B" },
      { idempotencyKey: EXECUTE_IDEMPOTENCY_KEY },
    );
    expect(result.redirect_url).toBe("https://pay.example/hosted");
    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(init.body)).toEqual({ payment_method: "bank_card", customer_name: "A B" });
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

    const first = new URL(fetchMock.mock.calls[0]![0] as string);
    expect(first.pathname).toMatch(/\/payment-methods\/available$/);
    expect(first.searchParams.get("environment")).toBe("sandbox");
    expect(first.searchParams.get("currency")).toBe("GHS");
    expect(first.searchParams.get("payer_country")).toBe("GH");
    const second = new URL(fetchMock.mock.calls[1]![0] as string);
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
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(bodies[0]).toEqual({ payment_method: "bank_card", card_token_id: "tok_1" });
    for (const body of bodies.slice(1)) {
      expect(body.payment_methods).toEqual([
        { method: "bank_card" },
        { method: "sbp" },
      ]);
    }
    expect(methods[0]).toEqual({ method: "bank_card" });
  });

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

    const [, init] = fetchMock.mock.calls[0]!;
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

    const [url, init] = fetchMock.mock.calls[0]!;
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

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({
      payer_country: "GH",
      merchant_inn: "7707083893",
    });
  });
});
