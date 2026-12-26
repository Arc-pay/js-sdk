/** Argument checks and request normalization of the server client. */
import { ArcPayError } from "../core/errors";
import { isIdempotencyKey } from "../core/idempotency";
import type {
  BankCardRouteExecutePaymentRequest,
  CaptureRequest,
  CreateLinkRequest,
  FiscalItem,
  CreateRefundRequest,
  ExecutePaymentRequest,
  WalletInteraction,
  CreateSubscriptionRequest,
} from "./types";
import type { RequestOptions, RequestOptionsInput } from "./config";

export interface RequestOptionsWithOptionalIdempotency extends RequestOptions {
  idempotencyKey?: string;
}

export const normalizeRequestOptions = (
  opts: RequestOptionsInput,
): RequestOptionsWithOptionalIdempotency => opts ?? {};

export const requireIdempotencyKey = (opts: RequestOptionsWithOptionalIdempotency): string => {
  if (!opts.idempotencyKey) {
    throw new ArcPayError({
      type: "validation_error",
      code: "missing_idempotency_key",
      message: "idempotencyKey is required for this operation",
      retryable: false,
    });
  }
  if (!isIdempotencyKey(opts.idempotencyKey)) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_idempotency_key",
      message: "idempotencyKey must be a valid UUID",
      retryable: false,
    });
  }
  return opts.idempotencyKey;
};

export type ExecutePaymentInput = ExecutePaymentRequest | BankCardRouteExecutePaymentRequest;

const invalidRequest = (message: string, param?: string): ArcPayError =>
  new ArcPayError({
    type: "validation_error",
    code: "invalid_request",
    message,
    param,
    retryable: false,
  });

/** The request as JavaScript callers may send it: nothing is guaranteed by the union types. */
interface ExecutePaymentFields {
  payment_method?: unknown;
  card_token_id?: unknown;
  wallet_token_id?: unknown;
  wallet_interaction?: Partial<WalletInteraction>;
}

/** Apple Pay / Google Pay: the payer's token went to card-entry, only its id comes here. */
const assertWalletTokenRequest = (body: ExecutePaymentInput): void => {
  const input: ExecutePaymentFields = body;
  // The token is optional: without one the server asks for a provider payment page (or refuses
  // with wallet_token_required). A present one must be a non-empty string.
  if (
    input.wallet_token_id !== undefined &&
    (typeof input.wallet_token_id !== "string" || input.wallet_token_id === "")
  ) {
    throw invalidRequest(
      `wallet_token_id must be a non-empty string for ${body.payment_method}; get it from submitWalletToken()`,
      "wallet_token_id",
    );
  }
  if (input.card_token_id !== undefined) {
    throw invalidRequest(
      `card_token_id is not accepted for ${body.payment_method}`,
      "card_token_id",
    );
  }
  if (input.wallet_interaction !== undefined) {
    throw invalidRequest(
      `wallet_interaction is not accepted for ${body.payment_method}; send wallet_token_id or omit it`,
      "wallet_interaction",
    );
  }
};

/** Card and wallet-interaction rules of every other method. */
const assertCardOrWalletRequest = (body: ExecutePaymentInput): void => {
  // PaymentMethod is an open string, so the request union does not narrow on it. Card payments use
  // bank_card: card_token_id, no wallet_interaction.
  const input: ExecutePaymentFields = body;
  const isCard =
    body.payment_method === "bank_card" ||
    (input.wallet_interaction === undefined && input.card_token_id !== undefined);
  // A bank_card route can be a provider page: an omitted token is the server's decision
  // (`missing_card_token_id` when the resolved route needs card entry); an empty one is a bug.
  const tokenless = body.payment_method === "bank_card" && input.card_token_id === undefined;
  if (isCard && !tokenless && !input.card_token_id) {
    throw new ArcPayError({
      type: "validation_error",
      code: "missing_card_token_id",
      message: "card_token_id is required for card executePayment",
      retryable: false,
    });
  }
  // wallet_interaction is optional: whether the method's route needs one is the server's
  // decision (`invalid_request` names it). Only what is sent is checked: a sent provider must
  // match payment_method (the server enforces the same), an omitted one takes payment_method.
  const provider = isCard ? undefined : input.wallet_interaction?.provider;
  if (provider !== undefined && provider !== body.payment_method) {
    throw invalidRequest(
      "wallet_interaction.provider must match payment_method",
      "wallet_interaction.provider",
    );
  }
};

const hasPaymentMethod = (body: ExecutePaymentFields | null | undefined): boolean =>
  Boolean(body?.payment_method);

