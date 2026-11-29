import type { ArcPayClient } from "../../src/server";
import type {
  AvailablePaymentMethod,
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

const create: Pick<CreatePaymentRequest, "payer_country"> = { payer_country: "GH" };
const payment: Pick<Payment, "payer_country" | "redirect_url"> = {};

expectType<Equal<ExecutePaymentResponse["redirect_url"], string | undefined>>();
expectType<Equal<NonNullable<ExecutePaymentResponse["wallet_action"]>["url"], string | undefined>>();
expectType<Equal<AvailablePaymentMethod["any_country"], boolean | undefined>>();
expectType<Equal<AvailablePaymentMethod["supported_countries"], string[] | undefined>>();

const discovery: ListAvailablePaymentMethodsQuery = {
  environment: "sandbox",
  currency: "AZN",
  payer_country: "AZ",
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
  walletWithBilling,
  create,
  payment,
  discovery,
];
