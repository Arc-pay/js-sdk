import type { ArcPayClient } from "../../src/server";
import type {
  AvailablePaymentMethod,
  BankCardRouteExecutePaymentRequest,
  CardExecutePaymentRequest,
  CreatePaymentRequest,
  ExecutePaymentRequest,
  ExecutePaymentResponse,
  ListAvailablePaymentMethodsQuery,
  Payment,
  WalletExecutePaymentRequest,
  WalletTokenExecutePaymentRequest,
} from "../../src/server";

type Equal<A, B> = (<T>(value: T) => T extends A ? 1 : 2) extends <T>(value: T) => T extends B ? 1 : 2
  ? true
  : false;
const expectType = <T extends true>(value?: T): T | undefined => value;

// A provider card route is a bank_card request: card data, no wallet_interaction.
const providerCardRoute: CardExecutePaymentRequest = {
  payment_method: "bank_card",
  card_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a40",
  payer_country: "AZ",
  customer_name: "Aysel Mammadova",
  customer_phone: "+994501234567",
  billing: { line1: "Nizami 10", city: "Baku", post_code: "AZ1000", country: "AZ" },
};
const viaUnion: ExecutePaymentRequest = providerCardRoute;

// A local wallet method keeps wallet_interaction, with an optional payer country.
const localWallet: ExecutePaymentRequest = {
  payment_method: "airtel_gh",
  payer_country: "GH",
  wallet_interaction: { provider: "airtel_gh", surface: "merchant_web", action: "phone_push" },
};

// Existing literal callers still compile.
const bankCard: ExecutePaymentRequest = {
  payment_method: "bank_card",
  card_token_id: "tok_1",
};
const sbp: WalletExecutePaymentRequest = {
  payment_method: "sbp",
  wallet_interaction: { provider: "sbp", surface: "merchant_web", action: "qr" },
};

// A bank_card route can be a provider page: no token, buyer fields optional.
const tokenlessBankCard: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  customer_name: "Aysel Mammadova",
  customer_phone: "+994501234567",
  billing: { line1: "Nizami 10", city: "Baku", post_code: "AZ1000", country: "AZ" },
};
const bankCardWithToken: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  card_token_id: "tok_1",
};
type ExecuteBody = Parameters<ArcPayClient["executePayment"]>[1];
const tokenlessAccepted: ExecuteBody = tokenlessBankCard;
// The exported union is unchanged: card_token_id is still a string on its card variant.
expectType<Equal<CardExecutePaymentRequest["card_token_id"], string>>();
const noWalletOnBankCard: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  // @ts-expect-error A bank_card request never takes wallet_interaction.
  wallet_interaction: { provider: "bank_card", surface: "merchant_web", action: "redirect" },
};
// @ts-expect-error The tokenless variant is bank_card only.
const tokenlessOther: BankCardRouteExecutePaymentRequest = { payment_method: "pix" };

// The request narrows on wallet_interaction; its fields are optional (server defaults).
const describe = (request: ExecutePaymentRequest): string =>
  request.wallet_interaction
    ? (request.wallet_interaction.action ?? "redirect")
    : (request.card_token_id ?? request.wallet_token_id ?? "");

const cardWithWallet: ExecutePaymentRequest = {
  payment_method: "bank_card",
  card_token_id: "tok_1",
  // @ts-expect-error A card request never takes wallet_interaction together with card data.
  wallet_interaction: { provider: "bank_card", surface: "merchant_web", action: "redirect" },
};

// wallet_interaction is optional: whether the route needs a merchant choice is the server's decision.
const walletWithoutInteraction: WalletExecutePaymentRequest = { payment_method: "airtel_gh" };
const walletWithPartialInteraction: WalletExecutePaymentRequest = {
  payment_method: "sbp",
  wallet_interaction: { action: "qr" },
};

const walletWithBilling: WalletExecutePaymentRequest = {
  payment_method: "airtel_gh",
  wallet_interaction: { provider: "airtel_gh", surface: "merchant_web", action: "phone_push" },
  // @ts-expect-error Billing is accepted only for card methods.
  billing: { line1: "x", city: "y", post_code: "z", country: "GH" },
};

// payment_mode no longer exists in the types (the API still accepts and ignores it from old clients).
// @ts-expect-error payment_mode was removed from the execute request.
const withMode: ExecutePaymentRequest = { payment_method: "bank_card", card_token_id: "tok_1", payment_mode: "h2h" };
expectType<Equal<ExecutePaymentResponse["bank_page_url"], string | undefined>>();

