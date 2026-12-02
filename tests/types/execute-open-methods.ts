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
} from "../../src/server";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const expectType = <T extends true>(): T => true as T;

// A provider card method is a card request: card data, no wallet_interaction.
const cardDirectAz: CardExecutePaymentRequest = {
  payment_method: "card_direct_az",
  payment_mode: "h2h",
  card_token_id: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a40",
  payer_country: "AZ",
  customer_name: "Aysel Mammadova",
  customer_phone: "+994501234567",
  billing: { line1: "Nizami 10", city: "Baku", post_code: "AZ1000", country: "AZ" },
};
const viaUnion: ExecutePaymentRequest = cardDirectAz;

// A local wallet method keeps wallet_interaction, with an optional payer country.
const localWallet: ExecutePaymentRequest = {
  payment_method: "airtel_gh",
  payment_mode: "h2h",
  payer_country: "GH",
  wallet_interaction: { provider: "airtel_gh", surface: "merchant_web", action: "phone_push" },
};

// Existing literal callers still compile.
const bankCard: ExecutePaymentRequest = {
  payment_method: "bank_card",
  payment_mode: "h2h",
  card_token_id: "tok_1",
};
const sbp: WalletExecutePaymentRequest = {
  payment_method: "sbp",
  payment_mode: "h2h",
  wallet_interaction: { provider: "sbp", surface: "merchant_web", action: "qr" },
};

// A bank_card route can be a provider page: no token, buyer fields optional.
const tokenlessBankCard: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  payment_mode: "h2h",
  customer_name: "Aysel Mammadova",
  customer_phone: "+994501234567",
  billing: { line1: "Nizami 10", city: "Baku", post_code: "AZ1000", country: "AZ" },
};
const bankCardWithToken: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  payment_mode: "h2h",
  card_token_id: "tok_1",
};
type ExecuteBody = Parameters<ArcPayClient["executePayment"]>[1];
const tokenlessAccepted: ExecuteBody = tokenlessBankCard;
// The exported union is unchanged: card_token_id is still a string on its card variant.
expectType<Equal<CardExecutePaymentRequest["card_token_id"], string>>();
const noWalletOnBankCard: BankCardRouteExecutePaymentRequest = {
  payment_method: "bank_card",
  payment_mode: "h2h",
  // @ts-expect-error A bank_card request never takes wallet_interaction.
  wallet_interaction: { provider: "bank_card", surface: "merchant_web", action: "redirect" },
};
// @ts-expect-error The tokenless variant is bank_card only; other card methods need card_token_id.
const tokenlessOther: BankCardRouteExecutePaymentRequest = { payment_method: "card_direct_az", payment_mode: "h2h" };

// The request narrows on wallet_interaction.
const describe = (request: ExecutePaymentRequest): string =>
  request.wallet_interaction ? request.wallet_interaction.action : request.card_token_id;

const cardWithWallet: ExecutePaymentRequest = {
  payment_method: "card_direct_az",
  payment_mode: "h2h",
  card_token_id: "tok_1",
  // @ts-expect-error A card method never takes wallet_interaction together with card data.
  wallet_interaction: { provider: "card_direct_az", surface: "merchant_web", action: "redirect" },
};

// @ts-expect-error Neither card data nor wallet_interaction.
const neither: ExecutePaymentRequest = { payment_method: "card_direct_az", payment_mode: "h2h" };

const walletWithBilling: WalletExecutePaymentRequest = {
  payment_method: "airtel_gh",
  payment_mode: "h2h",
  wallet_interaction: { provider: "airtel_gh", surface: "merchant_web", action: "phone_push" },
  // @ts-expect-error Billing is accepted only for card methods.
  billing: { line1: "x", city: "y", post_code: "z", country: "GH" },
};

// payment_mode is deprecated and optional; h2h stays the only value execute accepts.
const withoutMode: ExecutePaymentRequest = { payment_method: "bank_card", card_token_id: "tok_1" };
// @ts-expect-error Execute never takes the redirect value.
const redirectMode: ExecutePaymentRequest = { payment_method: "bank_card", card_token_id: "tok_1", payment_mode: "redirect" };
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
  void method?.payer_input?.fields;
  return client.executePayment(
    paymentId,
    {
      payment_method: "airtel_gh",
      payment_mode: "h2h",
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

void [
  viaUnion,
  localWallet,
  bankCard,
  sbp,
  describe,
  cardWithWallet,
  neither,
  tokenlessBankCard,
  bankCardWithToken,
  tokenlessAccepted,
  noWalletOnBankCard,
  tokenlessOther,
  walletWithBilling,
  withoutMode,
  redirectMode,
  create,
  payment,
  discovery,
  readmePhoneMethod,
];
