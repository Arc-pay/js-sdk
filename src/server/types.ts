/** Currencies with built-in autocomplete. Any ISO 4217 code is accepted, see {@link Currency}. */
export type KnownCurrency = "RUB" | "KZT" | "UZS" | "USD" | "EUR" | "TRY";

/**
 * ISO 4217 alphabetic currency code, for example "RUB", "JPY" or "KWD". Every
 * ISO 4217 currency is accepted; the amount is an integer in the currency's
 * minor unit (JPY has none, RUB two decimals, KWD three). Whether a payment
 * flow processes a currency is merchant configuration, not part of the type.
 */
export type Currency = KnownCurrency | (string & {});

/** Built-in payment methods with autocomplete. The set is open, see {@link PaymentMethod}. */
export type KnownPaymentMethod =
  | "bank_card"
  | "sbp"
  | "sberpay"
  | "tpay"
  | "alfapay"
  | "dolyami"
  | "mirpay"
  | "apple_pay"
  | "google_pay";

/**
 * Payment method code: 2-64 lowercase letters, digits and `_`, starting with a
 * letter. The nine built-in methods are listed in {@link KnownPaymentMethod};
 * payment providers add more (for example "pix" or "airtel_gh") and new codes
 * can appear without an API version change, so code that reads a method from a
 * response or webhook must tolerate unknown values. Send only a method returned
 * by `listAvailablePaymentMethods()` for the same key environment.
 */
export type PaymentMethod = KnownPaymentMethod | (string & {});

export type CaptureMode = "one_stage" | "two_stage";
export type Locale =
  | "ru"
  | "en"
  | "kk"
  | "uz"
  | "az"
  | "ky"
  | "tg"
  | "hy"
  | "ka"
  | "tr"
  | "es"
  | "pt"
  | "de"
  | "fr"
  | "zh"
  | "ar";

export type PaymentStatus =
  | "created"
  | "pending"
  | "pending_3ds"
  | "authorized"
  | "captured"
  | "settled"
  | "voided"
  | "expired"
  | "refunded"
  | "chargeback"
  | "declined"
  | "failed"
  | "timeout";

export type PaymentOperationType =
  "execute" | "saved_card_charge" | "three_ds" | "capture" | "void" | "refund";
export type PaymentOperationStatus = "in_flight" | "succeeded" | "failed" | "unknown";

export interface PaymentOperationSummary {
  operation_type: PaymentOperationType;
  status: PaymentOperationStatus;
  amount: number;
  currency: Currency;
  operation_ref_id?: string;
  bank_operation_id?: string;
  bank_rrn?: string;
  bank_internal_ref?: string;
  bank_auth_code?: string;
  error_code?: string;
  error_message?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}

export interface PaymentPreparationError {
  code: string;
  message: string;
  stage: string;
  retryable: boolean;
  occurred_at: string;
  min_amount?: number;
  max_amount?: number;
  currency: Currency;
}

export type TerminalPaymentStatus =
  | "authorized"
  | "captured"
  | "settled"
  | "voided"
  | "expired"
  | "refunded"
  | "chargeback"
  | "declined"
  | "failed";

/** Payee details of a pending bank transfer. Show them to the payer; do not log them. */
export interface PaymentBankTransferInstructions {
  account_number: string;
  account_name?: string;
  bank_name?: string;
  /** Amount to transfer in minor units of `currency`, with `amount_exponent`. */
  amount?: number;
  amount_exponent?: number;
  /** The provider's own text of the amount. */
  amount_display?: string;
  currency?: string;
  /** RFC 3339 deadline of the transfer; absent when the provider gave none. */
  expires_at?: string;
}

/** A payment QR code: one of `qr_url`, `image_base64` (with `content_type`) or `raw_data` is present. */
export interface PaymentQRInstructions {
  qr_url?: string;
  image_base64?: string;
  content_type?: string;
  raw_data?: string;
  /** Text the payer may paste into a banking app instead of scanning. */
  copy_code?: string;
  expires_at?: string;
}

/** Where the payer sends the crypto asset of a `crypto` payment. Send exactly the quoted `payer_asset.payer_amount` on that network. */
export interface PaymentCryptoTransferInstructions {
  /** Deposit address on the network of the payer asset. */
  address: string;
  /** Memo or destination tag when the network needs one; send it with the transfer. */
  tag?: string;
  /** Payment URI (for example a wallet deep link) when the provider gave one. */
  payment_uri?: string;
  /** RFC 3339 deadline of the transfer; absent when the provider gave none. */
  expires_at?: string;
}

/**
 * The token and network the payer pays with in a `crypto` payment. Descriptive only: it is not
 * money in Arc Pay and is never added to an amount. `payer_amount` and `rate` are the provider's
 * quote as decimal strings for display: do not parse them into minor units.
 */
export interface PaymentPayerAsset {
  /** Token code, for example `USDT`. */
  code: string;
  /** Network of the token, for example `tron`; absent when none was chosen. */
  network?: string;
  /** Amount the payer pays as the provider quoted it; absent until quoted. */
  payer_amount?: string;
  /** Tokens per 1 unit of the order currency; display only; absent when none was quoted. */
  rate?: string;
}

/** `payer_asset` of a create-payment request: accepted only for `payment_method` `crypto`. */
export interface PayerAssetRequest {
  /** Token code, for example `USDT`. */
  code: string;
  /** Network of the token, for example `tron`. Omit when the terminal has one network for the token. */
  network?: string;
}

