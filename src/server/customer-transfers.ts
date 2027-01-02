/** Generic customer transfers. Bank capabilities determine which rails are available. */
export type CustomerTransferRail = "card_oct" | "card_aft" | "sbp_b2c" | "bank_account";
export type CustomerTransferStatus =
  | "created"
  | "reserved"
  | "bank_checked"
  | "bank_processing"
  | "completed"
  | "failed"
  | "canceled"
  | "outcome_unknown"
  | "returned";
/** Hosted session lifecycle state. Unknown future values remain assignable. */
type CustomerTransferSessionStatus =
  | "created"
  | "destination_attached"
  | "submitted"
  | "expired"
  | "creating"
  | "active"
  | "otp_pending"
  | "otp_verified"
  | "submitting"
  | "canceled"
  | "failed"
  | (string & {});
type CustomerTransferSessionOtpStatus =
  "not_required" | "pending" | "verified" | "locked" | (string & {});
type CustomerTransferSessionReservationStatus =
  "pending" | "reserved" | "consumed" | "released" | "failed" | (string & {});
export type CustomerTransferEnvironment = "sandbox" | "live";
export interface CreateCustomerTransferSessionRequest {
  amount: number;
  currency: string;
  /** Your order reference. Send it or `external_reference`. */
  external_id?: string;
  /** @deprecated Use `external_id`; the API accepts both. */
  external_reference?: string;
  /** Optional; not used by pricing, routing or banks. */
  purpose_code?: string;
  customer_reference?: string;
  description?: string;
  success_url?: string;
  fail_url?: string;
  callback_url?: string;
  allowed_rails?: CustomerTransferRail[];
  expires_in_hours?: number;
  recipient_phone?: string;
  /** Optional merchant-bound metadata; values are kept private by the hosted session. */
  recipient_email?: string;
  recipient_profile?: PayoutPartyProfile;
  sender_profile?: PayoutPartyProfile;
  payer?: { payer_account?: string; payer_inn?: string; income_type_code?: string };
}
export interface CustomerTransferSession {
  session_id: string;
  amount: number;
  source_debit: number;
  fee: number;
  currency: string;
  purpose_code: string;
  status: CustomerTransferSessionStatus;
  environment: CustomerTransferEnvironment;
  expires_at: string;
  hosted_url?: string;
  external_id?: string;
  /** @deprecated Use `external_id`. */
  external_reference?: string;
  customer_reference?: string;
  disbursement_id?: string;
  allowed_rails?: CustomerTransferRail[];
  resolved_rails?: CustomerTransferRail[];
  rail?: CustomerTransferRail;
  description?: string;
  otp_required?: boolean;
  otp_status?: CustomerTransferSessionOtpStatus;
  disbursement_status?: CustomerTransferStatus;
  reservation_status?: CustomerTransferSessionReservationStatus;
  manual_reconciliation_required?: boolean;
  retry_policy?: string;
  failure_reason?: "issuer_amount_limit" | "issuer_count_limit";
  next_check_at?: string;
  merchant_name?: string;
  recipient_phone_mask?: string;
  success_url?: string;
  fail_url?: string;
  created_at?: string;
  updated_at?: string;
  version?: number;
  /** Safe indicators only; merchant-bound values are never returned. */
  bound_recipient_fields?: ("first_name" | "last_name" | "middle_name" | "email")[];
  card?: {
    card_mask?: string;
    card_scheme?: string;
  };
}

export interface PayoutPartyProfile {
  first_name?: string;
  middle_name?: string;
  last_name?: string;
  street?: string;
  city?: string;
  state_code?: string;
  country?: string;
  postal_code?: string;
  phone?: string;
  date_of_birth?: string;
  identity_type?: string;
  identity_id?: string;
  identity_country?: string;
  identity_expiry_date?: string;
  nationality?: string;
  country_of_birth?: string;
}

/** Direct API B2C intent. Route, source, payer authority and bank credentials are server-owned. */
export interface CreateCustomerDisbursementRequest {
  amount: number;
  currency: string;
  /** Optional; not used by pricing, routing or banks. */
  purpose_code?: string;
  card_token_id: string;
  external_id?: string;
  /** @deprecated Use `external_id`; the API accepts both. */
  external_reference?: string;
  customer_reference?: string;
  description?: string;
  bank_backref?: string;
  recipient_email?: string;
  recipient_phone?: string;
  recipient_profile?: PayoutPartyProfile;
  sender_profile?: PayoutPartyProfile;
}

/** Direct API SBP transfer to a phone number. The route, source and payer authority are server-owned. */
export interface CreateCustomerSbpDisbursementRequest {
  /** Positive amount in kopecks (minor units of RUB). */
  amount: number;
  currency: "RUB";
  /** The `member_id` of `listCustomerSbpBanks`, sent as returned. */
  recipient_bank_member_id: string;
  /** E.164: a leading `+` and 10 to 15 digits. */
  recipient_phone: string;
  /**
   * Masked recipient name as the bank shows it. Optional: a transfer is paid without it. When sent it is
   * checked against the mask the bank returns for the phone, and a mismatch refuses the transfer before
   * any money moves. The transfer carries the bank's mask as `recipient_pam`, for information.
   */
  recipient_pam?: string;
  /** Optional; stored and returned on reads, not sent to the bank. */
  purpose_code?: string;
  external_id?: string;
  /** @deprecated Use `external_id`; the API accepts both. */
  external_reference?: string;
  customer_reference?: string;
  /** Payment purpose text for the bank, when the bank takes one. */
  description?: string;
  recipient_profile?: PayoutPartyProfile;
}

