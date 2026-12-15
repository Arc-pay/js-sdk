import type {
  CreateCustomerTransferSessionRequest,
  CustomerTransferSession,
  CustomerDisbursement,
  CustomerDisbursementList,
  CustomerTransferStatus,
  CreateCustomerDisbursementRequest,
  CancelCustomerDisbursementRequest,
  CustomerTransferCard,
  CustomerTransferCardList,
  CustomerTransferCardsQuery,
  CreateCustomerTransferCardSetupRequest,
  CustomerTransferCardSetup,
  CreateCustomerDisbursementCardEntryTicketRequest,
  CustomerDisbursementCardEntryTicket,
  CreateCustomerSbpDisbursementRequest,
  CustomerSbpBankList,
} from "./customer-transfers";
export type {
  CreateCustomerTransferSessionRequest,
  CustomerTransferSession,
  CustomerDisbursement,
  CustomerDisbursementList,
  CustomerTransferRail,
  CustomerTransferStatus,
  CreateCustomerDisbursementRequest,
  TokenizeCustomerDisbursementCardResponse,
  CancelCustomerDisbursementRequest,
  CustomerTransferCard,
  CustomerTransferCardList,
  CustomerTransferCardsQuery,
  CreateCustomerTransferCardSetupRequest,
  CustomerTransferCardSetup,
  CustomerTransferCardSetupCard,
  CustomerTransferCardSetupStatus,
  CreateCustomerDisbursementCardEntryTicketRequest,
  CustomerDisbursementCardEntryTicket,
  CreateCustomerSbpDisbursementRequest,
  CustomerSbpBank,
  CustomerSbpBankList,
} from "./customer-transfers";
import { ArcPayError, type ArcPayErrorType } from "../core/errors";
import { isIdempotencyKey } from "../core/idempotency";
import type {
  AvailablePaymentMethod,
  CancelPaymentRequest,
  BankCardRouteExecutePaymentRequest,
  CardExecutePaymentRequest,
  WalletExecutePaymentRequest,
  WalletTokenExecutePaymentRequest,
  CaptureRequest,
  ChargeSavedCardRequest,
  CheckoutSession,
  CheckoutSessionDetails,
  CompleteThreeDSMethodRequest,
  CreateCheckoutSessionRequest,
  CreateCardSetupRequest,
  CreateLinkRequest,
  CreatePaymentRequest,
  FiscalItem,
  CreateRefundRequest,
  ExecutePaymentRequest,
  ExecutePaymentResponse,
  Link,
  ListAvailablePaymentMethodsQuery,
  ListPaymentsQuery,
  Payment,
  PaymentMethodsSummary,
  PaymentList,
  Refund,
  TerminalPaymentStatus,
  VoidRequest,
  WaitForPaymentOptions,
  WaitForPaymentTerminalResult,
  BillingCycle,
  BillingCycleList,
  CancelSubscriptionRequest,
  CreateSubscriptionRequest,
  ListBillingCyclesQuery,
  ListSubscriptionsQuery,
  PauseSubscriptionRequest,
  SavedCardList,
  SavedCardsQuery,
  Subscription,
  SubscriptionList,
  BindBillingHoldPaymentRequest,
  CreateBillingHoldRequest,
  PaySubscriptionRequest,
  UpdateSubscriptionTermsRequest,
} from "./types";

export type {
  AvailablePaymentMethod,
  CancelPaymentRequest,
  CaptureRequest,
  ChargeSavedCardRequest,
  CheckoutSession,
  CheckoutSessionDetails,
  CheckoutSessionPayment,
  CheckoutSessionStatus,
  CompleteThreeDSMethodRequest,
  CreateCheckoutSessionRequest,
  CreateLinkRequest,
  SplitExecutionMode,
  SplitRule,
  CreatePaymentRequest,
  CreateRefundRequest,
  ExecutePaymentRequest,
  ExecutePaymentResponse,
  PaymentNextAction,
  PaymentMethodsSummaryCurrency,
  PaymentMethodsSummaryEmptyReason,
  PaymentMethodsSummaryMethod,
  Link,
  ListAvailablePaymentMethodsQuery,
  ListPaymentsQuery,
  Payment,
  PaymentMethodsSummary,
  PaymentList,
  PaymentMethod,
  KnownPaymentMethod,
  PaymentStatus,
  PaymentPreparationError,
  PaymentCancellation,
  PaymentCancellationReason,
  Refund,
  TerminalPaymentStatus,
  VoidRequest,
  WaitForPaymentOptions,
  WaitForPaymentTerminalResult,
  BillingCycle,
  BillingCycleList,
  BillingIntervalType,
  CancelSubscriptionRequest,
  CreateSubscriptionRequest,
  ListBillingCyclesQuery,
  ListSubscriptionsQuery,
  PauseSubscriptionRequest,
  SavedCard,
  SavedCardList,
  SavedCardsQuery,
  Subscription,
  SubscriptionList,
  SubscriptionPaymentMethod,
  ReceiptItem,
  SubscriptionReceiptItem,
  SubscriptionStatus,
  BindBillingHoldPaymentRequest,
  BillingHold,
  CreateBillingHoldRequest,
  PaySubscriptionRequest,
  PendingSubscriptionUpdate,
  SubscriptionUpdateChange,
  SubscriptionUpdatedEventData,
  UpdateSubscriptionTermsRequest,
} from "./types";