export interface PaymentPendingAction {
  /**
   * `redirect`, `phone_push`, `bank_transfer`, `qr`, `crypto_transfer`, or the wallet action name
   * of the method (`deeplink`, `sdk`); unknown values can appear later (wait for the webhook).
   */
  type: string;
  /** Secret payer link of a `redirect` action: give it to the payer only, never log it. */
  redirect_url?: string;
  provider?: string;
  hint?: string;
  /** Present for a `bank_transfer` action. */
  bank_transfer?: PaymentBankTransferInstructions;
  /** Present for a `qr` action. */
  qr?: PaymentQRInstructions;
  /** Present for a `crypto_transfer` action; read it together with the payment's `payer_asset`. */
  crypto_transfer?: PaymentCryptoTransferInstructions;
}

export interface PaymentWarning {
  /** `callback_url_not_approved`: webhooks to this host will not be delivered until it is approved. Ignore unknown codes. */
  code: "callback_url_not_approved" | (string & {});
  /** Request field the warning is about, for example `callback_url`. */
  field?: string;
  message: string;
}

export interface Payment {
  id: string;
  amount: number;
  authorized_amount?: number;
  captured_amount?: number;
  refunded_amount?: number;
  currency: Currency;
  payment_method: PaymentMethod;
  status: PaymentStatus;
  external_id?: string;
  description?: string;
  bank_payment_id?: string;
  bank_code?: string;
  bank_order_id?: string;
  bank_terminal_id?: string;
  bank_rrn?: string;
  bank_internal_ref?: string;
  bank_auth_code?: string;
  card_token_id?: string;
  decline_code?: string;
  card_mask?: string;
  card_scheme?: string;
  /** Issuer country (ISO 3166-1 alpha-2) of a card payment; absent when unknown. */
  issuer_country?: string;
  /** Card funding type; absent when unknown. Ignore values you do not know. */
  card_type?: "debit" | "credit" | "prepaid" | (string & {});
  /** Browser action still open for a non-terminal payment. */
  next_action?: PaymentNextAction;
  /** Payer country (ISO 3166-1 alpha-2, upper case) as sent by the merchant or chosen by the payer. Absent when unknown. */
  payer_country?: string;
  redirect_url?: string;
  /**
   * Read-only and informational: a payment page hosted by the bank for the unpaid order, present
   * only when the bank returned one while the payment was executed. Never present for direct card
   * payments and never a 3-D Secure page. A visit to it is not proof of payment.
   */
  bank_page_url?: string;
  capture_mode?: CaptureMode;
  preparation_error?: PaymentPreparationError;
  /**
   * The payer step still open for a pending payment (payer link or phone prompt); recovers the
   * payer link when the execute response was lost. Absent once the payment is final or canceled.
   */
  pending_action?: PaymentPendingAction;
  /** The token and network of a `crypto` payment; absent when the payer pays in the order currency. */
  payer_asset?: PaymentPayerAsset;
  /**
   * While the payment waits for the result of its execution (`pending`, `pending_3ds`): the time
   * after which Arc Pay moves it to `timeout` if no final result has arrived. It stays on a payment
   * that reached `timeout` this way. Do not assume a fixed duration. At that moment Arc Pay asks the
   * provider for the result first, so the payment can stay `pending` for some time after
   * `expires_at` while the provider cannot be reached. `timeout` is not final and does not
   * authorize a new charge; a later provider result is still applied. Absent or `null` for a
   * `created` payment, for any other status and for payments executed before this field existed.
   */
  expires_at?: string | null;
  /** Present on the cancel response and single-payment reads, not on lists. */
  cancellation?: PaymentCancellation;
  /**
   * Present together with `cancellation`. Create another payment for the same
   * order only when this is `true`.
   */
  new_attempt_allowed?: boolean;
  /**
   * Non-fatal notes about the request, returned only by create. The payment is created
   * regardless; absence of a warning does not prove the request is fine.
   */
  warnings?: PaymentWarning[];
  created_at: string;
  updated_at: string;
  metadata?: Record<string, string>;
  operations: PaymentOperationSummary[];
}

export interface PaymentList {
  payments: Payment[];
  total: number;
  next_cursor?: string;
  page_size: number;
}

/**
 * VAT rate code. The listed values have autocomplete; the set is open (for example a calculated
 * rate). A code the routed bank cannot encode leaves the receipt out.
 */
export type FiscalVatRate =
  | "no_vat"
  | "vat0"
  | "vat5"
  | "vat7"
  | "vat10"
  | "vat20"
  | "vat22"
  | "vat110"
  | "vat120"
  | "vat122"
  | (string & {});

/** Receipt line of a payment, charge or checkout session. Every field is optional: the bank decides what it needs. */
export interface FiscalItem {
  name?: string;
  quantity?: string;
  /** Price per unit in minor units, zero or more. */
  unit_price?: number;
  vat_rate?: FiscalVatRate;
  payment_object?: string;
  payment_method?: string;
  measure?: string;
  item_code?: string;
}

/** `auto` (default) uses bank-native split when the terminal supports it, else platform split. */
export type SplitExecutionMode = "auto" | "platform" | "bank_native";

export interface SplitRule {
  recipient_id: string;
  type: "percent" | "fixed" | "remainder";
  /** Basis points for `percent`, minor units for `fixed`, zero for `remainder`. */
  value?: number;
}

