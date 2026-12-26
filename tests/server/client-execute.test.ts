import { describe, it, expect } from "vitest";
import { ArcPayClient } from "../../src/server";
import { EXECUTE_IDEMPOTENCY_KEY, ok, fetchMock, useServerRuntime } from "./client-harness";

describe("server ArcPayClient", () => {
  useServerRuntime();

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
});

describe("server ArcPayClient", () => {
  useServerRuntime();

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
      ok({
        payment_id: "pay_gh_1",
        status: "pending",
        wallet_action: { provider: "airtel_gh", action: "redirect" },
      }),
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
    const bodies = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse((init as { body: string }).body),
    );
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
});