/** A bank the SBP payout route of your account can pay to. */
export interface CustomerSbpBank {
  /** Pass it as `recipient_bank_member_id`. */
  member_id: string;
  member_name: string;
  member_name_rus?: string;
  bic?: string;
  effective_date?: string;
  scenarios?: string[];
}

export interface CustomerSbpBankList {
  banks: CustomerSbpBank[];
  last_updated?: string;
}

export interface TokenizeCustomerDisbursementCardResponse {
  /** Confirmed token owner for customer-scoped deletion; older deployments may omit it. */
  customer_reference?: string;
  card_token_id: string;
  card_mask: string;
  card_scheme: string;
  card_bin: string;
}

export interface CancelCustomerDisbursementRequest {
  expected_version: number;
  reason?: string;
}
export interface CustomerDisbursement {
  disbursement_id: string;
  /** Current version to supply as expected_version when canceling. */
  version?: number;
  /** Your order or transfer reference. */
  external_id?: string;
  /** @deprecated Use `external_id`. */
  external_reference?: string;
  customer_reference?: string;
  /** Merchant or provider reference for the selected recipient destination. */
  recipient_reference?: string;
  amount: number;
  source_debit: number;
  fee: number;
  currency: string;
  /** Omitted when none was supplied. */
  purpose_code?: string;
  description?: string;
  status: CustomerTransferStatus;
  rail: CustomerTransferRail;
  provider_operation_id?: string;
  failed_reason?: string;
  /**
   * Machine-readable reason of a `failed` or `returned` transfer, from the payment `decline_code`
   * vocabulary. Treat an unknown value as a generic refusal.
   */
  decline_code?: string;
  /** Set on a `canceled` transfer that a session replaced: the payout continues in that transfer. */
  replaced_by_disbursement_id?: string;
  /** `bank_backref` sent when the transfer was created. */
  bank_backref?: string;
  retry_policy?:
    "do_not_retry" | "retry_later" | "change_details" | "contact_support" | "reconcile_first";
  manual_reconciliation_required?: boolean;
  next_check_at?: string;
  bank_rrn?: string;
  bank_internal_ref?: string;
  bank_auth_code?: string;
  /** Masked recipient card (first six and last four digits) for card rails. */
  card_mask?: string;
  /** Recipient name mask the bank returned for an SBP transfer, when it returns one. */
  recipient_pam?: string;
  /** Masked recipient phone, wallet or account of a non-card rail; only the last digits are visible. */
  recipient_destination_mask?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}
export interface CustomerDisbursementList {
  disbursements: CustomerDisbursement[];
  next_cursor?: string;
}
/** Stored payout recipient card. The PAN and the card expiry are never returned. */
export interface CustomerTransferCard {
  card_token_id: string;
  card_mask: string;
  /** Empty string when the card network is unknown. */
  card_scheme: string;
  customer_reference: string;
  created_at: string;
  /** End of the token storage period, not the card expiry. Omitted when none is configured. */
  expires_at?: string;
}
export interface CustomerTransferCardList {
  cards: CustomerTransferCard[];
}
export interface CustomerTransferCardsQuery {
  /** Customer reference the cards were tokenized for; matched exactly. */
  customer_reference: string;
}

/** Browser card setup for a payout recipient; the merchant page finishes it with Elements. */
export interface CreateCustomerTransferCardSetupRequest {
  /** Merchant recipient id; no surrounding spaces, must not start with `anon-`. */
  customer_reference: string;
  /** Exact https origin (no path) of the page that mounts Elements; registered for the tenant. */
  allowed_origin: string;
}
export type CustomerTransferCardSetupStatus = "created" | "completed" | "expired" | (string & {});
/** Card attached to a setup. Snapshot at completion; later revocation shows in customer transfer cards. */
export interface CustomerTransferCardSetupCard {
  card_token_id: string;
  card_mask: string;
  /** Empty string when the card network is unknown. */
  card_scheme: string;
  /** End of the token storage period, not the card expiry. Omitted when none is configured. */
  expires_at?: string;
}
export interface CustomerTransferCardSetup {
  card_setup_id: string;
  status: CustomerTransferCardSetupStatus;
  customer_reference: string;
  allowed_origin: string;
  created_at: string;
  /** Setup expiry (30 minutes after creation). */
  expires_at: string;
  completed_at?: string;
  card?: CustomerTransferCardSetupCard;
}
export interface CreateCustomerDisbursementCardEntryTicketRequest {
  /** Recipient the card belongs to; the API generates an anonymous one when omitted. */
  customer_reference?: string;
}
/** Signed ticket for sending one recipient PAN from the merchant server straight to card-entry. */
export interface CustomerDisbursementCardEntryTicket {
  ticket: string;
  /** Card-entry URL to POST `{pan}` to with the `X-Card-Entry-Ticket` header. */
  card_entry_url: string;
  expires_at: string;
  customer_reference: string;
}