export interface CreatePaymentRequest {
  amount: number;
  currency: Currency;
  payment_method: PaymentMethod;
  external_id: string;
  capture_mode: CaptureMode;
  customer_id?: string;
  /** Saves the buyer's card or SBP mandate with this payment. Requires `customer_id` and `bank_card` or `sbp`. */
  save_card?: boolean;
  description?: string;
  success_url?: string;
  fail_url?: string;
  return_url?: string;
  callback_url?: string;
  customer_email?: string;
  customer_phone?: string;
  /**
   * Payer country, ISO 3166-1 alpha-2 in upper case (for example `GH`). Send it when
   * known: country-restricted payment methods are routed only for an allowed country.
   */
  payer_country?: string;
  /**
   * The crypto token and network the payer pays with. Accepted only for `payment_method` `crypto`
   * (any other method is refused with `invalid_request`). Descriptive: `currency` stays the fiat
   * order currency.
   */
  payer_asset?: PayerAssetRequest;
  merchant_inn?: string;
  metadata?: Record<string, string>;
  fiscal_items?: FiscalItem[];
  split_execution_mode?: SplitExecutionMode;
  /** Reusable split template. Mutually exclusive with `split_rules`. */
  split_template_id?: string;
  /** One-off split rules, at most 50. Mutually exclusive with `split_template_id`. */
  split_rules?: SplitRule[];
}

export interface CreateCardSetupRequest {
  currency: Currency;
  customer_id: string;
  external_id?: string;
  success_url: string;
  fail_url: string;
  callback_url?: string;
  metadata?: Record<string, string>;
}

export interface CaptureRequest {
  amount?: number;
}

export type PaymentCancellationReason =
  | "requested_by_customer"
  | "abandoned"
  | "switch_payment_method"
  | "duplicate"
  | "other";

export interface CancelPaymentRequest {
  reason?: PaymentCancellationReason;
}

/** The merchant cancellation of a payment. */
export interface PaymentCancellation {
  /** `pending`: the payer may still be charged. */
  state: "pending" | "succeeded" | "failed";
  reason?: PaymentCancellationReason;
  /** How a succeeded cancellation was proven. */
  mechanism?: "local" | "void" | "bank_decline" | "bank_final";
  /** Why a cancellation failed, e.g. `already_paid`. Tolerate unknown codes. */
  outcome_code?: string;
  requested_at: string;
  resolved_at: string | null;
}

export interface VoidRequest {
  reason?: string;
}

export interface CreateRefundRequest {
  amount: number;
  reason?: string;
}

export interface Refund {
  id: string;
  payment_id: string;
  amount: number;
  currency: Currency;
  status: "pending" | "succeeded" | "failed";
  reason?: string;
  created_at: string;
}

export type WalletInteractionAction = "redirect" | "deeplink" | "qr" | "sdk" | "phone_push";
export type WalletInteractionSurface = "merchant_web" | "merchant_app" | "native_app";

/**
 * Optional for `executePayment()`: whether a route needs one is the server's decision. An absent
 * field takes the server default (`provider` = `payment_method`, `surface: "merchant_web"`,
 * `action: "redirect"`); a sent `provider` must match `payment_method`. A provider wallet method
 * whose route needs a merchant choice is refused with `invalid_request` when the object or a field
 * it needs is missing.
 */
export interface WalletInteraction {
  provider?: PaymentMethod;
  surface?: WalletInteractionSurface;
  action?: WalletInteractionAction;
  back_url?: string;
  app_deep_link?: string;
  phone?: string;
  /**
   * The payer's input for a method that takes it, for example
   * `{ phone_number: "+233000000000" }` for mobile money. The fields a method needs
   * are listed in `payer_input` of `listAvailablePaymentMethods()`. Use with
   * `action: "phone_push"`: the payer approves the payment on their phone, the
   * response is `pending` with a `phone_push` `wallet_action` and no URL, and the
   * final status comes by webhook or `getPayment()`. Personal data: do not log it.
   */
  payment_method_data?: Record<string, string>;
}

/**
 * `action` of a returned wallet action: the interaction names plus `bank_transfer` (pay by
 * transfer: render `params`) and `crypto_transfer` (send the payer asset to `params.address`). Open union: unknown values can appear later, render `params`/`url`
 * if present and otherwise wait for the webhook.
 */
export type WalletActionType = WalletInteractionAction | "bank_transfer" | "crypto_transfer" | (string & {});

export interface WalletAction {
  provider: PaymentMethod;
  action: WalletActionType;
  sdk?: string;
  url?: string;
  qr_url?: string;
  /** Arc Pay payment page for the same SBP payment, with a bank list. */
  hosted_url?: string;
  qr_image_base64?: string;
  qr_content_type?: "image/png" | "image/svg+xml";
  bank_invoice_id?: string;
  back_url?: string;
  params?: Record<string, string>;
}

/**
 * Browser data for EMV 3DS 2.x. Every field is optional: Arc Pay fills defaults
 * and normalizes the values server-side (accept_header, language, screen size,
 * color_depth, timezone_offset_minutes, user_agent from the request header,
 * window_size). `collectBrowserInfo()` still gathers the real browser values,
 * which gives the issuer the best frictionless decision.
 */
export interface CardBrowserInfo {
  accept_header?: string;
  language?: string;
  screen_width?: number;
  screen_height?: number;
  color_depth?: 1 | 4 | 8 | 15 | 16 | 24 | 32 | 48;
  timezone_offset_minutes?: number;
  java_enabled?: boolean;
  user_agent?: string;
  window_size?: "01" | "02" | "03" | "04" | "05";
}

/** Cardholder billing address for card payment methods whose provider needs it. */
export interface CardBillingAddress {
  /** Street and house. */
  line1: string;
  city: string;
  /** State or region. */
  state?: string;
  post_code: string;
  /** ISO 3166-1 alpha-2 country code, upper case. */
  country: string;
}

/**
 * Card execution with `bank_card`. Provider card routes are routes of `bank_card`, not separate
 * methods. Tokenize the card with a card-entry ticket and pass `card_token_id`; never
 * `wallet_interaction`. A provider card route can answer `pending` with `redirect_url`.
 */
