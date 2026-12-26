import { describe, expect, it, vi } from "vitest";
import { confirmPayment, handleNextAction } from "../../src/three-ds";
import type { PaymentNextAction } from "../../src/server";

const CHALLENGE_ACTION: PaymentNextAction = {
  type: "three_ds_challenge",
  three_ds: {
    version: "1",
    phase: "challenge",
    submit: {
      method: "POST",
      url: "https://acs.bank.example",
      target: "browser",
      fields: [{ name: "PaReq", value: "pa-req" }],
    },
  },
};

describe("3DS next action helpers", () => {
  it("handles a challenge action and resolves through a standard terminal payment poll", async () => {
    const challengeAction: PaymentNextAction = {
      type: "three_ds_challenge",
      three_ds: {
        version: "2",
        phase: "challenge",
        submit: {
          method: "POST",
          url: "https://acs.bank.example",
          target: "browser",
          fields: [{ name: "creq", value: "challenge-data" }],
        },
      },
    };
    const submitted: string[] = [];

    const result = await handleNextAction({
      paymentId: "pay_1",
      response: {
        payment_id: "pay_1",
        status: "pending_3ds",
        next_action: challengeAction,
      },
      submitter: (form) => submitted.push(form.action),
      waitForPaymentTerminal: async ({ paymentId }) => ({
        id: paymentId,
        amount: 10000,
        currency: "RUB",
        payment_method: "bank_card",
        status: "authorized",
        created_at: "2026-06-02T00:00:00Z",
        updated_at: "2026-06-02T00:00:01Z",
      }),
    });

    expect(submitted).toEqual(["https://acs.bank.example/"]);
    expect(result.status).toBe("terminal");
    if (result.status === "terminal") {
      expect(result.paymentStatus).toBe("authorized");
      expect(result.threeDS?.status).toBe("challenge_submitted");
    }
  });

  it("returns requires_action when the ACS challenge is still buyer-owned", async () => {
    const challengeAction: PaymentNextAction = {
      type: "three_ds_challenge",
      three_ds: {
        version: "1",
        phase: "challenge",
        submit: {
          method: "POST",
          url: "https://acs.bank.example",
          target: "browser",
          fields: [{ name: "PaReq", value: "pa-req" }],
        },
      },
    };

    const result = await handleNextAction({
      paymentId: "pay_1",
      response: {
        payment_id: "pay_1",
        status: "pending_3ds",
        next_action: challengeAction,
      },
      submitter: () => undefined,
    });

    expect(result.status).toBe("requires_action");
    if (result.status === "requires_action") {
      expect(result.nextAction).toBe(challengeAction);
      result.threeDS.mounted.remove();
    }
  });
  it.each([
    ["the hook result wins", "captured", "terminal", "captured"],
    ["the poll is used when the hook returns nothing", undefined, "terminal", "authorized"],
  ] as const)("after a challenge %s", async (_name, hookStatus, status, paymentStatus) => {
    const payment = (value: "captured" | "authorized") => ({
      id: "pay_1",
      amount: 10000,
      currency: "RUB" as const,
      payment_method: "bank_card" as const,
      status: value,
      created_at: "2026-06-02T00:00:00Z",
      updated_at: "2026-06-02T00:00:01Z",
    });
    const result = await handleNextAction({
      paymentId: "pay_1",
      response: {
        payment_id: "pay_1",
        status: "pending_3ds",
        next_action: CHALLENGE_ACTION,
      },
      submitter: () => undefined,
      onChallengeSubmitted: async () => (hookStatus ? payment(hookStatus) : undefined),
      waitForPaymentTerminal: async () => payment("authorized"),
    });

    expect(result).toMatchObject({ status, paymentStatus });
  });

  it("stays requires_action when the poll after a challenge fails", async () => {
    const result = await handleNextAction({
      paymentId: "pay_1",
      response: { payment_id: "pay_1", status: "pending_3ds", next_action: CHALLENGE_ACTION },
      submitter: () => undefined,
      waitForPaymentTerminal: async () => {
        throw new Error("timeout");
      },
    });

    expect(result.status).toBe("requires_action");
  });
});

const browserInfo = { language: "en-US" } as const;
const pendingRedirect = {
  payment_id: "pay_1",
  status: "pending" as const,
  redirect_url: "https://pay.provider.example/p/abc?x=1",
};

