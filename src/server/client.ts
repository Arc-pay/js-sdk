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
import { ArcPayError } from "../core/errors";
import type {
  AvailablePaymentMethod,
  CancelPaymentRequest,
  CaptureRequest,
  ChargeSavedCardRequest,
  CheckoutSession,
  CheckoutSessionDetails,
  CompleteThreeDSMethodRequest,
  CreateCheckoutSessionRequest,
  CreateCardSetupRequest,
  CreateLinkRequest,
  CreatePaymentRequest,
  CreateRefundRequest,
  ExecutePaymentResponse,
  Link,
  ListAvailablePaymentMethodsQuery,
  ListPaymentsQuery,
  Payment,
  PaymentMethodsSummary,
  PaymentList,
  Refund,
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
import {
  normalizeRequestOptions,
  requireIdempotencyKey,
  type ExecutePaymentInput,
  normalizeExecutePaymentRequest,
  normalizeAmountRequest,
  normalizeCaptureRequest,
  normalizeCreateRefundRequest,
  normalizeCreateLinkRequest,
  normalizeCreateSubscriptionRequest,
  requireNonBlankFilter,
  requireCardOwner,
  appendQuery,
  normalizePositiveMs,
  normalizeMaxRetries,
} from "./requests";
import { pollPayment } from "./polling";
import {
  isBrowserRuntime,
  throwServerSDKBrowserError,
  validateSecretKey,
  normalizeBase,
  type ArcPayClientOptions,
  type IdempotencyOptions,
  type RequestOptions,
  type RequestOptionsInput,
} from "./config";
import { sleep, resolveRetryDelayMs, parseSuccessResponse, sendAttempt } from "./transport";
export type * from "./customer-transfers";
export type * from "./types";
export type { ArcPayClientOptions, IdempotencyOptions, RequestOptions } from "./config";

const DEFAULT_API_BASE = "https://api.arcpay.space/v1";
const API_VERSION = "2026-05-06";
const SERVER_SDK_VERSION = "0.4.0";
const DEFAULT_TIMEOUT_MS = 30_000;
// Cancel waits for the bank before answering.
const CANCEL_MIN_TIMEOUT_MS = 60_000;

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
    return this.request<Payment>("POST", "/payments", normalizeAmountRequest(body), opts, true);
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
    return pollPayment(() => this.getPayment(paymentId, { signal: opts.signal }), opts);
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
      {
        ...requestOpts,
        timeoutMs: requestOpts.timeoutMs ?? Math.max(this.timeoutMs, CANCEL_MIN_TIMEOUT_MS),
      },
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
    for (const [key, value] of Object.entries<string | number | undefined>(query))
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
      appendQuery(`/subscriptions-v2/${encodeURIComponent(subscriptionId)}/billing-hold`, {
        hold_id: holdId,
      }),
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
    return this.request(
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
      const outcome = await sendAttempt(
        (signal) => this.fetchImpl(url, { method, headers, body: bodyText, signal }),
        timeoutMs,
        requestOpts.signal,
      );
      if ("response" in outcome) return parseSuccessResponse<T>(outcome.response);
      const { error } = outcome;

      if (!safeToRetry || !error.retryable || attempt > this.maxNetworkRetries) {
        throw error;
      }
      await sleep(resolveRetryDelayMs(this.retryDelayMs, attempt, error), requestOpts.signal);
    }
  }
}

export const createArcPayClient = (options: ArcPayClientOptions): ArcPayClient =>
  new ArcPayClient(options);