export interface CardExecutePaymentRequest {
  payment_method: "bank_card";
  card_token_id: string;
  browser_info?: CardBrowserInfo;
  /** Payer country (upper-case ISO alpha-2); replaces the payment's own value. */
  payer_country?: string;
  /**
   * Cardholder full name, for a provider card route that requires it (a missing value is refused
   * with `payment_missing_buyer_field`). Not accepted for other methods.
   */
  customer_name?: string;
  /** Buyer phone in international format; overrides the payment's `customer_phone`. Provider card routes only. */
  customer_phone?: string;
  /** Cardholder billing address, for a provider card route that requires it. */
  billing?: CardBillingAddress;
  wallet_interaction?: never;
  wallet_token_id?: never;
}

/** Wallet or APM execution (`sbp`, `sberpay`, provider methods such as `airtel_gh`). */
export interface WalletExecutePaymentRequest {
  payment_method: Exclude<PaymentMethod, "bank_card">;
  /** Optional: omit it when the method's route needs no merchant choice (see {@link WalletInteraction}). */
  wallet_interaction?: WalletInteraction;
  /** Payer country (upper-case ISO alpha-2); replaces the payment's own value. */
  payer_country?: string;
  card_token_id?: never;
  wallet_token_id?: never;
}

/** Apple Pay and Google Pay: one method each. A wallet token is optional for them. */
export type WalletTokenPaymentMethod = "apple_pay" | "google_pay";

/**
 * Apple Pay / Google Pay execution. The payer authorizes in the wallet in the browser, the
 * encrypted token goes to card-entry with `submitWalletToken()`, and only the opaque
 * `wallet_token_id` it returns is sent here (the `wallet_token` route). Without a token the
 * payment asks for the provider's payment page (`redirect` interaction: `redirect_url`), and is
 * refused with `wallet_token_required` when the merchant has no such route. Never `card_token_id`
 * or `wallet_interaction`. The token is single-use and short-lived (`wallet_token_invalid`, `wallet_token_expired`);
 * a merchant without wallet keys gets `wallet_not_configured`.
 */
export interface WalletTokenExecutePaymentRequest {
  payment_method: WalletTokenPaymentMethod;
  /** `wallet_token_id` of `submitWalletToken()`; omit it for the provider payment page. */
  wallet_token_id?: string;
  /** Payer country (upper-case ISO alpha-2); replaces the payment's own value. */
  payer_country?: string;
  /** Cardholder name from the payment sheet: the bank requires it for a wallet payment. */
  customer_name?: string;
  card_token_id?: never;
  wallet_interaction?: never;
}

export type ExecutePaymentRequest =
  | CardExecutePaymentRequest
  | WalletExecutePaymentRequest
  | WalletTokenExecutePaymentRequest;

/**
 * `bank_card` execution when the route may be a provider-hosted page. `card_token_id` is optional:
 * send it when discovery says the route is `card_entry`, omit it (no card data at all) for a
 * provider page, which answers `pending` with `redirect_url`. The buyer fields are optional and
 * required only when the resolved route needs them (`payment_missing_buyer_field`). A missing
 * token on a route that needs card entry is refused with `missing_card_token_id`.
 *
 * Kept outside {@link ExecutePaymentRequest} so code that narrows that union on `card_token_id`
 * keeps compiling; `executePayment()` accepts both.
 */
export interface BankCardRouteExecutePaymentRequest {
  payment_method: "bank_card";
  /** Only for a `card_entry` route (from a card-entry ticket); omit for a provider page. */
  card_token_id?: string;
  browser_info?: CardBrowserInfo;
  /** Payer country (upper-case ISO alpha-2); replaces the payment's own value. */
  payer_country?: string;
  customer_name?: string;
  customer_phone?: string;
  billing?: CardBillingAddress;
  wallet_interaction?: never;
  wallet_token_id?: never;
}

export interface ExecutePaymentResponse {
  payment_id: string;
  /** The method executed (same code as on the payment). */
  payment_method?: PaymentMethod;
  status: "authorized" | "captured" | "pending" | "pending_3ds" | "failed" | "declined" | "timeout";
  authorized_amount?: number;
  liability_shifted?: boolean;
  card_token_id?: string;
  /**
   * Provider-hosted page to send the buyer's browser to (a provider-page method executed with
   * `wallet_interaction.action: "redirect"`). Same address as `wallet_action.url`; use it as
   * returned and only for this payment. A visit to it is not proof of payment.
   */
  redirect_url?: string;
  /**
   * Read-only and informational: a payment page hosted by the bank for this still unpaid order,
   * present only when the bank returned one with this result (for example some SBP and SberPay
   * orders). Never present for direct card payments and never a 3-D Secure page. The buyer is not
   * expected to be redirected to it: follow `wallet_action`, `redirect_url` and `next_action`.
   */
  bank_page_url?: string;
  wallet_action?: WalletAction;
  next_action?: PaymentNextAction;
  decline_code?: string;
  decline_message?: string;
}

export interface PaymentNextAction {
  type: "three_ds_method" | "three_ds_challenge";
  three_ds: {
    version: "1" | "2";
    phase: "method" | "challenge";
    three_ds_server_trans_id?: string;
    completion_endpoint?: string;
    submit: {
      method: "POST";
      url: string;
      target: "hidden_iframe" | "browser";
      fields: { name: string; value: string }[];
    };
  };
}