export const normalizeExecutePaymentRequest = (body: ExecutePaymentInput): ExecutePaymentInput => {
  if (!hasPaymentMethod(body)) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_request",
      message: "payment_method is required",
      retryable: false,
    });
  }
  if (body.payment_method === "apple_pay" || body.payment_method === "google_pay") {
    assertWalletTokenRequest(body);
    return body;
  }
  if ((body as { wallet_token_id?: unknown }).wallet_token_id !== undefined) {
    throw invalidRequest(
      "wallet_token_id is accepted only for apple_pay and google_pay",
      "wallet_token_id",
    );
  }
  assertCardOrWalletRequest(body);
  return body;
};

const requirePositiveMinorUnits = (value: unknown, param: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_amount",
      message: `${param} must be a positive safe integer in minor units`,
      param,
      retryable: false,
    });
  }
  return value;
};

const requireNonNegativeMinorUnits = (value: unknown, param: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_amount",
      message: `${param} must be a non-negative safe integer in minor units`,
      param,
      retryable: false,
    });
  }
  return value;
};

/** Receipt lines are optional in every field; a price that is sent must be zero or more. */
const requireItemPrices = (
  items: readonly { unit_price?: number }[] | undefined,
  field: string,
): void => {
  items?.forEach((item, index) => {
    if (item.unit_price !== undefined) {
      requireNonNegativeMinorUnits(item.unit_price, `${field}.${index}.unit_price`);
    }
  });
};

/** Body with a positive `amount` and optional fiscal items. */
export const normalizeAmountRequest = <T extends { amount: number; fiscal_items?: FiscalItem[] }>(
  body: T,
): T => {
  requirePositiveMinorUnits(body.amount, "amount");
  requireItemPrices(body.fiscal_items, "fiscal_items");
  return body;
};

export const normalizeCaptureRequest = (body: CaptureRequest): CaptureRequest => {
  if (body.amount === undefined) return body;
  return { ...body, amount: requirePositiveMinorUnits(body.amount, "amount") };
};

export const normalizeCreateRefundRequest = (body: CreateRefundRequest): CreateRefundRequest => ({
  ...body,
  amount: requirePositiveMinorUnits(body.amount, "amount"),
});

export const normalizeCreateLinkRequest = (body: CreateLinkRequest): CreateLinkRequest => {
  // Zero lets the buyer enter the amount (one_time, reusable) or leaves it to the invoice items.
  const needsPositive =
    body.link_type === "recurring" || (body.link_type === "invoice" && !body.items?.length);
  const amount = (needsPositive ? requirePositiveMinorUnits : requireNonNegativeMinorUnits)(
    body.amount,
    "amount",
  );
  requireItemPrices(body.items, "items");
  requireItemPrices(body.trial_items, "trial_items");
  const billingConfig =
    body.billing_config?.trial_price === undefined
      ? body.billing_config
      : {
          ...body.billing_config,
          trial_price: requireNonNegativeMinorUnits(
            body.billing_config.trial_price,
            "billing_config.trial_price",
          ),
        };
  return {
    ...body,
    amount,
    ...(billingConfig ? { billing_config: billingConfig } : {}),
  };
};

export const normalizeCreateSubscriptionRequest = (
  body: CreateSubscriptionRequest,
): CreateSubscriptionRequest => {
  if (body.amount !== undefined) requirePositiveMinorUnits(body.amount, "amount");
  if (body.billing_trial_price !== undefined) {
    requireNonNegativeMinorUnits(body.billing_trial_price, "billing_trial_price");
  }
  requireItemPrices(body.items, "items");
  requireItemPrices(body.trial_items, "trial_items");
  return body;
};

/** appendQuery drops empty values, which would turn a blank filter into "list everything". */
export const requireNonBlankFilter = (value: string | undefined, param: string): void => {
  const blank = value === undefined ? false : value.trim() === "";
  if (blank) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_request",
      message: `${param} filter must not be blank`,
      param,
      retryable: false,
    });
  }
};

/** A card request is scoped to one owner: it is never sent without it. */
export const requireCardOwner = (value: string | undefined, param: string): void => {
  requireNonBlankFilter(value ?? "", param);
};

export const appendQuery = (path: string, query?: object): string => {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== "") {
          params.append(key, String(item));
        }
      }
      continue;
    }
    params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `${path}?${encoded}` : path;
};

const DEFAULT_MAX_NETWORK_RETRIES = 1;

export const normalizePollMs = (value: number | undefined, fallback: number): number => {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_poll_options",
      message: "Polling intervals and timeouts must be positive finite numbers",
      retryable: false,
    });
  }
  return value;
};

export const normalizePositiveMs = (
  value: number | undefined,
  fallback: number,
  code: string,
  message: string,
): number => {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) {
    throw new ArcPayError({
      type: "validation_error",
      code,
      message,
      retryable: false,
    });
  }
  return value;
};

export const normalizeMaxRetries = (value: number | undefined): number => {
  if (value === undefined) return DEFAULT_MAX_NETWORK_RETRIES;
  if (!Number.isInteger(value) || value < 0) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_retry_options",
      message: "maxNetworkRetries must be a non-negative integer",
      retryable: false,
    });
  }
  return value;
};
