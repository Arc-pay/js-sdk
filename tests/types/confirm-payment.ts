import { confirmPayment } from "../../src";
import type { ConfirmPaymentResult } from "../../src";
import type { ExecutePaymentRequest, ExecutePaymentResponse } from "../../src/server";

// A callback typed against the original request union keeps compiling.
const execute = async (request: ExecutePaymentRequest): Promise<ExecutePaymentResponse> => ({
  payment_id: request.payment_method,
  status: "pending",
});

const existing: Promise<ConfirmPaymentResult> = confirmPayment({
  paymentId: "pay_1",
  cardTokenId: "tok_1",
  executePayment: execute,
});

// Provider-page bank_card route: no token, opt-in redirect.
const hostedPage = confirmPayment({
  paymentId: "pay_1",
  followRedirect: true,
  navigate: (_url: string) => undefined,
  executePayment: execute,
});

// Existing exhaustive switches keep compiling: no new result status.
const exhaustive = (result: ConfirmPaymentResult): string => {
  switch (result.status) {
    case "terminal":
      return result.paymentStatus;
    case "requires_action":
      return result.nextAction.type;
    case "non_terminal":
      return result.redirectedTo ?? result.reason;
    default: {
      const never: never = result;
      return never;
    }
  }
};

export { existing, hostedPage, exhaustive };