export interface ChargeSavedCardRequest {
  /** Buyer browser data for 3-D Secure when the buyer is present. */
  browser_info?: CardBrowserInfo;
  amount: number;
  currency: Currency;
  card_token_id: string;
  customer_id: string;
  /**
   * `one_stage` (default) debits at once. `two_stage` only holds the amount:
   * the payment is `authorized` until `capture` or `void`; an uncaptured hold is
   * voided by Arc Pay 72 hours after authorization.
   */
  capture_mode?: CaptureMode;
  external_id?: string;
  description?: string;
  metadata?: Record<string, string>;
  customer_email?: string;
  customer_phone?: string;
  merchant_inn?: string;
  /** Merchant-initiated stored-credential reason. Omit for unscheduled COF. */
  stored_credential_reason?: "unscheduled_cof" | "recurring";
  /** Required when `stored_credential_reason` is `recurring` (minimum 1). */
  recurring_frequency_days?: number;
  /** Optional recurring authorization expiry date, `YYYYMMDD`. */
  recurring_expiry?: string;
  fiscal_items?: FiscalItem[];
}

export interface CompleteThreeDSMethodRequest {
  completion_indicator: "Y" | "N" | "U";
  three_ds_server_trans_id: string;
  browser_info?: CardBrowserInfo;
}

export interface WaitForPaymentOptions {
  intervalMs?: number;
  timeoutMs?: number;
  terminalStatuses?: readonly TerminalPaymentStatus[];
  signal?: AbortSignal;
}

export type WaitForPaymentTerminalResult =
  | {
      status: "terminal";
      payment: Payment;
      payment_status: TerminalPaymentStatus;
      attempts: number;
      elapsed_ms: number;
    }
  | {
      status: "non_terminal";
      payment: Payment;
      payment_status: PaymentStatus;
      attempts: number;
      elapsed_ms: number;
      reason: "timeout";
    };

export interface AmountLimit {
  currency: Currency;
  /** Smallest accepted amount; absent when there is no minimum. */
  min_amount?: number;
  /** Largest accepted amount; absent when there is no maximum. */
  max_amount?: number;
  /** The amount must be a multiple of this step; absent when there is none. */
  amount_step?: number;
}

/**
 * Route support of a capability behind a method: `all` routes, `some` routes or `none`.
 * Open union: treat an unknown value as absent.
 */
export type CapabilitySupport = "all" | "some" | "none" | (string & {});

/** How the payer completes the payment. Open union: treat an unknown value as absent. */
export type MethodInteraction =
  | "card_entry"
  | "redirect"
  | "payer_input"
  | "instructions"
  | "qr_code"
  | "app_redirect"
  | "wallet_token"
  | (string & {});

/** Buyer field a route can require. Open union: treat an unknown value as absent. */
export type PayerFieldName =
  | "customer_email"
  | "customer_name"
  | "customer_phone"
  | "billing.line1"
  | "billing.city"
  | "billing.post_code"
  | "billing.country"
  | (string & {});

/** 3-D Secure rendering for `card_entry`. Open union: treat an unknown value as absent. */
export type MethodThreeDS = "embedded" | "redirect" | (string & {});

/** Whether the payment needs a `return_url`. Open union: treat an unknown value as absent. */
export type ReturnUrlPolicy = "required" | "optional" | "unsupported" | (string & {});

/**
 * What the routes behind a method can do. Every field is optional and omitted when
 * unknown (absent is not `none`). A discovery hint: the request is still validated when it is
 * created, refunded or captured. Aggregates cover the routes matching the discovery filters.
 */
export interface MethodCapabilities {
  /** Refunds of a captured payment. `none` is refused with `refund_not_supported`. */
  refund?: CapabilitySupport;
  /** Refund for less than the remainder. `none` is refused with `partial_refund_not_supported`. */
  partial_refund?: CapabilitySupport;
  /** `capture_mode` `two_stage`. `none` is refused with `payment_not_routable`, cause `two_stage_not_supported`. */
  two_stage?: CapabilitySupport;
  /** Capture for less than authorized. `none` is refused with `partial_capture_not_supported`. */
  partial_capture?: CapabilitySupport;
  /** The card can be saved during the payment. */
  save_card?: CapabilitySupport;
  /** A saved card can be charged later without the payer. */
  saved_card_charge?: CapabilitySupport;
  interaction?: MethodInteraction;
  /**
   * Every distinct interaction of the routes matching the discovery filters (`bank_card` can be
   * `card_entry` on one route and `redirect` on another). Narrow `currency`/`payer_country` to get
   * the one the payment will use. Unknown values: treat as absent.
   */
  interactions?: MethodInteraction[];
  /**
   * Whether the buyer fields in `required_payer_fields` are required: `all`, `some` or `none` of the
   * matching routes. With `some`, send them; routes that do not need them ignore them.
   */
  payer_fields?: CapabilitySupport;
  /** Buyer fields at least one matching route requires. Read together with `payer_fields`. */
  required_payer_fields?: PayerFieldName[];
  three_ds?: MethodThreeDS;
  return_url_policy?: ReturnUrlPolicy;
}

export interface AvailablePaymentMethod {
  method: PaymentMethod;
  display_name: string;
  is_active: boolean;
  unavailable_reason?: string;
  icon_url?: string;
  /**
   * Currencies this method can be paid in right now (sorted). Computed from the routes that can run
   * at this moment, not a merchant setting; `[]` when `is_active` is `false`. A payment in a
   * currency outside the list is refused with `currency_not_allowed`. It is the payment currency:
   * there is no conversion and no currency pair. Absent only on an older API.
   */
  supported_currencies?: Currency[];
  /** Payer-country coverage per supported currency. */
  currency_coverage?: Array<{
    currency: Currency;
    supported_countries: string[];
    any_country: boolean;
  }>;
  /**
   * Payer countries (ISO 3166-1 alpha-2, upper case, sorted) served by the country-restricted
   * routes of this method. Read it together with `any_country`.
   */
  supported_countries?: string[];
  /**
   * `true` when a route of this method has no payer-country restriction. `false` with a non-empty
   * `supported_countries` means only those countries are served. Both absent: coverage unknown.
   */
  any_country?: boolean;
  /** What the payer enters for a method the payer approves on their own device. */
  payer_input?: PayerInput;
  /**
   * Amount limits per currency in minor units; `[]` for a method without published limits. An
   * amount outside them is refused with `payment_not_routable` at create, checkout-session create
   * and execute. Absent on an older API version.
   */
  amount_limits?: AmountLimit[];
  /** @deprecated Never populated; use `amount_limits`. */
  min_amount?: number;
  /** @deprecated Never populated; use `amount_limits`. */
  max_amount?: number;
  sandbox_requirements?: string;
  /** Present for a card method paid through Hosted Fields (token + buyer fields). */
  card_entry?: CardEntry;
  /** What the routes behind this method can do; absent when the API has no capability data. */
  capabilities?: MethodCapabilities;
}

