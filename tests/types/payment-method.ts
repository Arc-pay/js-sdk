import type {
  AvailablePaymentMethod,
  ExecutePaymentRequest,
  ExecutePaymentResponse,
  KnownPaymentMethod,
  MethodCapabilities,
  PaymentMethod,
  WalletAction,
  WalletInteraction,
} from "../../src/server/browser";

// The built-in methods keep autocomplete; provider-catalog codes are accepted too.
const known: KnownPaymentMethod = "bank_card";
const fromKnown: PaymentMethod = known;
const pix: PaymentMethod = "pix";
const airtel: PaymentMethod = "airtel_gh";

const available: AvailablePaymentMethod["method"] = "airtel_gh";
const action: Pick<WalletAction, "provider"> = { provider: "pix" };
const interaction: WalletInteraction = {
  provider: "airtel_gh",
  surface: "merchant_web",
  action: "phone_push",
  payment_method_data: { phone_number: "+233000000000" },
};
const needsInput: Pick<AvailablePaymentMethod, "payer_input"> = {
  payer_input: { customer_action: "direct", fields: [{ name: "phone_number", type: "phone", required: true }] },
};
const cardMethod: Pick<AvailablePaymentMethod, "card_entry"> = {
  card_entry: { required_buyer_fields: ["customer_email", "billing.line1"] },
};
const wallet: ExecutePaymentRequest = {
  payment_method: "airtel_gh",
  payment_mode: "h2h",
  wallet_interaction: interaction,
};
const card: ExecutePaymentRequest = {
  payment_method: "bank_card",
  payment_mode: "h2h",
  card_token_id: "tok_1",
};

// @ts-expect-error A payment method code is a string, never a number.
const numeric: PaymentMethod = 7;

// @ts-expect-error KnownPaymentMethod stays closed to the built-in methods.
const notKnown: KnownPaymentMethod = "pix";

// A bank-transfer method answers `bank_transfer` with render params; the action stays open.
const transfer: WalletAction = {
  provider: "bank_transfer_angola",
  action: "bank_transfer",
  params: { account_number: "1" },
};
const future: WalletAction = { provider: "x_method", action: "something_new" };
const executed: Pick<ExecutePaymentResponse, "payment_method"> = { payment_method: "card_direct_az" };

void [transfer, future, executed, needsInput, cardMethod, fromKnown, pix, airtel, available, action, wallet, card, numeric, notKnown];

// Route capabilities: all fields optional, unions open for future server values.
const caps: Pick<AvailablePaymentMethod, "capabilities"> = {
  capabilities: {
    refund: "all",
    partial_refund: "some",
    two_stage: "none",
    interaction: "card_entry",
    interactions: ["card_entry", "redirect", "future_interaction"],
    payer_fields: "some",
    required_payer_fields: ["customer_name", "billing.line1", "future_field"],
    three_ds: "redirect",
    return_url_policy: "required",
  },
};
const futureCaps: MethodCapabilities = { two_stage: "future_value", interaction: "future_value" };
const noCaps: AvailablePaymentMethod["capabilities"] = undefined;
void [caps, futureCaps, noCaps];

// payment_methods is optional for a checkout session and still required for a payment link.
export const sessionWithoutMethods: import("../../src/server/types").CreateCheckoutSessionRequest = {
  amount: 100,
  currency: "RUB",
  capture_mode: "one_stage",
};