describe("3DS next action helpers", () => {
  describe("provider card pages and redirect_url", () => {
    it("sends a provider card route with buyer fields only when set", async () => {
      const requests: unknown[] = [];
      await confirmPayment({
        paymentId: "pay_1",
        cardTokenId: "tok_1",
        paymentMethod: "bank_card",
        payerCountry: "AZ",
        customerName: "Aysel Mammadova",
        customerPhone: "+994501234567",
        billing: {
          line1: "Nizami 10",
          city: "Baku",
          post_code: "AZ1000",
          country: "AZ",
        },
        browserInfo,
        executePayment: async (request) => {
          requests.push(request);
          return { payment_id: "pay_1", status: "captured" };
        },
      });
      expect(requests[0]).toStrictEqual({
        payment_method: "bank_card",
        card_token_id: "tok_1",
        browser_info: browserInfo,
        payer_country: "AZ",
        customer_name: "Aysel Mammadova",
        customer_phone: "+994501234567",
        billing: {
          line1: "Nizami 10",
          city: "Baku",
          post_code: "AZ1000",
          country: "AZ",
        },
      });
    });

    it("keeps the request of an existing token call unchanged", async () => {
      const requests: unknown[] = [];
      await confirmPayment({
        paymentId: "pay_1",
        cardTokenId: "tok_1",
        browserInfo,
        executePayment: async (request) => {
          requests.push(request);
          return { payment_id: "pay_1", status: "captured" };
        },
      });
      expect(JSON.stringify(requests[0])).toBe(
        '{"payment_method":"bank_card","card_token_id":"tok_1","browser_info":{"language":"en-US"}}',
      );
    });

    it("does not navigate or change the result without followRedirect", async () => {
      const navigate = vi.fn();
      const result = await confirmPayment({
        paymentId: "pay_1",
        cardTokenId: "tok_1",
        browserInfo,
        navigate,
        executePayment: async () => pendingRedirect,
      });
      expect(navigate).not.toHaveBeenCalled();
      expect(result).toEqual({
        status: "non_terminal",
        paymentId: "pay_1",
        paymentStatus: "pending",
        payment: undefined,
        response: pendingRedirect,
        threeDS: undefined,
        reason: "awaiting_webhook",
      });
      expect(result).not.toHaveProperty("redirectedTo");
    });

    it("follows an HTTPS redirect_url for a tokenless bank_card route without polling", async () => {
      const navigate = vi.fn();
      const waitForPaymentTerminal = vi.fn();
      const requests: unknown[] = [];
      const result = await confirmPayment({
        paymentId: "pay_1",
        browserInfo,
        followRedirect: true,
        navigate,
        waitForPaymentTerminal,
        executePayment: async (request) => {
          requests.push(request);
          return pendingRedirect;
        },
      });
      expect(requests[0]).toStrictEqual({
        payment_method: "bank_card",
        browser_info: browserInfo,
      });
      expect(navigate).toHaveBeenCalledWith("https://pay.provider.example/p/abc?x=1");
      expect(waitForPaymentTerminal).not.toHaveBeenCalled();
      expect(result).toEqual({
        status: "non_terminal",
        paymentId: "pay_1",
        paymentStatus: "pending",
        response: pendingRedirect,
        reason: "awaiting_webhook",
        redirectedTo: "https://pay.provider.example/p/abc?x=1",
      });
    });

    it("follows redirect_url of a simplified pending_3ds answer", async () => {
      const navigate = vi.fn();
      const response = { ...pendingRedirect, status: "pending_3ds" as const };
      const result = await handleNextAction({
        paymentId: "pay_1",
        response,
        followRedirect: true,
        navigate,
      });
      expect(navigate).toHaveBeenCalledWith("https://pay.provider.example/p/abc?x=1");
      expect(result).toEqual({
        status: "non_terminal",
        paymentId: "pay_1",
        paymentStatus: "pending_3ds",
        response,
        reason: "awaiting_webhook",
        redirectedTo: "https://pay.provider.example/p/abc?x=1",
      });
    });

    it("uses window.location.assign by default", async () => {
      const assign = vi.fn();
      const original = Object.getOwnPropertyDescriptor(window, "location");
      Object.defineProperty(window, "location", {
        value: { assign },
        configurable: true,
      });
      try {
        await handleNextAction({
          paymentId: "pay_1",
          response: pendingRedirect,
          followRedirect: true,
        });
        expect(assign).toHaveBeenCalledWith("https://pay.provider.example/p/abc?x=1");
      } finally {
        if (original) Object.defineProperty(window, "location", original);
      }
    });

    it.each([
      "http://pay.provider.example/p",
      "javascript:alert(1)",
      "/relative",
      "data:text/html,x",
    ])("refuses to navigate to %s", async (url) => {
      const navigate = vi.fn();
      await expect(
        handleNextAction({
          paymentId: "pay_1",
          response: { ...pendingRedirect, redirect_url: url },
          followRedirect: true,
          navigate,
        }),
      ).rejects.toThrow(/redirect_url must/);
      expect(navigate).not.toHaveBeenCalled();
    });

    it("prefers a 3DS next_action and ignores redirect_url on other statuses", async () => {
      const navigate = vi.fn();
      const timeout = await handleNextAction({
        paymentId: "pay_1",
        response: { ...pendingRedirect, status: "timeout" },
        followRedirect: true,
        navigate,
      });
      expect(timeout.status).toBe("non_terminal");
      const challenge = await handleNextAction({
        paymentId: "pay_1",
        response: {
          ...pendingRedirect,
          status: "pending_3ds",
          next_action: {
            type: "three_ds_challenge",
            three_ds: {
              version: "2",
              phase: "challenge",
              submit: {
                method: "POST",
                url: "https://acs.bank.example",
                target: "browser",
                fields: [{ name: "creq", value: "c" }],
              },
            },
          },
        },
        followRedirect: true,
        navigate,
        submitter: () => undefined,
      });
      expect(challenge.status).toBe("requires_action");
      if (challenge.status === "requires_action") challenge.threeDS.mounted.remove();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