export type CardEntryBuyerField =
  | "customer_email"
  | "customer_name"
  | "customer_phone"
  | "billing.line1"
  | "billing.city"
  | "billing.post_code"
  | "billing.country";

export interface CardEntry {
  /** Buyer data the method needs; a missing one is refused with `payment_missing_buyer_field`. */
  required_buyer_fields: CardEntryBuyerField[];
}

export interface PayerInputField {
  /** The key to send in `wallet_interaction.payment_method_data`. */
  name: string;
  type: "phone" | "text";
  required: boolean;
  label?: string;
  pattern?: string;
  min_length?: number;
  max_length?: number;
  example?: string;
}

export interface PayerInput {
  /** `direct`: the payer enters the fields on your page and approves on their device. */
  customer_action: "direct";
  fields: PayerInputField[];
}

/** Receipt line of a payment link or subscription. Every field is optional: the bank decides what it needs. */
export interface ReceiptItem {
  name?: string;
  quantity?: string;
  unit_price?: number;
  /** VAT rate in percent. Absent means 0. */
  vat_rate?: number;
  payment_object?: string;
  payment_method?: string;
  measure?: string;
  item_code?: string;
}

export interface CreateLinkRequest {
  link_type: "one_time" | "reusable" | "invoice" | "recurring";
  /**
   * Minor units. `0` lets the buyer of a `one_time` or `reusable` link enter the amount; an
   * `invoice` link takes it from `items`. A `recurring` link and an `invoice` link without items
   * need a positive amount.
   */
  amount: number;
  currency: Currency;
  description?: string;
  environment?: "live" | "sandbox";
  max_uses?: number;
  expires_at?: string;
  customer_name?: string;
  customer_id?: string;
  customer_email?: string;
  due_date?: string;
  redirect_url?: string;
  webhook_url?: string;
  external_order_id?: string;
  metadata?: Record<string, string>;
  capture_mode: CaptureMode;
  autocompletion_date?: string;
  locale?: Locale;
  payment_methods: {
    method: PaymentMethod;
  }[];
  /**
   * Receipt lines. An invoice link takes its amount from them, so each of its items needs a
   * positive `quantity` and `unit_price`.
   */
  items?: ReceiptItem[];
  /** Receipt lines of the paid trial of a recurring link. */
  trial_items?: ReceiptItem[];
  billing_config?: {
    interval_type?: "day" | "week" | "month" | "year";
    interval_count?: number;
    trial_days?: number;
    trial_price?: number;
  };
}

export interface Link {
  id: string;
  tenant_id?: string;
  organization_id?: string;
  short_code: string;
  link_type: "one_time" | "reusable" | "invoice" | "recurring";
  status: "active" | "paid" | "expired" | "canceled";
  environment: "live" | "sandbox";
  amount: number;
  currency: Currency;
  created_at?: string;
  updated_at?: string;
  description?: string;
  url: string;
  max_uses?: number;
  uses_count?: number;
  expires_at?: string;
  customer_name?: string;
  customer_id?: string;
  customer_email?: string;
  due_date?: string;
  external_order_id?: string;
  payment_methods: {
    method: PaymentMethod;
    display_name?: string;
  }[];
  redirect_url?: string;
  webhook_url?: string;
  items?: {
    name?: string;
    quantity?: string;
    unit_price?: number;
    vat_rate?: number;
    payment_object?: string;
    payment_method?: string;
    measure?: string;
    item_code?: string;
  }[];
  trial_items?: ReceiptItem[];
  billing_config?: {
    interval_type?: string;
    interval_count?: number;
    trial_days?: number;
    trial_price?: number;
  };
  metadata?: Record<string, string>;
  capture_mode: CaptureMode;
  autocompletion_date?: string;
  locale?: Locale;
}

export interface CreateCheckoutSessionRequest {
  amount: number;
  currency: Currency;
  description?: string;
  /** Omit to offer every available method. An empty list is rejected. */
  payment_methods?: {
    method: PaymentMethod;
  }[];
  capture_mode: CaptureMode;
  success_url?: string;
  fail_url?: string;
  cancel_url?: string;
  customer_email?: string;
  customer_id?: string;
  external_id?: string;
  metadata?: Record<string, string>;
  fiscal_items?: FiscalItem[];
  merchant_inn?: string;
  autocompletion_date?: string;
  locale?: Locale;
  /** Upper-case ISO 3166-1 alpha-2 payer country (for example `GH`); the hosted page preselects it and the payer may change it. */
  payer_country?: string;
}

export interface CheckoutSession {
  id: string;
  url: string;
}

/** Lifecycle of a hosted checkout session. Open union: treat an unknown value as in progress. */
export type CheckoutSessionStatus =
  | "pending"
  | "processing"
  | "requires_3ds"
  | "completed"
  | "failed"
  | "canceled"
  | (string & {});

