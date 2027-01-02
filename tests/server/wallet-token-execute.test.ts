import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ArcPayClient } from "../../src/server";
import { createFetchMock, requestBody } from "../fetch-mock";

const KEY = "00000000-0000-7000-8000-000000000003";
const WALLET_TOKEN_ID = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a50";

const ok = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

const setup = () => {
  const fetchMock = createFetchMock().mockResolvedValue(ok({ payment_id: "pay_1", status: "authorized" }));
  const client = new ArcPayClient({
    secretKey: "sk_test_x",
    fetch: fetchMock,
  });
  return { fetchMock, client };
};

describe("executePayment with a wallet token", () => {
  beforeEach(() => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["apple_pay", "google_pay"] as const)("sends wallet_token_id for %s without wallet_interaction", async (method) => {
    const { fetchMock, client } = setup();
    await client.executePayment(
      "pay_1",
      { payment_method: method, wallet_token_id: WALLET_TOKEN_ID, payer_country: "RU" },
      { idempotencyKey: KEY },
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/payments/pay_1/execute");
    const body = requestBody(init);
    expect(body).toEqual({ payment_method: method, wallet_token_id: WALLET_TOKEN_ID, payer_country: "RU" });
    expect(body).not.toHaveProperty("wallet_interaction");
    expect(body).not.toHaveProperty("card_token_id");
  });

  it.each(["apple_pay", "google_pay"] as const)("accepts %s without a token (provider payment page)", async (method) => {
    const { fetchMock, client } = setup();
    await client.executePayment("pay_1", { payment_method: method }, { idempotencyKey: KEY });
    const [, init] = fetchMock.mock.calls[0];
    expect(requestBody(init)).toEqual({ payment_method: method });
  });

  it("refuses a malformed wallet_token_id before any request", async () => {
    const { fetchMock, client } = setup();
    for (const body of [
      { payment_method: "apple_pay", wallet_token_id: "" },
      { payment_method: "google_pay", wallet_token_id: 42 },
    ]) {
      await expect(
        client.executePayment("pay_1", body as never, { idempotencyKey: KEY }),
      ).rejects.toThrow(/wallet_token_id must be a non-empty string/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retired codes applepay and googlepay get no wallet treatment", async () => {
    const { client } = setup();
    await expect(
      client.executePayment("pay_1", { payment_method: "applepay", wallet_token_id: WALLET_TOKEN_ID } as never, {
        idempotencyKey: KEY,
      }),
    ).rejects.toThrow(/only for apple_pay and google_pay/);
  });

  it("refuses wallet_interaction and card_token_id for wallet-token methods", async () => {
    const { fetchMock, client } = setup();
    await expect(
      client.executePayment(
        "pay_1",
        {
          payment_method: "apple_pay",
          wallet_token_id: WALLET_TOKEN_ID,
          wallet_interaction: { provider: "apple_pay", surface: "merchant_web", action: "redirect" },
        } as never,
        { idempotencyKey: KEY },
      ),
    ).rejects.toThrow(/wallet_interaction is not accepted/);
    await expect(
      client.executePayment(
        "pay_1",
        { payment_method: "google_pay", wallet_token_id: WALLET_TOKEN_ID, card_token_id: "tok_1" } as never,
        { idempotencyKey: KEY },
      ),
    ).rejects.toThrow(/card_token_id is not accepted/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses wallet_token_id for other methods", async () => {
    const { fetchMock, client } = setup();
    for (const body of [
      { payment_method: "bank_card", card_token_id: "tok_1", wallet_token_id: WALLET_TOKEN_ID },
      {
        payment_method: "sbp",
        wallet_token_id: WALLET_TOKEN_ID,
        wallet_interaction: { provider: "sbp", surface: "merchant_web", action: "qr" },
      },
    ]) {
      await expect(
        client.executePayment("pay_1", body as never, { idempotencyKey: KEY }),
      ).rejects.toThrow(/only for apple_pay and google_pay/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