export interface ArcPayClientOptions {
  secretKey: string;
  apiBase?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxNetworkRetries?: number;
  retryDelayMs?: number | ((attempt: number, error: ArcPayError) => number);
}

export interface IdempotencyOptions {
  idempotencyKey: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

type RequestOptionsInput = RequestOptions | IdempotencyOptions | null | undefined;

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

const DEFAULT_API_BASE = "https://api.arcpay.space/v1";
const API_VERSION = "2026-05-06";
const SERVER_SDK_VERSION = "0.4.0";
const DEFAULT_TIMEOUT_MS = 30_000;
// Cancel waits for the bank before answering.
const CANCEL_MIN_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_NETWORK_RETRIES = 1;
const DEFAULT_POLL_INTERVAL_MS = 1500;
const DEFAULT_POLL_TIMEOUT_MS = 60_000;
const DEFAULT_TERMINAL_PAYMENT_STATUSES: readonly TerminalPaymentStatus[] = [
  "authorized",
  "captured",
  "settled",
  "voided",
  "expired",
  "refunded",
  "chargeback",
  "declined",
  "failed",
];

const isBrowserRuntime = (): boolean =>
  typeof window !== "undefined" && typeof document !== "undefined";

const throwServerSDKBrowserError = (): never => {
  throw new ArcPayError({
    type: "configuration_error",
    code: "server_sdk_browser_runtime",
    message:
      "@thavguard/arc-pay/server cannot be used in browser bundles. Keep sk_* secret keys on your backend.",
    retryable: false,
  });
};

function validateSecretKey(key: unknown): asserts key is string {
  if (typeof key !== "string" || key.length === 0) {
    throw new ArcPayError({
      type: "authentication_error",
      code: "invalid_secret_key",
      message: "Secret key must be a non-empty string",
      retryable: false,
    });
  }
  if (!key.startsWith("sk_test_") && !key.startsWith("sk_live_")) {
    throw new ArcPayError({
      type: "authentication_error",
      code: "invalid_secret_key",
      message:
        "Secret key must start with sk_test_ or sk_live_. Publishable keys cannot call server APIs.",
      retryable: false,
    });
  }
}

const normalizeBase = (base: string): string => {
  let end = base.length;
  while (end > 0 && base.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return base.slice(0, end);
};

interface RequestOptionsWithOptionalIdempotency extends RequestOptions {
  idempotencyKey?: string;
}

const normalizeRequestOptions = (
  opts: RequestOptionsInput,
): RequestOptionsWithOptionalIdempotency => opts ?? {};

const requireIdempotencyKey = (opts: RequestOptionsWithOptionalIdempotency): string => {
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

type ExecutePaymentInput = ExecutePaymentRequest | BankCardRouteExecutePaymentRequest;

const normalizeExecutePaymentRequest = (body: ExecutePaymentInput): ExecutePaymentInput => {
  if (!body || !body.payment_method) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_request",
      message: "payment_method is required",
      retryable: false,
    });
  }
  // PaymentMethod is an open string, so the request union does not narrow on it. Card payments use
  // bank_card: card_token_id, no wallet_interaction.
  const card = body as CardExecutePaymentRequest;
  const wallet = body as WalletExecutePaymentRequest;
  const walletToken = body as WalletTokenExecutePaymentRequest;
  const invalidRequest = (message: string, param?: string): ArcPayError =>
    new ArcPayError({ type: "validation_error", code: "invalid_request", message, param, retryable: false });
  // Apple Pay / Google Pay: the payer's token went to card-entry, only its id comes here.
  if (body.payment_method === "apple_pay" || body.payment_method === "google_pay") {
    // The token is optional: without one the server asks for a provider payment page (or refuses
    // with wallet_token_required). A present one must be a non-empty string.
    if (
      walletToken.wallet_token_id !== undefined &&
      (typeof walletToken.wallet_token_id !== "string" || walletToken.wallet_token_id === "")
    ) {
      throw invalidRequest(
        `wallet_token_id must be a non-empty string for ${body.payment_method}; get it from submitWalletToken()`,
        "wallet_token_id",
      );
    }
    if (card.card_token_id !== undefined) {
      throw invalidRequest(`card_token_id is not accepted for ${body.payment_method}`, "card_token_id");
    }
    if (wallet.wallet_interaction !== undefined) {
      throw invalidRequest(
        `wallet_interaction is not accepted for ${body.payment_method}; send wallet_token_id or omit it`,
        "wallet_interaction",
      );
    }
    return body;
  }
  if ((body as { wallet_token_id?: unknown }).wallet_token_id !== undefined) {
    throw invalidRequest("wallet_token_id is accepted only for apple_pay and google_pay", "wallet_token_id");
  }
  const isCard =
    body.payment_method === "bank_card" ||
    (wallet.wallet_interaction === undefined && card.card_token_id !== undefined);
  // A bank_card route can be a provider page: an omitted token is the server's decision
  // (`missing_card_token_id` when the resolved route needs card entry); an empty one is a bug.
  const tokenless = body.payment_method === "bank_card" && card.card_token_id === undefined;
  if (isCard && !tokenless && !card.card_token_id) {
    throw new ArcPayError({
      type: "validation_error",
      code: "missing_card_token_id",
      message: "card_token_id is required for card executePayment",
      retryable: false,
    });
  }
  if (!isCard) {
    if (!wallet.wallet_interaction) {
      throw new ArcPayError({
        type: "validation_error",
        code: "invalid_request",
        message:
          "wallet_interaction is required for wallet executePayment; card methods take card_token_id",
        retryable: false,
      });
    }
    if (wallet.wallet_interaction.provider !== wallet.payment_method) {
      throw new ArcPayError({
        type: "validation_error",
        code: "invalid_request",
        message: "wallet_interaction.provider must match payment_method",
        retryable: false,
      });
    }
  }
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
const normalizeAmountRequest = <T extends { amount: number; fiscal_items?: FiscalItem[] }>(
  body: T,
): T => {
  requirePositiveMinorUnits(body.amount, "amount");
  requireItemPrices(body.fiscal_items, "fiscal_items");
  return body;
};

const normalizeCaptureRequest = (body: CaptureRequest): CaptureRequest => {
  if (body.amount === undefined) return body;
  return { ...body, amount: requirePositiveMinorUnits(body.amount, "amount") };
};

const normalizeCreateRefundRequest = (body: CreateRefundRequest): CreateRefundRequest => ({
  ...body,
  amount: requirePositiveMinorUnits(body.amount, "amount"),
});

const normalizeCreateLinkRequest = (body: CreateLinkRequest): CreateLinkRequest => {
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

const normalizeCreateSubscriptionRequest = (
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
const requireNonBlankFilter = (value: string | undefined, param: string): void => {
  if (value !== undefined && value.trim() === "") {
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
const requireCardOwner = (value: string | undefined, param: string): void => {
  requireNonBlankFilter(value ?? "", param);
};

const appendQuery = (path: string, query?: object): string => {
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

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The operation was aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("The operation was aborted", "AbortError"));
      },
      { once: true },
    );
  });

const normalizePollMs = (value: number | undefined, fallback: number): number => {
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

const normalizePositiveMs = (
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

const normalizeMaxRetries = (value: number | undefined): number => {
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

const defaultRetryDelayMs = (attempt: number): number => {
  const baseMs = Math.min(100 * 2 ** Math.max(0, attempt - 1), 1_000);
  return baseMs + Math.floor(Math.random() * baseMs);
};

const resolveRetryDelayMs = (
  retryDelayMs: ArcPayClientOptions["retryDelayMs"],
  attempt: number,
  error: ArcPayError,
): number => {
  const value = typeof retryDelayMs === "function" ? retryDelayMs(attempt, error) : retryDelayMs;
  if (value === undefined) {
    const retryAfterMs =
      error.retryAfterSeconds === undefined ? undefined : error.retryAfterSeconds * 1_000;
    const delayMs = defaultRetryDelayMs(attempt);
    return retryAfterMs === undefined ? delayMs : Math.max(delayMs, retryAfterMs);
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new ArcPayError({
      type: "validation_error",
      code: "invalid_retry_options",
      message: "retryDelayMs must be a non-negative finite number",
      retryable: false,
    });
  }
  return value;
};

interface APIErrorBody {
  error?: {
    type?: string;
    code?: string;
    message?: string;
    param?: string;
    request_id?: string;
    decline_code?: string;
  };
}

const isPublicErrorType = (value: unknown): value is ArcPayErrorType =>
  value === "validation_error" ||
  value === "authentication_error" ||
  value === "authorization_error" ||
  value === "state_error" ||
  value === "rate_limit_error" ||
  value === "api_error";

const isRetryableError = (type: ArcPayErrorType, status: number, code?: string): boolean => {
  if (type === "rate_limit_error") return true;
  if (code === "timeout") return false;
  return type === "api_error" && status >= 500;
};

const parseRetryAfterSeconds = (value: string | null): number | undefined => {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const dateMs = Date.parse(value);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
};

const parseErrorResponse = async (res: Response): Promise<ArcPayError> => {
  let body: APIErrorBody = {};
  try {
    body = (await res.json()) as APIErrorBody;
  } catch {
    /* keep default error below */
  }
  const detail = body.error ?? {};
  const type = isPublicErrorType(detail.type)
    ? detail.type
    : res.status >= 500
      ? "api_error"
      : "validation_error";
  return new ArcPayError({
    type,
    code: detail.code,
    message: detail.message ?? `Request failed with status ${res.status}`,
    param: detail.param,
    requestId: detail.request_id ?? res.headers.get("x-request-id") ?? undefined,
    declineCode: detail.decline_code,
    retryable: isRetryableError(type, res.status, detail.code),
    retryAfterSeconds: parseRetryAfterSeconds(res.headers.get("retry-after")),
  });
};

const parseSuccessResponse = async <T>(res: Response): Promise<T> => {
  if (res.status === 204 || res.headers.get("content-length") === "0") {
    return undefined as T;
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return undefined as T;
  }
  return (await res.json()) as T;
};

export class ArcPayClient {
  private readonly secretKey: string;
  private readonly apiBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxNetworkRetries: number;
  private readonly retryDelayMs: ArcPayClientOptions["retryDelayMs"];

  constructor(options: ArcPayClientOptions) {
    if (isBrowserRuntime()) throwServerSDKBrowserError();
    const secretKey: unknown = options.secretKey;
    validateSecretKey(secretKey);
    if (!options.fetch && typeof fetch === "undefined") {
      throw new ArcPayError({
        type: "api_error",
        code: "fetch_unavailable",
        message: "A fetch implementation is required in this runtime",
        retryable: false,
      });
    }
    this.secretKey = secretKey;
    this.apiBase = normalizeBase(options.apiBase ?? DEFAULT_API_BASE);
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = normalizePositiveMs(
      options.timeoutMs,
      DEFAULT_TIMEOUT_MS,
      "invalid_timeout_options",
      "timeoutMs must be a positive finite number",
    );
    this.maxNetworkRetries = normalizeMaxRetries(options.maxNetworkRetries);
    this.retryDelayMs = options.retryDelayMs;
  }

  async listPayments(
    query: ListPaymentsQuery = {},
    opts: RequestOptions = {},
  ): Promise<PaymentList> {
    return this.request<PaymentList>("GET", appendQuery("/payments", query), undefined, opts);
  }

  async createPayment(body: CreatePaymentRequest, opts: IdempotencyOptions): Promise<Payment>;
  async createPayment(body: CreatePaymentRequest, opts: RequestOptionsInput): Promise<Payment> {
    return this.request<Payment>(
      "POST",
      "/payments",
      normalizeAmountRequest(body),
      opts,
      true,
    );
  }

  async createCardSetup(body: CreateCardSetupRequest, opts: IdempotencyOptions): Promise<Payment>;
  async createCardSetup(body: CreateCardSetupRequest, opts: RequestOptionsInput): Promise<Payment> {
    return this.request<Payment>("POST", "/cards/setup", body, opts, true);
  }

  async getPayment(paymentId: string, opts: RequestOptions = {}): Promise<Payment> {
    return this.request<Payment>(
      "GET",
      `/payments/${encodeURIComponent(paymentId)}`,
      undefined,
      opts,
    );
  }

  async waitForPaymentTerminal(
    paymentId: string,
    opts: WaitForPaymentOptions = {},
  ): Promise<Payment> {
    const result = await this.waitForPaymentTerminalResult(paymentId, opts);
    if (result.status === "terminal") return result.payment;
    throw new ArcPayError({
      type: "api_error",
      code: "payment_poll_timeout",
      message: `Payment ${paymentId} stayed ${result.payment_status} after ${result.elapsed_ms}ms and ${result.attempts} poll attempts`,
      retryable: true,
    });
  }

  async waitForPaymentTerminalResult(
    paymentId: string,
    opts: WaitForPaymentOptions = {},
  ): Promise<WaitForPaymentTerminalResult> {
    const intervalMs = normalizePollMs(opts.intervalMs, DEFAULT_POLL_INTERVAL_MS);
    const timeoutMs = normalizePollMs(opts.timeoutMs, DEFAULT_POLL_TIMEOUT_MS);
    const terminalStatuses = new Set(opts.terminalStatuses ?? DEFAULT_TERMINAL_PAYMENT_STATUSES);
    const startedAt = Date.now();
    let attempts = 0;

    for (;;) {
      const payment = await this.getPayment(paymentId, { signal: opts.signal });
      attempts += 1;
      const elapsedMs = Date.now() - startedAt;
      if (terminalStatuses.has(payment.status as TerminalPaymentStatus)) {
        return {
          status: "terminal",
          payment,
          payment_status: payment.status as TerminalPaymentStatus,
          attempts,
          elapsed_ms: elapsedMs,
        };
      }
      if (elapsedMs >= timeoutMs) {
        return {
          status: "non_terminal",
          payment,
          payment_status: payment.status,
          attempts,
          elapsed_ms: elapsedMs,
          reason: "timeout",
        };
      }
      await sleep(intervalMs, opts.signal);
    }
  }

  async capturePayment(
    paymentId: string,
    body: CaptureRequest,
    opts: IdempotencyOptions,
  ): Promise<Payment>;
  async capturePayment(
    paymentId: string,
    body: CaptureRequest,
    opts: RequestOptionsInput,
  ): Promise<Payment> {
    return this.request<Payment>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/capture`,
      normalizeCaptureRequest(body),
      opts,
      true,
    );
  }

  /**
   * Cancels a payment that has not been captured. The returned payment carries
   * `cancellation`: while its state is `pending` the payer may still be charged,
   * so start another payment only when `new_attempt_allowed` is `true`. A
   * captured payment is rejected with `payment_already_captured`; refund it.
   * Waits at least 60 s unless `opts.timeoutMs` says otherwise.
   */
  async cancelPayment(
    paymentId: string,
    body: CancelPaymentRequest,
    opts: IdempotencyOptions,
  ): Promise<Payment>;
  async cancelPayment(
    paymentId: string,
    body: CancelPaymentRequest,
    opts: RequestOptionsInput,
  ): Promise<Payment> {
    const requestOpts = normalizeRequestOptions(opts);
    return this.request<Payment>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/cancel`,
      body,
      { ...requestOpts, timeoutMs: requestOpts.timeoutMs ?? Math.max(this.timeoutMs, CANCEL_MIN_TIMEOUT_MS) },
      true,
    );
  }

  async voidPayment(
    paymentId: string,
    body: VoidRequest,
    opts: IdempotencyOptions,
  ): Promise<Payment>;
  async voidPayment(
    paymentId: string,
    body: VoidRequest,
    opts: RequestOptionsInput,
  ): Promise<Payment> {
    return this.request<Payment>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/void`,
      body,
      opts,
      true,
    );
  }

  async createRefund(
    paymentId: string,
    body: CreateRefundRequest,
    opts: IdempotencyOptions,
  ): Promise<Refund>;
  async createRefund(
    paymentId: string,
    body: CreateRefundRequest,
    opts: RequestOptionsInput,
  ): Promise<Refund> {
    return this.request<Refund>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/refunds`,
      normalizeCreateRefundRequest(body),
      opts,
      true,
    );
  }

  async chargeSavedCard(
    body: ChargeSavedCardRequest,
    opts: IdempotencyOptions,
  ): Promise<ExecutePaymentResponse>;
  async chargeSavedCard(
    body: ChargeSavedCardRequest,
    opts: RequestOptionsInput,
  ): Promise<ExecutePaymentResponse> {
    return this.request<ExecutePaymentResponse>(
      "POST",
      "/payments/saved-card",
      normalizeAmountRequest(body),
      opts,
      true,
    );
  }

  async executePayment(
    paymentId: string,
    body: ExecutePaymentInput,
    opts: IdempotencyOptions,
  ): Promise<ExecutePaymentResponse>;
  async executePayment(
    paymentId: string,
    body: ExecutePaymentInput,
    opts: RequestOptionsInput,
  ): Promise<ExecutePaymentResponse> {
    const requestBody = normalizeExecutePaymentRequest(body);
    return this.request<ExecutePaymentResponse>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/execute`,
      requestBody,
      opts,
      true,
    );
  }

  async completeThreeDSMethod(
    paymentId: string,
    body: CompleteThreeDSMethodRequest,
    opts: IdempotencyOptions,
  ): Promise<ExecutePaymentResponse> {
    return this.request<ExecutePaymentResponse>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/complete-3ds-method`,
      body,
      opts,
      true,
    );
  }

  async listAvailablePaymentMethods(
    query: ListAvailablePaymentMethodsQuery,
    opts: RequestOptions = {},
  ): Promise<AvailablePaymentMethod[]> {
    return this.request<AvailablePaymentMethod[]>(
      "GET",
      appendQuery("/payment-methods/available", query),
      undefined,
      opts,
    );
  }

  /** Currencies, payer countries and methods the shop can accept; choose the payment currency with it. */
  async getPaymentMethodsSummary(
    query: ListAvailablePaymentMethodsQuery,
    opts: RequestOptions = {},
  ): Promise<PaymentMethodsSummary> {
    return this.request<PaymentMethodsSummary>(
      "GET",
      appendQuery("/payment-methods/summary", query),
      undefined,
      opts,
    );
  }

  async createLink(body: CreateLinkRequest, opts: IdempotencyOptions): Promise<Link>;
  async createLink(body: CreateLinkRequest, opts: RequestOptionsInput): Promise<Link> {
    return this.request<Link>("POST", "/links", normalizeCreateLinkRequest(body), opts, true);
  }

  async getLink(linkId: string, opts: RequestOptions = {}): Promise<Link> {
    return this.request<Link>("GET", `/links/${encodeURIComponent(linkId)}`, undefined, opts);
  }

  async cancelLink(linkId: string, opts: IdempotencyOptions): Promise<Link>;
  async cancelLink(linkId: string, opts: RequestOptionsInput): Promise<Link> {
    return this.request<Link>(
      "DELETE",
      `/links/${encodeURIComponent(linkId)}`,
      undefined,
      opts,
      true,
    );
  }

  async createCheckoutSession(
    body: CreateCheckoutSessionRequest,
    opts: IdempotencyOptions,
  ): Promise<CheckoutSession>;
  async createCheckoutSession(
    body: CreateCheckoutSessionRequest,
    opts: RequestOptionsInput,
  ): Promise<CheckoutSession> {
    return this.request<CheckoutSession>(
      "POST",
      "/checkout/sessions",
      normalizeAmountRequest(body),
      opts,
      true,
    );
  }

  /** Reads a hosted checkout session of this API key's tenant and environment. Unknown, expired and foreign ids are `404`. */
  async getCheckoutSession(
    sessionId: string,
    opts: RequestOptions = {},
  ): Promise<CheckoutSessionDetails> {
    return this.request<CheckoutSessionDetails>(
      "GET",
      `/checkout/sessions/${encodeURIComponent(sessionId)}`,
      undefined,
      opts,
    );
  }

  async createCustomerTransferSession(
    body: CreateCustomerTransferSessionRequest,
    opts: IdempotencyOptions,
  ): Promise<CustomerTransferSession> {
    return this.request("POST", "/customer-transfer-sessions", body, opts, true);
  }

  async createCustomerDisbursement(
    body: CreateCustomerDisbursementRequest,
    opts: IdempotencyOptions,
  ): Promise<CustomerDisbursement>;
  async createCustomerDisbursement(
    body: CreateCustomerDisbursementRequest,
    opts: RequestOptionsInput,
  ): Promise<CustomerDisbursement> {
    return this.request("POST", "/customer-disbursements", body, opts, true);
  }

  /** SBP transfer to a phone number; take `recipient_bank_member_id` from `listCustomerSbpBanks`. */
  async createCustomerSbpDisbursement(
    body: CreateCustomerSbpDisbursementRequest,
    opts: IdempotencyOptions,
  ): Promise<CustomerDisbursement>;
  async createCustomerSbpDisbursement(
    body: CreateCustomerSbpDisbursementRequest,
    opts: RequestOptionsInput,
  ): Promise<CustomerDisbursement> {
    return this.request("POST", "/customer-disbursements/sbp", body, opts, true);
  }

  /** Banks the SBP payout route of your account can pay to. */
  async listCustomerSbpBanks(opts?: RequestOptions): Promise<CustomerSbpBankList> {
    return this.request("GET", "/customer-disbursements/sbp/banks", undefined, opts);
  }

  async getCustomerDisbursement(id: string, opts?: RequestOptions): Promise<CustomerDisbursement> {
    return this.request(
      "GET",
      `/customer-disbursements/${encodeURIComponent(id)}`,
      undefined,
      opts,
    );
  }

  async refreshCustomerDisbursement(
    id: string,
    opts?: RequestOptions,
  ): Promise<CustomerDisbursement> {
    return this.request(
      "POST",
      `/customer-disbursements/${encodeURIComponent(id)}/refresh`,
      undefined,
      opts,
    );
  }

  async cancelCustomerDisbursement(
    id: string,
    body: CancelCustomerDisbursementRequest,
    opts: IdempotencyOptions,
  ): Promise<CustomerDisbursement>;
  async cancelCustomerDisbursement(
    id: string,
    body: CancelCustomerDisbursementRequest,
    opts: RequestOptionsInput,
  ): Promise<CustomerDisbursement> {
    return this.request(
      "POST",
      `/customer-disbursements/${encodeURIComponent(id)}/cancel`,
      body,
      opts,
      true,
    );
  }

  async listCustomerDisbursements(
    query: { cursor?: string; limit?: number; status?: CustomerTransferStatus } = {},
    opts?: RequestOptions,
  ): Promise<CustomerDisbursementList> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined) params.set(key, String(value));
    return this.request(
      "GET",
      `/customer-disbursements${params.size ? `?${params}` : ""}`,
      undefined,
      opts,
    );
  }

  async createSubscription(
    body: CreateSubscriptionRequest,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async createSubscription(
    body: CreateSubscriptionRequest,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      "/subscriptions-v2",
      normalizeCreateSubscriptionRequest(body),
      opts,
      true,
    );
  }

  async getSubscription(subscriptionId: string, opts: RequestOptions = {}): Promise<Subscription> {
    return this.request<Subscription>(
      "GET",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}`,
      undefined,
      opts,
    );
  }

  async listSubscriptions(
    query: ListSubscriptionsQuery = {},
    opts: RequestOptions = {},
  ): Promise<SubscriptionList> {
    requireNonBlankFilter(query.external_id, "external_id");
    return this.request<SubscriptionList>(
      "GET",
      appendQuery("/subscriptions-v2", query),
      undefined,
      opts,
    );
  }

  /** Cancels at once, or at the end of the paid period with `cancel_at_period_end: true`. */
  async cancelSubscription(
    subscriptionId: string,
    body: CancelSubscriptionRequest = {},
    opts: RequestOptions = {},
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/cancel`,
      body,
      opts,
    );
  }

  /** Removes a cancellation scheduled for the end of the period. */
  async uncancelSubscription(
    subscriptionId: string,
    opts: RequestOptions = {},
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/uncancel`,
      undefined,
      opts,
    );
  }

  async pauseSubscription(
    subscriptionId: string,
    body: PauseSubscriptionRequest = {},
    opts: RequestOptions = {},
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/pause`,
      body,
      opts,
    );
  }

  async resumeSubscription(
    subscriptionId: string,
    opts: RequestOptions = {},
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/resume`,
      undefined,
      opts,
    );
  }

  /** Charges the customer, so the SDK requires the key that the API leaves optional. */
  async retrySubscriptionBilling(
    subscriptionId: string,
    opts: IdempotencyOptions,
  ): Promise<BillingCycle>;
  async retrySubscriptionBilling(
    subscriptionId: string,
    opts: RequestOptionsInput,
  ): Promise<BillingCycle> {
    return this.request<BillingCycle>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/retry`,
      undefined,
      opts,
      true,
    );
  }

  /** Stops automatic charges of the subscription while you collect a payment for it. */
  async createBillingHold(
    subscriptionId: string,
    body: CreateBillingHoldRequest,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async createBillingHold(
    subscriptionId: string,
    body: CreateBillingHoldRequest,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/billing-hold`,
      body,
      opts,
      true,
    );
  }

  /** Binds a created, not yet executed payment to the hold. */
  async bindBillingHoldPayment(
    subscriptionId: string,
    body: BindBillingHoldPaymentRequest,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async bindBillingHoldPayment(
    subscriptionId: string,
    body: BindBillingHoldPaymentRequest,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/billing-hold/payment`,
      body,
      opts,
      true,
    );
  }

  async releaseBillingHold(
    subscriptionId: string,
    holdId: string,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async releaseBillingHold(
    subscriptionId: string,
    holdId: string,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "DELETE",
      appendQuery(
        `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/billing-hold`,
        {
          hold_id: holdId,
        },
      ),
      undefined,
      opts,
      true,
    );
  }

  /** Pays the unpaid period of the subscription with a captured payment. */
  async paySubscription(
    subscriptionId: string,
    body: PaySubscriptionRequest,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async paySubscription(
    subscriptionId: string,
    body: PaySubscriptionRequest,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/pay`,
      body,
      opts,
      true,
    );
  }

  /** Changes the price and/or payment instrument now or from the next period. */
  async updateSubscriptionTerms(
    subscriptionId: string,
    body: UpdateSubscriptionTermsRequest,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async updateSubscriptionTerms(
    subscriptionId: string,
    body: UpdateSubscriptionTermsRequest,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "POST",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/update`,
      body,
      opts,
      true,
    );
  }

  async cancelPendingSubscriptionUpdate(
    subscriptionId: string,
    opts: IdempotencyOptions,
  ): Promise<Subscription>;
  async cancelPendingSubscriptionUpdate(
    subscriptionId: string,
    opts: RequestOptionsInput,
  ): Promise<Subscription> {
    return this.request<Subscription>(
      "DELETE",
      `/subscriptions-v2/${encodeURIComponent(subscriptionId)}/pending-update`,
      undefined,
      opts,
      true,
    );
  }

  async listSubscriptionBillingCycles(
    subscriptionId: string,
    query: ListBillingCyclesQuery = {},
    opts: RequestOptions = {},
  ): Promise<BillingCycleList> {
    return this.request<BillingCycleList>(
      "GET",
      appendQuery(`/subscriptions-v2/${encodeURIComponent(subscriptionId)}/billing-cycles`, query),
      undefined,
      opts,
    );
  }

  async listSavedCards(query: SavedCardsQuery, opts: RequestOptions = {}): Promise<SavedCardList> {
    requireCardOwner(query.customer_id, "customer_id");
    return this.request<SavedCardList>("GET", appendQuery("/cards", query), undefined, opts);
  }

  /** Revokes a saved-card or payout token bound to this customer. */
  async deleteSavedCard(
    cardTokenId: string,
    query: SavedCardsQuery,
    opts: RequestOptions = {},
  ): Promise<void> {
    requireCardOwner(query.customer_id, "customer_id");
    return this.request<void>(
      "DELETE",
      appendQuery(`/cards/${encodeURIComponent(cardTokenId)}`, query),
      undefined,
      opts,
    );
  }

  async listCustomerTransferCards(
    query: CustomerTransferCardsQuery,
    opts: RequestOptions = {},
  ): Promise<CustomerTransferCardList> {
    requireCardOwner(query.customer_reference, "customer_reference");
    return this.request<CustomerTransferCardList>(
      "GET",
      appendQuery("/customer-transfer-cards", query),
      undefined,
      opts,
    );
  }

  async getCustomerTransferCard(
    cardTokenId: string,
    query: CustomerTransferCardsQuery,
    opts: RequestOptions = {},
  ): Promise<CustomerTransferCard> {
    requireCardOwner(query.customer_reference, "customer_reference");
    return this.request<CustomerTransferCard>(
      "GET",
      appendQuery(`/customer-transfer-cards/${encodeURIComponent(cardTokenId)}`, query),
      undefined,
      opts,
    );
  }

  /**
   * Creates a 30-minute browser card setup for a payout recipient. The merchant page then calls
   * `elements.tokenizeRecipientCard(card_setup_id)`; confirm the card through the
   * `customer_transfer_card_setup.completed` webhook or {@link getCustomerTransferCardSetup}.
   */
  async createCustomerTransferCardSetup(
    body: CreateCustomerTransferCardSetupRequest,
    opts: IdempotencyOptions,
  ): Promise<CustomerTransferCardSetup> {
    return this.request(
      "POST",
      "/customer-transfer-card-setups",
      { customer_reference: body.customer_reference, allowed_origin: body.allowed_origin },
      opts,
      true,
    );
  }

  async getCustomerTransferCardSetup(
    cardSetupId: string,
    opts: RequestOptions = {},
  ): Promise<CustomerTransferCardSetup> {
    if (typeof cardSetupId !== "string" || cardSetupId.trim() === "") {
      throw new ArcPayError({
        type: "validation_error",
        code: "invalid_request",
        message: "card_setup_id must be a non-empty string",
        param: "card_setup_id",
        retryable: false,
      });
    }
    return this.request(
      "GET",
      `/customer-transfer-card-setups/${encodeURIComponent(cardSetupId)}`,
      undefined,
      opts,
    );
  }

  /**
   * Issues a ticket for the server PAN path: POST `{pan}` to `card_entry_url` from the merchant
   * backend with the `X-Card-Entry-Ticket` header. No card data passes through this call.
   */
  async createCustomerDisbursementCardEntryTicket(
    body: CreateCustomerDisbursementCardEntryTicketRequest = {},
    opts: RequestOptions = {},
  ): Promise<CustomerDisbursementCardEntryTicket> {
    return this.request(
      "POST",
      "/customer-disbursements/card-entry-ticket",
      body.customer_reference === undefined ? {} : { customer_reference: body.customer_reference },
      opts,
    );
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body: unknown,
    opts: RequestOptionsInput = undefined,
    requireIdempotency = false,
  ): Promise<T> {
    const requestOpts = normalizeRequestOptions(opts);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.secretKey}`,
      "X-Arc-Pay-API-Version": API_VERSION,
      "Content-Type": "application/json",
      "User-Agent": `ArcPay-JS/${SERVER_SDK_VERSION}`,
    };
    if (requireIdempotency) {
      headers["Idempotency-Key"] = requireIdempotencyKey(requestOpts);
    } else if (requestOpts.idempotencyKey !== undefined) {
      headers["Idempotency-Key"] = requireIdempotencyKey(requestOpts);
    }

    const url = `${this.apiBase}${path}`;
    const bodyText = body === undefined ? undefined : JSON.stringify(body);
    const safeToRetry = method === "GET" || headers["Idempotency-Key"] !== undefined;
    let attempt = 0;

    for (;;) {
      attempt += 1;
      const timeoutMs = normalizePositiveMs(
        requestOpts.timeoutMs,
        this.timeoutMs,
        "invalid_timeout_options",
        "timeoutMs must be a positive finite number",
      );
      const timeoutController = new AbortController();
      const timeout = setTimeout(() => timeoutController.abort(), timeoutMs);
      const signal = requestOpts.signal
        ? AbortSignal.any([requestOpts.signal, timeoutController.signal])
        : timeoutController.signal;

      let error: ArcPayError | undefined;
      try {
        const res = await this.fetchImpl(url, {
          method,
          headers,
          body: bodyText,
          signal,
        });
        clearTimeout(timeout);
        if (res.ok) return parseSuccessResponse<T>(res);
        error = await parseErrorResponse(res);
      } catch (err) {
        clearTimeout(timeout);
        const timedOut = timeoutController.signal.aborted && !requestOpts.signal?.aborted;
        error = new ArcPayError({
          type: timedOut ? "api_error" : "network_error",
          code: timedOut ? "request_timeout" : undefined,
          message: timedOut
            ? `Request timed out after ${timeoutMs}ms`
            : err instanceof Error
              ? err.message
              : "Network request failed",
          retryable: timedOut ? true : !requestOpts.signal?.aborted,
        });
      }

      if (!safeToRetry || !error.retryable || attempt > this.maxNetworkRetries) {
        throw error;
      }
      await sleep(resolveRetryDelayMs(this.retryDelayMs, attempt, error), requestOpts.signal);
    }
  }
}

export const createArcPayClient = (options: ArcPayClientOptions): ArcPayClient =>
  new ArcPayClient(options);