/** One payment of a hosted checkout session. */
export interface CheckoutSessionPayment {
  id: string;
  /** Attempt number within the session, from 1. */
  attempt?: number;
  status: PaymentStatus;
  /** Minor units of `currency`. */
  amount: number;
  currency: Currency;
  created_at: string;
}

/**
 * Result of `GET /checkout/sessions/{id}`: what you sent when creating the session plus its
 * progress. A session lives 6 hours; after `expires_at` the read returns `404`. The session
 * status is not a payment status: confirm money with `payment_status` and `getPayment`.
 */
export interface CheckoutSessionDetails {
  id: string;
  status: CheckoutSessionStatus;
  /** Requested amount in minor units of `currency`. */
  amount: number;
  currency: Currency;
  description?: string;
  external_id?: string;
  success_url?: string;
  fail_url?: string;
  cancel_url?: string;
  locale?: Locale;
  /** Latest payment of the session; absent until the buyer starts a payment attempt. */
  payment_id?: string;
  /**
   * Every payment of the session, oldest first. Empty before the first attempt; absent when the
   * list could not be read at that moment.
   */
  payments?: CheckoutSessionPayment[];
  /** Status of `payment_id` as last seen by Arc Pay; `getPayment` is authoritative. */
  payment_status?: PaymentStatus;
  metadata?: Record<string, string>;
  created_at: string;
  expires_at: string;
}

/** Query of `GET /payments`. Every filter takes a single value. */
export interface ListPaymentsQuery {
  /** `next_cursor` of the previous page; omit for the first page. */
  cursor?: string;
  /** 1-100, default 20. */
  page_size?: number;
  status?: PaymentStatus;
  payment_method?: PaymentMethod;
  bank_code?: string;
  decline_code?: string;
  payment_flow_id?: string;
  /** Defaults to the organization of the API key; another one is refused with HTTP 403. */
  organization_id?: string;
  /** ISO 4217 currency. Required when `amount_min` or `amount_max` is set. */
  currency?: Currency;
  /** Inclusive minimum amount in minor units. Requires `currency`. */
  amount_min?: number;
  /** Inclusive maximum amount in minor units. Requires `currency`. */
  amount_max?: number;
  /** Payment id, `external_id` or hosted checkout session id. */
  search?: string;
  /** Inclusive lower bound on `created_at`, RFC 3339. */
  date_from?: string;
  /** Exclusive upper bound on `created_at`, RFC 3339. */
  date_to?: string;
}

export interface ListAvailablePaymentMethodsQuery {
  environment: "live" | "sandbox";
  /** Only methods for this currency (upper-case ISO 4217); one that cannot be routed now comes back with `is_active: false`. */
  currency?: Currency;
  /**
   * Payer country, ISO 3166-1 alpha-2 in upper case (for example `GH`). Only methods with a route that
   * serves it are returned, by the same rule as a payment created with this `payer_country`.
   */
  payer_country?: string;
}

export interface PaymentMethodsSummaryMethod {
  method: PaymentMethod;
  display_name: string;
  is_active: boolean;
  /** How the payer completes the method; absent when unknown. Fields and limits are in `listAvailablePaymentMethods()`. */
  interaction?: MethodInteraction;
}

export interface PaymentMethodsSummaryCurrency {
  currency: Currency;
  /** Decimal digits of the minor unit: `amount = price * 10 ** minor_unit_exponent` (GHS 2, XOF 0). Absent for a currency without one. */
  minor_unit_exponent?: number;
  methods_count: number;
  /** Payer countries of the methods restricted to countries, sorted. */
  countries: { country: string; methods: PaymentMethodsSummaryMethod[] }[];
  /** Methods that do not restrict the payer country; offer them for every country. */
  any_country_methods: PaymentMethodsSummaryMethod[];
}

export type PaymentMethodsSummaryEmptyReason =
  | "no_methods_configured"
  | "currency_not_available"
  | "country_not_available"
  | "currency_country_mismatch";

/** Answer of `GET /payment-methods/summary`: what the shop can accept. */
export interface PaymentMethodsSummary {
  environment: "live" | "sandbox";
  filter?: { currency?: Currency; payer_country?: string };
  methods_count: number;
  currencies: PaymentMethodsSummaryCurrency[];
  /** Reverse index: what `payer_country=<country>` returns. */
  countries: { country: string; currencies: Currency[]; methods_count: number }[];
  /** Configured pairs that cannot be routed now; do not offer them. */
  inactive_methods: PaymentMethodsSummaryMethod[];
  /** Present when `methods_count` is 0: why, and what to choose instead. */
  empty?: {
    reason: PaymentMethodsSummaryEmptyReason;
    message: string;
    available_currencies: Currency[];
    available_countries: string[];
  };
}

export type SubscriptionStatus =
  "trial" | "active" | "past_due" | "paused" | "canceled" | "expired";
export type SubscriptionPaymentMethod = Extract<PaymentMethod, "bank_card" | "sbp">;
export type BillingIntervalType = "day" | "week" | "month" | "year";

/** Receipt line of a subscription created without `link_id`. The bank decides what it needs. */
export type SubscriptionReceiptItem = ReceiptItem;