const create: Pick<CreatePaymentRequest, "payer_country"> = { payer_country: "GH" };
const payment: Pick<Payment, "payer_country" | "redirect_url"> = {};

expectType<Equal<ExecutePaymentResponse["redirect_url"], string | undefined>>();
expectType<Equal<NonNullable<ExecutePaymentResponse["wallet_action"]>["url"], string | undefined>>();
expectType<Equal<AvailablePaymentMethod["any_country"], boolean | undefined>>();
expectType<Equal<AvailablePaymentMethod["supported_countries"], string[] | undefined>>();

const discovery: ListAvailablePaymentMethodsQuery = {
  environment: "sandbox",
  currency: "EUR",
  payer_country: "AZ",
};

// README "Methods the payer completes on their phone": discovery needs `environment`.
const readmePhoneMethod = async (client: ArcPayClient, paymentId: string, phone: string) => {
  const method = (
    await client.listAvailablePaymentMethods({ environment: "sandbox", currency: "GHS", payer_country: "GH" })
  ).find((m) => m.method === "airtel_gh");
  if (!method?.payer_input?.fields) throw new Error("airtel_gh takes no payer input");
  return client.executePayment(
    paymentId,
    {
      payment_method: "airtel_gh",
      wallet_interaction: {
        provider: "airtel_gh",
        surface: "merchant_web",
        action: "phone_push",
        payment_method_data: { phone_number: phone },
      },
    },
    { idempotencyKey: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a41" },
  );
};
type DiscoveryResult = Awaited<ReturnType<ArcPayClient["listAvailablePaymentMethods"]>>;
expectType<Equal<DiscoveryResult, AvailablePaymentMethod[]>>();

export {
  viaUnion,
  localWallet,
  bankCard,
  sbp,
  describe,
  cardWithWallet,
  walletWithoutInteraction,
  walletWithPartialInteraction,
  tokenlessBankCard,
  bankCardWithToken,
  tokenlessAccepted,
  noWalletOnBankCard,
  tokenlessOther,
  walletWithBilling,
  withMode,
  create,
  payment,
  discovery,
  readmePhoneMethod,
};

// Apple Pay / Google Pay: wallet_token_id is optional; no card_token_id, no wallet_interaction.
const applePay: ExecutePaymentRequest = {
  payment_method: "apple_pay",
  wallet_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a50",
};
const googlePay: WalletTokenExecutePaymentRequest = {
  payment_method: "google_pay",
  wallet_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a50",
  payer_country: "RU",
};
const walletTokenAccepted: ExecuteBody = googlePay;
const applePayWithoutToken: WalletTokenExecutePaymentRequest = { payment_method: "apple_pay" };
// @ts-expect-error The wallet-token variant is for apple_pay and google_pay only.
const walletTokenOtherMethod: WalletTokenExecutePaymentRequest = { payment_method: "sbp", wallet_token_id: "x" };
const walletTokenWithInteraction: WalletTokenExecutePaymentRequest = {
  payment_method: "apple_pay",
  wallet_token_id: "x",
  // @ts-expect-error wallet_interaction is not accepted with a wallet token.
  wallet_interaction: { provider: "apple_pay", surface: "merchant_web", action: "redirect" },
};
const walletTokenWithCard: WalletTokenExecutePaymentRequest = {
  payment_method: "apple_pay",
  wallet_token_id: "x",
  // @ts-expect-error card_token_id is not accepted with a wallet token.
  card_token_id: "tok_1",
};
const cardWithWalletToken: CardExecutePaymentRequest = {
  payment_method: "bank_card",
  card_token_id: "tok_1",
  // @ts-expect-error Other methods do not take wallet_token_id.
  wallet_token_id: "x",
};
const walletWithWalletToken: WalletExecutePaymentRequest = {
  payment_method: "sbp",
  wallet_interaction: { provider: "sbp", surface: "merchant_web", action: "qr" },
  // @ts-expect-error Other methods do not take wallet_token_id.
  wallet_token_id: "x",
};
const routeWithWalletToken: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  // @ts-expect-error Other methods do not take wallet_token_id.
  wallet_token_id: "x",
};

export {
  applePay,
  walletTokenAccepted,
  applePayWithoutToken,
  walletTokenOtherMethod,
  walletTokenWithInteraction,
  walletTokenWithCard,
  cardWithWalletToken,
  walletWithWalletToken,
  routeWithWalletToken,
};
