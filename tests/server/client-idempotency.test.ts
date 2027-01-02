import { describe, it, expect } from "vitest";
import { ArcPayClient } from "../../src/server";
import { fetchMock, useServerRuntime } from "./client-harness";

describe("server ArcPayClient", () => {
  useServerRuntime();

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
    expect(createPaymentWithoutIdempotencyOptions).toBeTypeOf("function");
    const completeThreeDSMethodWithoutIdempotencyOptions = () =>
      // @ts-expect-error idempotency options are required at compile time.
      idempotentClient.completeThreeDSMethod("pay_1", {
        completion_indicator: "Y",
        three_ds_server_trans_id: "019e6b4e-ae3b-7776-8a56-7c0f8db5e303",
      });
    expect(completeThreeDSMethodWithoutIdempotencyOptions).toBeTypeOf("function");
    const cancelLinkWithoutIdempotencyOptions = () =>
      // @ts-expect-error idempotency options are required at compile time.
      idempotentClient.cancelLink("link_1");
    expect(cancelLinkWithoutIdempotencyOptions).toBeTypeOf("function");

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
});