export interface CreateSubscriptionRequest {
  /** Recurring payment link template. Omit for a direct subscription. */
  link_id?: string;
  customer_id: string;
  customer_email?: string;
  /** Required when `link_id` is omitted, as are `currency` and `billing_interval_*`. */
  amount?: number;
  currency?: Currency;
  billing_interval_type?: BillingIntervalType;
  billing_interval_count?: number;
  billing_trial_days?: number;
  billing_trial_price?: number;
  payment_method: SubscriptionPaymentMethod;
  /**
   * Captured payment (created with `save_card: true`) that pays the first period. Direct subscriptions
   * only. Without it the first period is not charged.
   */
  initial_payment_id?: string;
  /** Reusable saved-card token, required for `bank_card` unless `initial_payment_id` is given. */
  card_token_id?: string;
  sbp_subscription_id?: string;
  sbp_member_id?: string;
  sbp_bank_code?: string;
  sbp_bank_terminal_id?: string;
  external_id?: string;
  metadata?: Record<string, string>;
  /** Days between consecutive charge attempts of a failed cycle, for example `[2, 3]`. */
  retry_schedule?: number[];
  /** Receipt lines of the full-amount charges. Only without `link_id`. */
  items?: SubscriptionReceiptItem[];
  /** Receipt lines of the paid trial. Only without `link_id`. */
  trial_items?: SubscriptionReceiptItem[];
}

export interface Subscription {
  id: string;
  link_id?: string;
  tenant_id: string;
  organization_id: string;
  status: SubscriptionStatus;
  environment: "live" | "sandbox";
  customer_id: string;
  /** Empty string when the subscription has no buyer email. */
  customer_email: string;
  amount: number;
  currency: Currency;
  interval_type: BillingIntervalType;
  interval_count: number;
  billing_day: number;
  created_at: string;
  current_period_start?: string;
  current_period_end?: string;
  /** Omitted while a cancellation is scheduled. */
  next_billing_date?: string;
  trial_days?: number;
  trial_price?: number;
  trial_end_date?: string;
  retry_count?: number;
  max_retries?: number;
  next_retry_at?: string;
  paused_at?: string;
  pause_until?: string;
  canceled_at?: string;
  cancel_reason?: string;
  canceled_by?: string;
  external_id?: string;
  metadata?: Record<string, string>;
  payment_method: SubscriptionPaymentMethod;
  card_token_id?: string;
  retry_schedule?: number[];
  cancel_at_period_end?: boolean;
  /** Grows with every change; apply a webhook or a read only when it is greater than yours. */
  version?: number;
  billing_hold?: BillingHold;
  pending_update?: PendingSubscriptionUpdate;
}

/** Stops automatic charges of a subscription while you collect a payment for it. */
export interface BillingHold {
  id: string;
  created_at: string;
  /** Ignored while a payment is bound. */
  expires_at: string;
  payment_id?: string;
}

/** Change of price and/or payment method that waits for the next period. Only changed fields are present. */
export interface PendingSubscriptionUpdate {
  amount?: number;
  payment_method?: SubscriptionPaymentMethod;
  card_mask?: string;
  effective_at: string;
  created_at: string;
}

export interface CreateBillingHoldRequest {
  /** Seconds an unbound hold stops charges, 60 to 10800. Default 1800. */
  expires_in?: number;
}

export interface BindBillingHoldPaymentRequest {
  hold_id: string;
  payment_id: string;
}

export interface PaySubscriptionRequest {
  payment_id: string;
}

export interface UpdateSubscriptionTermsRequest {
  apply: "now" | "next_period";
  amount?: number;
  payment_method?: SubscriptionPaymentMethod;
  /** A saved card of the customer. Send either this or `mandate_payment_id`. */
  card_token_id?: string;
  /** Captured `sbp` payment made with `save_card: true`; its mandate becomes the instrument. */
  mandate_payment_id?: string;
  /** Captured top-up payment for a price increase with `apply: "now"`. Send with `top_up_amount` and `expected_current_period_end`. */
  payment_id?: string;
  top_up_amount?: number;
  expected_current_period_end?: string;
}

export type SubscriptionUpdateChange = "accepted" | "applied" | "canceled";

/** `data` of the `subscription.updated` webhook event. */
export interface SubscriptionUpdatedEventData {
  subscription_id: string;
  organization_id?: string;
  change: SubscriptionUpdateChange;
  apply: "now" | "next_period";
  amount?: number;
  currency?: Currency;
  payment_method?: SubscriptionPaymentMethod;
  card_mask?: string;
  effective_at?: string;
  payment_id?: string;
  top_up_amount?: number;
  external_id?: string;
  metadata?: Record<string, string>;
  occurred_at?: string;
  version?: number;
}

export interface SubscriptionList {
  subscriptions: Subscription[];
  total_count: number;
  next_cursor?: string;
}

export interface ListSubscriptionsQuery {
  link_id?: string;
  status?: SubscriptionStatus;
  /** Exact merchant reference. It is not unique. */
  external_id?: string;
  limit?: number;
  cursor?: string;
}

export interface CancelSubscriptionRequest {
  cancel_reason?: string;
  /** `true` cancels at the end of the paid period; the default cancels at once. */
  cancel_at_period_end?: boolean;
}

export interface PauseSubscriptionRequest {
  /** Automatic resume time, RFC 3339. */
  pause_until?: string;
}

export interface BillingCycle {
  id: string;
  subscription_id: string;
  status: "pending" | "paid" | "failed" | "waived";
  amount: number;
  currency: Currency;
  period_start: string;
  period_end: string;
  created_at: string;
  payment_id?: string;
  attempts: number;
  last_decline_code?: string;
}

export interface BillingCycleList {
  cycles: BillingCycle[];
  total_count: number;
  next_cursor?: string;
}

export interface ListBillingCyclesQuery {
  limit?: number;
  cursor?: string;
}

export interface SavedCard {
  card_token_id: string;
  card_mask: string;
  card_scheme: string;
  expiry_month?: number;
  expiry_year?: number;
  bank_code: string;
  /** An inactive card stays listed, but a charge with it is refused. */
  is_active: boolean;
  created_at: string;
  last_used_at?: string;
}

export interface SavedCardList {
  cards: SavedCard[];
}

export interface SavedCardsQuery {
  /** Customer identifier the card was saved for. */
  customer_id: string;
}
