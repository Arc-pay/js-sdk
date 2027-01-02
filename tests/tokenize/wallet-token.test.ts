import { describe, it, expect, vi, beforeEach, afterEach , type Mock } from "vitest";
import { submitWalletToken } from "../../src/tokenize/wallet-token";
import { ArcPayError } from "../../src/core/errors";

const URL_OK = "https://cards.arcpay.space/v1/card-entry/wallet-token";
const ticket = { ticket: "tkt_secret", card_entry_url: URL_OK, expires_at: "2026-12-10T10:00:00Z" };
const TOKEN = { version: "EC_v1", data: "AAAA", signature: "BBBB", header: {} };
const RESPONSE = {
  wallet_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a50",
  card_mask: "411111****1111",
  card_scheme: "VISA",
  card_bin: "411111",
  expires_in: 300,
  expires_at: "2026-12-10T10:05:00Z",
};

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fail = async (promise: Promise<unknown>): Promise<ArcPayError> => {
  try {
    await promise;
  } catch (e) {
    expect(e).toBeInstanceOf(ArcPayError);
    return e as ArcPayError;
  }
  throw new Error("expected a rejection");
};

describe("submitWalletToken", () => {
  // Typed as fetch, so that async implementations are not reported as void callbacks.
  let fetchMock: Mock<(url: string, init: RequestInit) => Promise<Response>>;
  beforeEach(() => {
    fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => vi.restoreAllMocks());

  it("posts provider and token to the ticket's card-entry URL and returns the answer", async () => {
    fetchMock.mockImplementation(async () => json(RESPONSE, 200));
    const out = await submitWalletToken(ticket, "apple_pay", TOKEN);
    expect(out).toEqual(RESPONSE);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL_OK);
    expect(init.method).toBe("POST");
    expect(init.headers["X-Card-Entry-Ticket"]).toBe("tkt_secret");
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(init.cache).toBe("no-store");
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body)).toEqual({ provider: "apple_pay", token: TOKEN });
  });

  it("accepts a Google Pay token as a JSON string", async () => {
    fetchMock.mockImplementation(async () => json(RESPONSE, 200));
    await submitWalletToken(ticket, "google_pay", JSON.stringify(TOKEN));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      provider: "google_pay",
      token: JSON.stringify(TOKEN),
    });
  });

  it.each([
    "https://api.arcpay.space/v1/card-entry/wallet-token",
    "https://evil.example/v1/card-entry/wallet-token",
    "https://cards.arcpay.space.evil.example/v1/card-entry/wallet-token",
    "http://cards.arcpay.space/v1/card-entry/wallet-token",
    "https://cards.arcpay.space/v1/card-entry/payment",
    "https://cards.arcpay.space/v1/card-entry/wallet-token?x=1",
    "https://user:pw@cards.arcpay.space/v1/card-entry/wallet-token",
    "not a url",
  ])("refuses %s without sending anything", async (cardEntryUrl) => {
    const err = await fail(submitWalletToken({ ...ticket, card_entry_url: cardEntryUrl }, "apple_pay", TOKEN));
    expect(err.code).toBe("invalid_card_entry_url");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts the dev card-entry host with its port and an explicit host list", async () => {
    fetchMock.mockImplementation(async () => json(RESPONSE, 200));
    await submitWalletToken(
      { ...ticket, card_entry_url: "https://dev-cards.arcpay.space:30444/v1/card-entry/wallet-token" },
      "apple_pay",
      TOKEN,
    );
    await submitWalletToken(
      { ...ticket, card_entry_url: "https://pay.merchant.example/v1/card-entry/wallet-token" },
      "apple_pay",
      TOKEN,
      { cardEntryHosts: ["pay.merchant.example"] },
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("validates the ticket, provider and token locally", async () => {
    expect((await fail(submitWalletToken({ ticket: "", card_entry_url: URL_OK }, "apple_pay", TOKEN))).code).toBe(
      "invalid_card_entry_ticket",
    );
    expect((await fail(submitWalletToken(ticket, "paypal" as never, TOKEN))).code).toBe("invalid_request");
    expect((await fail(submitWalletToken(ticket, "apple_pay", ""))).code).toBe("invalid_request");
    expect((await fail(submitWalletToken(ticket, "apple_pay", "x".repeat(17 * 1024)))).code).toBe("invalid_request");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, "wallet_token_invalid", "validation_error", false],
    [409, "wallet_token_expired", "state_error", false],
    [409, "ticket_already_used", "state_error", false],
    [503, "wallet_not_configured", "api_error", false],
  ])("maps %i %s to a typed error", async (status, code, type, retryable) => {
    // The gateway type is not trusted for these codes: an untyped body still maps.
    fetchMock.mockImplementation(async () => json({ error: { code, message: "m", request_id: "req_1" } }, status));
    const err = await fail(submitWalletToken(ticket, "google_pay", TOKEN));
    expect(err.code).toBe(code);
    expect(err.type).toBe(type);
    expect(err.retryable).toBe(retryable);
    expect(err.requestId).toBe("req_1");
  });

  it("never puts the token or ticket into an error message", async () => {
    fetchMock.mockRejectedValue(new Error(`boom ${JSON.stringify(TOKEN)} tkt_secret`));
    const err = await fail(submitWalletToken(ticket, "apple_pay", TOKEN));
    expect(err.type).toBe("network_error");
    expect(err.retryable).toBe(true);
    expect(err.message).not.toContain("tkt_secret");
    expect(err.message).not.toContain("AAAA");
  });

  it("reports a timeout as a non-retryable api_error", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise<void>((resolve) => {
          init.signal!.addEventListener("abort", () => resolve());
        }).then(() => {
          init.signal!.throwIfAborted();
          throw new Error("the request was not aborted");
        }),
    );
    const err = await fail(submitWalletToken(ticket, "apple_pay", TOKEN, { timeoutMs: 5 }));
    expect(err.code).toBe("timeout");
    expect(err.type).toBe("api_error");
  });

  it("rejects an answer without wallet_token_id", async () => {
    fetchMock.mockResolvedValue(json({ card_mask: "x" }, 200));
    expect((await fail(submitWalletToken(ticket, "apple_pay", TOKEN))).code).toBe("invalid_response");
  });
});
