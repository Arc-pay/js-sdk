import { describe, it, expect } from "vitest";
import { ArcPayClient, createArcPayClient } from "../../src/server";
import {
  IDEMPOTENCY_KEY,
  CUSTOMER_TRANSFER_IDEMPOTENCY_KEY,
  ok,
  fetchMock,
  useServerRuntime,
} from "./client-harness";
import { requestBody } from "../fetch-mock";

describe("server ArcPayClient", () => {
  useServerRuntime();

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
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-transfer-sessions");
    expect(request.headers).toHaveProperty("Idempotency-Key", IDEMPOTENCY_KEY);
    const body = requestBody(request);
    expect(body).not.toHaveProperty("purpose_code");
    expect(body).toHaveProperty("payer", { payer_account: "bank-issued-account" });
    expect(body).toHaveProperty("recipient_email", "recipient@example.test");
    expect(body).toHaveProperty("recipient_profile", { first_name: "Ada" });
    expect(body).toHaveProperty("sender_profile", { first_name: "Merchant" });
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

    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-disbursements");
    expect(request.headers["Idempotency-Key"]).toBe(CUSTOMER_TRANSFER_IDEMPOTENCY_KEY);
    expect(JSON.parse(request.body)).not.toHaveProperty("purpose_code");
    expect(JSON.parse(request.body)).not.toHaveProperty("payer");
    expect(JSON.parse(request.body)).not.toHaveProperty("bank_terminal_id");
  });

  it("submits a direct SBP transfer with idempotency and reads the bank list", async () => {
    fetchMock
      .mockResolvedValueOnce(
        ok({ banks: [{ member_id: "100000000111", member_name: "Sberbank" }] }),
      )
      .mockResolvedValueOnce(
        ok({ disbursement_id: "disb-2", amount: 100, status: "failed", recipient_pam: "И Иванов" }),
      );
    const client = createArcPayClient({
      secretKey: "sk_test_fixture",
      apiBase: "https://dev-api.arcpay.space/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const banks = await client.listCustomerSbpBanks();
    expect(banks.banks[0].member_id).toBe("100000000111");
    const [bankUrl, bankRequest] = fetchMock.mock.calls[0];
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
    const [url, request] = fetchMock.mock.calls[1];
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
    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toBe("https://dev-api.arcpay.space/v1/customer-disbursements/disb-1/cancel");
    expect(request.headers["Idempotency-Key"]).toBe(CUSTOMER_TRANSFER_IDEMPOTENCY_KEY);
    expect(JSON.parse(request.body)).toEqual({ expected_version: 2, reason: "operator_requested" });
  });
});
