package arcpay

import (
	"encoding/json"
	"time"
)

type Currency string

const (
	RUB Currency = "RUB"
	KZT Currency = "KZT"
	UZS Currency = "UZS"
)

// PaymentMethod is an open payment method code: 2-64 lowercase letters, digits
// and "_", starting with a letter. The constants below are the built-in methods;
// payment providers add more (for example "pix" or "airtel_gh") and new codes can
// appear without an API version change, so any string is a valid PaymentMethod
// and responses may carry values without a constant.
type PaymentMethod string

const (
	BankCard  PaymentMethod = "bank_card"
	SBP       PaymentMethod = "sbp"
	SberPay   PaymentMethod = "sberpay"
	TPay      PaymentMethod = "tpay"
	AlfaPay   PaymentMethod = "alfapay"
	Dolyami   PaymentMethod = "dolyami"
	MirPay    PaymentMethod = "mirpay"
	ApplePay  PaymentMethod = "apple_pay"
	GooglePay PaymentMethod = "google_pay"
	BNPL      PaymentMethod = "bnpl"
)

type CaptureMode string

const (
	OneStage CaptureMode = "one_stage"
	TwoStage CaptureMode = "two_stage"
)

type PaymentStatus string

const (
	PaymentCreated    PaymentStatus = "created"
	PaymentPending    PaymentStatus = "pending"
	PaymentPending3DS PaymentStatus = "pending_3ds"
	PaymentAuthorized PaymentStatus = "authorized"
	PaymentCaptured   PaymentStatus = "captured"
	PaymentSettled    PaymentStatus = "settled"
	PaymentVoided     PaymentStatus = "voided"
	PaymentExpired    PaymentStatus = "expired"
	PaymentRefunded   PaymentStatus = "refunded"
	PaymentChargeback PaymentStatus = "chargeback"
	PaymentDeclined   PaymentStatus = "declined"
	PaymentFailed     PaymentStatus = "failed"
	PaymentTimeout    PaymentStatus = "timeout"
)

type PaymentOperationType string

const (
	OperationExecute         PaymentOperationType = "execute"
	OperationSavedCardCharge PaymentOperationType = "saved_card_charge"
	OperationThreeDS         PaymentOperationType = "three_ds"
	OperationCapture         PaymentOperationType = "capture"
	OperationVoid            PaymentOperationType = "void"
	OperationRefund          PaymentOperationType = "refund"
)

type PaymentOperationStatus string

const (
	OperationInFlight  PaymentOperationStatus = "in_flight"
	OperationSucceeded PaymentOperationStatus = "succeeded"
	OperationFailed    PaymentOperationStatus = "failed"
	OperationUnknown   PaymentOperationStatus = "unknown"
)

type PaymentOperationSummary struct {
	OperationType   PaymentOperationType   `json:"operation_type"`
	Status          PaymentOperationStatus `json:"status"`
	Amount          int64                  `json:"amount"`
	Currency        Currency               `json:"currency"`
	OperationRefID  string                 `json:"operation_ref_id,omitempty"`
	BankOperationID string                 `json:"bank_operation_id,omitempty"`
	BankRRN         string                 `json:"bank_rrn,omitempty"`
	BankInternalRef string                 `json:"bank_internal_ref,omitempty"`
	BankAuthCode    string                 `json:"bank_auth_code,omitempty"`
	ErrorCode       string                 `json:"error_code,omitempty"`
	ErrorMessage    string                 `json:"error_message,omitempty"`
	CreatedAt       string                 `json:"created_at"`
	UpdatedAt       string                 `json:"updated_at"`
	CompletedAt     string                 `json:"completed_at,omitempty"`
}

// PaymentWarning is a non-fatal note about a create request. The payment is created
// regardless. Code `callback_url_not_approved` means webhooks to the host of
// callback_url are not delivered until the host is approved. Ignore unknown codes.
type PaymentWarning struct {
	Code    string `json:"code"`
	Field   string `json:"field,omitempty"`
	Message string `json:"message"`
}

type Payment struct {
	ID               string        `json:"id"`
	Amount           int64         `json:"amount"`
	AuthorizedAmount *int64        `json:"authorized_amount,omitempty"`
	CapturedAmount   *int64        `json:"captured_amount,omitempty"`
	RefundedAmount   *int64        `json:"refunded_amount,omitempty"`
	Currency         Currency      `json:"currency"`
	PaymentMethod    PaymentMethod `json:"payment_method"`
	Status           PaymentStatus `json:"status"`
	ExternalID       string        `json:"external_id,omitempty"`
	Description      string        `json:"description,omitempty"`
	BankPaymentID    string        `json:"bank_payment_id,omitempty"`
	BankCode         string        `json:"bank_code,omitempty"`
	BankOrderID      string        `json:"bank_order_id,omitempty"`
	BankTerminalID   string        `json:"bank_terminal_id,omitempty"`
	BankRRN          string        `json:"bank_rrn,omitempty"`
	BankInternalRef  string        `json:"bank_internal_ref,omitempty"`
	BankAuthCode     string        `json:"bank_auth_code,omitempty"`
	CardTokenID      string        `json:"card_token_id,omitempty"`
	DeclineCode      string        `json:"decline_code,omitempty"`
	CardMask         string        `json:"card_mask,omitempty"`
	CardScheme       string        `json:"card_scheme,omitempty"`
	// IssuerCountry is the card issuer country (ISO 3166-1 alpha-2); empty when unknown.
	IssuerCountry string `json:"issuer_country,omitempty"`
	// CardType is debit, credit or prepaid; empty when unknown.
	CardType   string `json:"card_type,omitempty"`
	CustomerID string `json:"customer_id,omitempty"`
	// SaveCard is true when the payment was created to save the buyer's payment method.
	SaveCard         bool                     `json:"save_card,omitempty"`
	PreparationError *PaymentPreparationError `json:"preparation_error,omitempty"`
	// NextAction is the open 3-D Secure browser action of a non-terminal payment.
	NextAction *PaymentNextAction `json:"next_action,omitempty"`
	// PendingAction is the payer step still open for a pending payment.
	PendingAction *PaymentPendingAction `json:"pending_action,omitempty"`
	// PayerAsset is the token and network of a crypto payment; nil when the payer pays in the order currency.
	PayerAsset *PaymentPayerAsset `json:"payer_asset,omitempty"`
	// Cancellation is returned by CancelPayment and single-payment reads, not by lists.
	Cancellation *PaymentCancellation `json:"cancellation,omitempty"`
	// NewAttemptAllowed comes with Cancellation. Create another payment for the same
	// order only when it is true.
	NewAttemptAllowed *bool `json:"new_attempt_allowed,omitempty"`
	// Warnings are returned only by create; see PaymentWarning.
	Warnings []PaymentWarning `json:"warnings,omitempty"`
	// PayerCountry is the payer country (ISO 3166-1 alpha-2, upper case); empty when unknown.
	PayerCountry string `json:"payer_country,omitempty"`
	RedirectURL  string `json:"redirect_url,omitempty"`
	// BankPageURL is a read-only, informational bank-hosted page of the unpaid order,
	// present only when the bank returned one while the payment was executed. Never
	// present for direct card payments and never a 3-D Secure page.
	BankPageURL string                    `json:"bank_page_url,omitempty"`
	CaptureMode CaptureMode               `json:"capture_mode,omitempty"`
	CreatedAt   string                    `json:"created_at"`
	UpdatedAt   string                    `json:"updated_at"`
	Metadata    map[string]string         `json:"metadata,omitempty"`
	Operations  []PaymentOperationSummary `json:"operations"`
}

type PaymentPreparationError struct {
	Code       string   `json:"code"`
	Message    string   `json:"message"`
	Stage      string   `json:"stage"`
	Retryable  bool     `json:"retryable"`
	OccurredAt string   `json:"occurred_at"`
	MinAmount  *int64   `json:"min_amount,omitempty"`
	MaxAmount  *int64   `json:"max_amount,omitempty"`
	Currency   Currency `json:"currency"`
}

// PaymentBankTransferInstructions are the payee details of a pending bank transfer.
// Show them to the payer; do not log them.
type PaymentBankTransferInstructions struct {
	AccountNumber string `json:"account_number"`
	AccountName   string `json:"account_name,omitempty"`
	BankName      string `json:"bank_name,omitempty"`
	// Amount is in minor units of Currency, with AmountExponent.
	Amount         *int64 `json:"amount,omitempty"`
	AmountExponent *int32 `json:"amount_exponent,omitempty"`
	// AmountDisplay is the provider's own text of the amount.
	AmountDisplay string `json:"amount_display,omitempty"`
	Currency      string `json:"currency,omitempty"`
	// ExpiresAt is an RFC 3339 deadline; empty when the provider gave none.
	ExpiresAt string `json:"expires_at,omitempty"`
}

// PaymentQRInstructions is a payment QR code: one of QRURL, ImageBase64 (with ContentType)
// or RawData is present.
type PaymentQRInstructions struct {
	QRURL       string `json:"qr_url,omitempty"`
	ImageBase64 string `json:"image_base64,omitempty"`
	ContentType string `json:"content_type,omitempty"`
	RawData     string `json:"raw_data,omitempty"`
	// CopyCode is text the payer may paste into a banking app instead of scanning.
	CopyCode  string `json:"copy_code,omitempty"`
	ExpiresAt string `json:"expires_at,omitempty"`
}

// PaymentCryptoTransferInstructions say where the payer sends the crypto asset of a crypto
// payment. Send exactly the quoted PayerAsset.PayerAmount on that network.
type PaymentCryptoTransferInstructions struct {
	// Address is the deposit address on the network of the payer asset.
	Address string `json:"address"`
	// Tag is a memo or destination tag when the network needs one; send it with the transfer.
	Tag string `json:"tag,omitempty"`
	// PaymentURI is a payment URI (for example a wallet deep link) when the provider gave one.
	PaymentURI string `json:"payment_uri,omitempty"`
	ExpiresAt  string `json:"expires_at,omitempty"`
}

// PaymentPayerAsset is the token and network the payer pays with in a crypto payment.
// It is descriptive only, never money and never added to an amount. PayerAmount and Rate are
// the provider's quote as decimal strings for display: do not parse them into minor units.
type PaymentPayerAsset struct {
	// Code is the token code, for example USDT.
	Code string `json:"code"`
	// Network is the token network, for example tron; empty when none was chosen.
	Network string `json:"network,omitempty"`
	// PayerAmount is the amount the payer pays; empty until the provider has quoted it.
	PayerAmount string `json:"payer_amount,omitempty"`
	// Rate is tokens per 1 unit of the order currency (display only); empty when none was quoted.
	Rate string `json:"rate,omitempty"`
}

// PayerAssetRequest is the payer_asset of a create-payment request. It is accepted only for
// payment_method crypto.
type PayerAssetRequest struct {
	// Code is the token code, for example USDT.
	Code string `json:"code"`
	// Network is the token network, for example tron; omit when the terminal has one network for the token.
	Network string `json:"network,omitempty"`
}

// PaymentPendingAction recovers the payer step when the execute response was lost.
type PaymentPendingAction struct {
	// Type is redirect, phone_push, bank_transfer, qr, crypto_transfer or a wallet action
	// name (deeplink, sdk); unknown values can appear later (wait for the webhook).
	Type string `json:"type"`
	// RedirectURL is a secret payer link: give it to the payer only, never log it.
	RedirectURL string `json:"redirect_url,omitempty"`
	Provider    string `json:"provider,omitempty"`
	Hint        string `json:"hint,omitempty"`
	// BankTransfer is set for a bank_transfer action.
	BankTransfer *PaymentBankTransferInstructions `json:"bank_transfer,omitempty"`
	// QR is set for a qr action.
	QR *PaymentQRInstructions `json:"qr,omitempty"`
	// CryptoTransfer is set for a crypto_transfer action; read it with the payment's PayerAsset.
	CryptoTransfer *PaymentCryptoTransferInstructions `json:"crypto_transfer,omitempty"`
}

type PaymentCancellationReason string

const (
	CancelRequestedByCustomer PaymentCancellationReason = "requested_by_customer"
	CancelAbandoned           PaymentCancellationReason = "abandoned"
	CancelSwitchPaymentMethod PaymentCancellationReason = "switch_payment_method"
	CancelDuplicate           PaymentCancellationReason = "duplicate"
	CancelOther               PaymentCancellationReason = "other"
)

type CancelPaymentRequest struct {
	Reason PaymentCancellationReason `json:"reason,omitempty"`
}

// PaymentCancellation is the merchant cancellation of a payment.
type PaymentCancellation struct {
	// State is pending (the payer may still be charged), succeeded or failed.
	State  string                    `json:"state"`
	Reason PaymentCancellationReason `json:"reason,omitempty"`
	// Mechanism says how a succeeded cancellation was proven: local, void,
	// bank_decline or bank_final.
	Mechanism string `json:"mechanism,omitempty"`
	// OutcomeCode says why a cancellation failed, for example already_paid.
	OutcomeCode string `json:"outcome_code,omitempty"`
	RequestedAt string `json:"requested_at"`
	// ResolvedAt is empty while the cancellation is pending.
	ResolvedAt string `json:"resolved_at,omitempty"`
}

type PaymentList struct {
	Payments   []Payment `json:"payments"`
	Total      int       `json:"total"`
	NextCursor string    `json:"next_cursor,omitempty"`
	PageSize   int       `json:"page_size"`
}

type TerminalPaymentStatus PaymentStatus

type WaitStatus string

const (
	WaitStatusTerminal    WaitStatus = "terminal"
	WaitStatusNonTerminal WaitStatus = "non_terminal"
)

type WaitForPaymentOptions struct {
	Interval         time.Duration
	Timeout          time.Duration
	TerminalStatuses []TerminalPaymentStatus
}

type WaitForPaymentTerminalResult struct {
	Status        WaitStatus
	Payment       Payment
	PaymentStatus PaymentStatus
	Attempts      int
	Elapsed       time.Duration
	Reason        string
}

// FiscalVATRate is an open VAT rate code, for example no_vat, vat0, vat10, vat20,
// vat22, vat5, vat7 or a calculated rate such as vat122. A code the routed bank
// cannot encode leaves the receipt out.
type FiscalVATRate string

// FiscalItem is a receipt line. Every field is optional: zero values are not sent and
// the bank decides what it needs.
type FiscalItem struct {
	Name     string `json:"name,omitempty"`
	Quantity string `json:"quantity,omitempty"`
	// UnitPrice is in minor units and must not be negative.
	UnitPrice     int64         `json:"unit_price,omitempty"`
	VATRate       FiscalVATRate `json:"vat_rate,omitempty"`
	PaymentObject string        `json:"payment_object,omitempty"`
	PaymentMethod string        `json:"payment_method,omitempty"`
	Measure       string        `json:"measure,omitempty"`
	ItemCode      string        `json:"item_code,omitempty"`
}

type CreatePaymentRequest struct {
	Amount        int64         `json:"amount"`
	Currency      Currency      `json:"currency"`
	PaymentMethod PaymentMethod `json:"payment_method"`
	ExternalID    string        `json:"external_id"`
	CaptureMode   CaptureMode   `json:"capture_mode"`
	CustomerID    string        `json:"customer_id,omitempty"`
	// SaveCard saves the buyer's card or SBP mandate with this payment. It requires
	// CustomerID and bank_card or sbp.
	SaveCard      bool   `json:"save_card,omitempty"`
	Description   string `json:"description,omitempty"`
	SuccessURL    string `json:"success_url,omitempty"`
	FailURL       string `json:"fail_url,omitempty"`
	ReturnURL     string `json:"return_url,omitempty"`
	CallbackURL   string `json:"callback_url,omitempty"`
	CustomerEmail string `json:"customer_email,omitempty"`
	CustomerPhone string `json:"customer_phone,omitempty"`
	// PayerCountry is the payer country (ISO 3166-1 alpha-2, upper case). Send it when known:
	// country-restricted payment methods are routed only for an allowed country.
	PayerCountry string `json:"payer_country,omitempty"`
	// PayerAsset is the crypto token and network the payer pays with. It is accepted only for
	// payment_method crypto and is descriptive: Currency stays the fiat order currency.
	PayerAsset  *PayerAssetRequest `json:"payer_asset,omitempty"`
	MerchantINN string             `json:"merchant_inn,omitempty"`
	Metadata    map[string]string  `json:"metadata,omitempty"`
	FiscalItems []FiscalItem       `json:"fiscal_items,omitempty"`
	// SplitExecutionMode is auto (default), platform or bank_native.
	SplitExecutionMode string `json:"split_execution_mode,omitempty"`
	// SplitTemplateID and SplitRules are mutually exclusive.
	SplitTemplateID string      `json:"split_template_id,omitempty"`
	SplitRules      []SplitRule `json:"split_rules,omitempty"`
}

// SplitRule allocates part of a payment to a split recipient.
type SplitRule struct {
	RecipientID string `json:"recipient_id"`
	// Type is percent, fixed or remainder.
	Type string `json:"type"`
	// Value is basis points for percent, minor units for fixed, zero for remainder.
	Value int64 `json:"value,omitempty"`
}

type CreateCardSetupRequest struct {
	Currency    Currency          `json:"currency"`
	CustomerID  string            `json:"customer_id"`
	ExternalID  string            `json:"external_id,omitempty"`
	SuccessURL  string            `json:"success_url"`
	FailURL     string            `json:"fail_url"`
	CallbackURL string            `json:"callback_url,omitempty"`
	Metadata    map[string]string `json:"metadata,omitempty"`
}

type CaptureRequest struct {
	Amount *int64 `json:"amount,omitempty"`
}

type VoidRequest struct {
	Reason string `json:"reason,omitempty"`
}

type CreateRefundRequest struct {
	Amount int64  `json:"amount"`
	Reason string `json:"reason,omitempty"`
}

type Refund struct {
	ID        string   `json:"id"`
	PaymentID string   `json:"payment_id"`
	Amount    int64    `json:"amount"`
	Currency  Currency `json:"currency"`
	Status    string   `json:"status"`
	Reason    string   `json:"reason,omitempty"`
	CreatedAt string   `json:"created_at"`
}

// CardBrowserInfo is optional: Arc Pay fills defaults and normalizes every field server-side.
type CardBrowserInfo struct {
	AcceptHeader          string `json:"accept_header,omitempty"`
	Language              string `json:"language,omitempty"`
	ScreenWidth           int    `json:"screen_width,omitempty"`
	ScreenHeight          int    `json:"screen_height,omitempty"`
	ColorDepth            int    `json:"color_depth,omitempty"`
	TimezoneOffsetMinutes int    `json:"timezone_offset_minutes,omitempty"`
	JavaEnabled           *bool  `json:"java_enabled,omitempty"`
	UserAgent             string `json:"user_agent,omitempty"`
	// IPAddress is the payer's public address. Only a server that sends the card
	// itself (SubmitPaymentCard) reports it; it is ignored from everyone else.
	IPAddress  string `json:"ip_address,omitempty"`
	WindowSize string `json:"window_size,omitempty"`
}

// WalletInteraction is the merchant's choice for a wallet/APM execution. Every field is
// optional: an empty one is not sent and the server applies its default (Provider =
// payment_method, Surface "merchant_web", Action "redirect"); a sent Provider must match
// payment_method. A provider wallet method whose route needs a merchant choice is refused
// by the server with invalid_request when the field it needs is missing.
type WalletInteraction struct {
	Provider    PaymentMethod `json:"provider,omitempty"`
	Surface     string        `json:"surface,omitempty"`
	Action      string        `json:"action,omitempty"`
	BackURL     string        `json:"back_url,omitempty"`
	AppDeepLink string        `json:"app_deep_link,omitempty"`
	Phone       string        `json:"phone,omitempty"`
	// PaymentMethodData is the payer's input for a method that takes it, for example
	// {"phone_number": "+233000000000"} for mobile money; use with Action "phone_push".
	// The fields a method needs are listed in payer_input of the discovery answer.
	// Personal data: do not log it.
	PaymentMethodData map[string]string `json:"payment_method_data,omitempty"`
}

type WalletAction struct {
	Provider PaymentMethod `json:"provider"`
	Action   string        `json:"action"`
	SDK      string        `json:"sdk,omitempty"`
	URL      string        `json:"url,omitempty"`
	QRURL    string        `json:"qr_url,omitempty"`
	// HostedURL is the Arc Pay page for the same SBP payment, with a bank list.
	HostedURL     string `json:"hosted_url,omitempty"`
	QRImageBase64 string `json:"qr_image_base64,omitempty"`
	QRContentType string `json:"qr_content_type,omitempty"`
	BankInvoiceID string `json:"bank_invoice_id,omitempty"`
	BackURL       string `json:"back_url,omitempty"`
	// Params is provider-specific render metadata; treat keys as opaque hints.
	Params map[string]string `json:"params,omitempty"`
}

type ExecutePaymentRequest interface {
	executePaymentRequest()
}

// CardBillingAddress is the cardholder billing address for card payment methods whose provider needs it.
type CardBillingAddress struct {
	Line1    string `json:"line1"`
	City     string `json:"city"`
	State    string `json:"state,omitempty"`
	PostCode string `json:"post_code"`
	// Country is an upper-case ISO 3166-1 alpha-2 code.
	Country string `json:"country"`
}

// CardExecutePaymentRequest executes bank_card with a card token. Provider card routes are
// routes of bank_card, not separate methods. It never carries wallet_interaction; a provider
// card route can answer pending with RedirectURL.
type CardExecutePaymentRequest struct {
	PaymentMethod PaymentMethod `json:"payment_method"`
	CardTokenID   string        `json:"card_token_id"`
	// BrowserInfo is optional; nil omits the field and Arc Pay uses its defaults.
	BrowserInfo *CardBrowserInfo `json:"browser_info,omitempty"`
	// PayerCountry replaces the payment's own payer country (upper-case ISO alpha-2).
	PayerCountry string `json:"payer_country,omitempty"`
	// CustomerName is the cardholder name, for a provider card route that requires it.
	CustomerName string `json:"customer_name,omitempty"`
	// CustomerPhone overrides the payment's customer phone; provider card routes only.
	CustomerPhone string `json:"customer_phone,omitempty"`
	// Billing is the cardholder address, for a provider card route that requires it.
	Billing *CardBillingAddress `json:"billing,omitempty"`
}

func (CardExecutePaymentRequest) executePaymentRequest() {}

// BankCardRouteExecutePaymentRequest executes bank_card when the route may be a
// provider-hosted page. CardTokenID is optional: send it when discovery says the
// route is card_entry, leave it empty (no card data at all) for a provider page,
// which answers pending with RedirectURL. Buyer fields are required only when the
// resolved route needs them (payment_missing_buyer_field). PaymentMethod is always
// bank_card; the field is not part of the struct.
type BankCardRouteExecutePaymentRequest struct {
	CardTokenID  string           `json:"card_token_id,omitempty"`
	BrowserInfo  *CardBrowserInfo `json:"browser_info,omitempty"`
	PayerCountry string           `json:"payer_country,omitempty"`
	CustomerName string           `json:"customer_name,omitempty"`
	// CustomerPhone overrides the payment's customer phone.
	CustomerPhone string              `json:"customer_phone,omitempty"`
	Billing       *CardBillingAddress `json:"billing,omitempty"`
}

func (BankCardRouteExecutePaymentRequest) executePaymentRequest() {}

// MarshalJSON adds payment_method=bank_card.
func (r BankCardRouteExecutePaymentRequest) MarshalJSON() ([]byte, error) {
	type plain BankCardRouteExecutePaymentRequest
	return json.Marshal(struct {
		plain

		PaymentMethod PaymentMethod `json:"payment_method"`
	}{PaymentMethod: BankCard, plain: plain(r)})
}

// WalletExecutePaymentRequest executes a wallet or APM method. WalletInteraction is
// optional: a zero value is not sent, and whether the method's route needs one is the
// server's decision (invalid_request names it).
type WalletExecutePaymentRequest struct {
	PaymentMethod     PaymentMethod     `json:"payment_method"`
	WalletInteraction WalletInteraction `json:"wallet_interaction,omitzero"`
	// PayerCountry replaces the payment's own payer country (upper-case ISO alpha-2).
	PayerCountry string `json:"payer_country,omitempty"`
}

func (WalletExecutePaymentRequest) executePaymentRequest() {}

// Error codes of the wallet-token flow (Error.Code).
const (
	// ErrorCodeWalletTokenInvalid: the token cannot be verified or decrypted (HTTP 400).
	ErrorCodeWalletTokenInvalid = "wallet_token_invalid"
	// ErrorCodeWalletTokenExpired: the token expired or was already used (HTTP 409). Ask the
	// payer to authorize again and request a new ticket.
	ErrorCodeWalletTokenExpired = "wallet_token_expired"
	// ErrorCodeWalletNotConfigured: the merchant has no wallet keys for the provider (HTTP 503).
	ErrorCodeWalletNotConfigured = "wallet_not_configured"
)

// WalletTokenProvider names the wallet that produced a token in the card-entry request.
type WalletTokenProvider string

const (
	WalletTokenProviderApplePay  WalletTokenProvider = "apple_pay"
	WalletTokenProviderGooglePay WalletTokenProvider = "google_pay"
)

// CardEntryWalletTokenRequest is the body the payer's browser sends to the card-entry host
// (POST /card-entry/wallet-token, header X-Card-Entry-Ticket). It is browser-only: a server
// never receives or forwards a wallet token. The type documents the contract.
type CardEntryWalletTokenRequest struct {
	Provider WalletTokenProvider `json:"provider"`
	// Token is the wallet's payment token as returned (a JSON object, or the JSON string
	// Google Pay returns). Up to 16 KiB in total. Never log it.
	Token json.RawMessage `json:"token"`
}

// CardEntryWalletTokenResponse is the answer of card-entry; pass WalletTokenID to
// ExecutePayment in a WalletTokenExecutePaymentRequest.
type CardEntryWalletTokenResponse struct {
	WalletTokenID string `json:"wallet_token_id"`
	CardMask      string `json:"card_mask"`
	CardScheme    string `json:"card_scheme"`
	CardBIN       string `json:"card_bin"`
	ExpiresIn     int    `json:"expires_in"`
	ExpiresAt     string `json:"expires_at"`
}

// WalletTokenExecutePaymentRequest executes apple_pay or google_pay. With the wallet_token_id the
// payer's browser got from card-entry the payment runs on the wallet_token route; without it the
// payment asks for a provider payment page (RedirectURL) or is refused with wallet_token_required.
// It never carries card_token_id or wallet_interaction. The token is single-use and short-lived.
type WalletTokenExecutePaymentRequest struct {
	// PaymentMethod is apple_pay or google_pay.
	PaymentMethod PaymentMethod `json:"payment_method"`
	WalletTokenID string        `json:"wallet_token_id,omitempty"`
	// PayerCountry replaces the payment's own payer country (upper-case ISO alpha-2).
	PayerCountry string `json:"payer_country,omitempty"`
	// CustomerName is the cardholder name from the payment sheet; the bank requires it.
	CustomerName string `json:"customer_name,omitempty"`
}

func (WalletTokenExecutePaymentRequest) executePaymentRequest() {}

type ExecutePaymentResponse struct {
	PaymentID        string        `json:"payment_id"`
	Status           PaymentStatus `json:"status"`
	AuthorizedAmount *int64        `json:"authorized_amount,omitempty"`
	PaymentMethod    PaymentMethod `json:"payment_method,omitempty"` // the executed method
	LiabilityShifted *bool         `json:"liability_shifted,omitempty"`
	CardTokenID      string        `json:"card_token_id,omitempty"`
	// RedirectURL is the provider-hosted page to send the buyer to (same address as
	// WalletAction.URL). Use it as returned, for this payment only.
	RedirectURL string `json:"redirect_url,omitempty"`
	// BankPageURL is a read-only, informational bank-hosted page of this still unpaid
	// order (for example some SBP and SberPay orders). Never present for direct card
	// payments and never a 3-D Secure page; follow WalletAction, RedirectURL and
	// NextAction as usual.
	BankPageURL    string             `json:"bank_page_url,omitempty"`
	WalletAction   *WalletAction      `json:"wallet_action,omitempty"`
	NextAction     *PaymentNextAction `json:"next_action,omitempty"`
	DeclineCode    string             `json:"decline_code,omitempty"`
	DeclineMessage string             `json:"decline_message,omitempty"`
}

type PaymentNextAction struct {
	Type    string        `json:"type"`
	ThreeDS ThreeDSAction `json:"three_ds"`
}

type ThreeDSAction struct {
	Version              string      `json:"version"`
	Phase                string      `json:"phase"`
	ThreeDSServerTransID string      `json:"three_ds_server_trans_id,omitempty"`
	CompletionEndpoint   string      `json:"completion_endpoint,omitempty"`
	Submit               BrowserPost `json:"submit"`
}

type BrowserPost struct {
	Method string             `json:"method"`
	URL    string             `json:"url"`
	Target string             `json:"target"`
	Fields []BrowserPostField `json:"fields"`
}

type BrowserPostField struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

type ChargeSavedCardRequest struct {
	Amount      int64    `json:"amount"`
	Currency    Currency `json:"currency"`
	CardTokenID string   `json:"card_token_id"`
	CustomerID  string   `json:"customer_id"`
	// CaptureMode is OneStage (default, debits at once) or TwoStage (only holds the
	// amount until capture or void; an uncaptured hold is voided after 72 hours).
	CaptureMode   CaptureMode       `json:"capture_mode,omitempty"`
	ExternalID    string            `json:"external_id,omitempty"`
	Description   string            `json:"description,omitempty"`
	Metadata      map[string]string `json:"metadata,omitempty"`
	CustomerEmail string            `json:"customer_email,omitempty"`
	CustomerPhone string            `json:"customer_phone,omitempty"`
	MerchantINN   string            `json:"merchant_inn,omitempty"`
	// StoredCredentialReason is the merchant-initiated transaction reason:
	// "unscheduled_cof" or "recurring". Omit for unscheduled COF.
	StoredCredentialReason string `json:"stored_credential_reason,omitempty"`
	// RecurringFrequencyDays is required (minimum 1) when StoredCredentialReason is "recurring".
	RecurringFrequencyDays int `json:"recurring_frequency_days,omitempty"`
	// RecurringExpiry is an optional recurring authorization expiry date, YYYYMMDD.
	RecurringExpiry string `json:"recurring_expiry,omitempty"`
	// BrowserInfo is for a charge made while the buyer is present.
	BrowserInfo *CardBrowserInfo `json:"browser_info,omitempty"`
	FiscalItems []FiscalItem     `json:"fiscal_items,omitempty"`
}

type CompleteThreeDSMethodRequest struct {
	CompletionIndicator  string           `json:"completion_indicator"`
	ThreeDSServerTransID string           `json:"three_ds_server_trans_id"`
	BrowserInfo          *CardBrowserInfo `json:"browser_info,omitempty"`
}

type AvailablePaymentMethod struct {
	Method            PaymentMethod `json:"method"`
	DisplayName       string        `json:"display_name"`
	IsActive          bool          `json:"is_active"`
	UnavailableReason string        `json:"unavailable_reason,omitempty"`
	IconURL           string        `json:"icon_url,omitempty"`
	// SupportedCurrencies are the currencies the method can be paid in right now
	// (sorted), computed from the routes that can run at this moment. Empty when
	// IsActive is false. A payment in another currency is refused with
	// currency_not_allowed. It is the payment currency; there is no conversion.
	SupportedCurrencies []Currency `json:"supported_currencies,omitempty"`
	SupportedCountries  []string   `json:"supported_countries,omitempty"`
	// AnyCountry is true when a route of the method has no payer-country restriction.
	// Nil together with empty SupportedCountries means the coverage is unknown.
	AnyCountry *bool `json:"any_country,omitempty"`
	// CurrencyCoverage is the payer-country coverage per supported currency.
	CurrencyCoverage []CurrencyCoverage `json:"currency_coverage,omitempty"`
	PayerInput       *PayerInput        `json:"payer_input,omitempty"`
	// CardEntry is present for a card method paid through Hosted Fields.
	CardEntry *CardEntry `json:"card_entry,omitempty"`
	// AmountLimits are the limits per currency; empty for a method without published limits.
	AmountLimits []AmountLimit `json:"amount_limits,omitempty"`
	// Deprecated: never populated; use AmountLimits.
	MinAmount *int64 `json:"min_amount,omitempty"`
	// Deprecated: never populated; use AmountLimits.
	MaxAmount           *int64 `json:"max_amount,omitempty"`
	SandboxRequirements string `json:"sandbox_requirements,omitempty"`
	// Capabilities is what the routes behind the method can do; nil when the API
	// has no capability data. A discovery hint, not a guarantee.
	Capabilities *MethodCapabilities `json:"capabilities,omitempty"`
}

// AmountLimit bounds are in minor units of Currency; nil means no such bound.
type AmountLimit struct {
	Currency   Currency `json:"currency"`
	MinAmount  *int64   `json:"min_amount,omitempty"`
	MaxAmount  *int64   `json:"max_amount,omitempty"`
	AmountStep *int64   `json:"amount_step,omitempty"`
}

type CurrencyCoverage struct {
	Currency           Currency `json:"currency"`
	SupportedCountries []string `json:"supported_countries"`
	AnyCountry         bool     `json:"any_country"`
}

type CardEntry struct {
	// RequiredBuyerFields are the buyer data the method needs, by request field name.
	RequiredBuyerFields []string `json:"required_buyer_fields"`
}

// MethodCapabilities mirrors the public method-capabilities schema. Every field
// is optional and empty when unknown (empty is not "none"). The aggregate
// fields take "all", "some" or "none"; unknown future values must be treated
// as absent.
type MethodCapabilities struct {
	Refund          string `json:"refund,omitempty"`
	PartialRefund   string `json:"partial_refund,omitempty"`
	TwoStage        string `json:"two_stage,omitempty"`
	PartialCapture  string `json:"partial_capture,omitempty"`
	SaveCard        string `json:"save_card,omitempty"`
	SavedCardCharge string `json:"saved_card_charge,omitempty"`
	// Interaction: card_entry, redirect, payer_input, instructions, qr_code, app_redirect or wallet_token.
	Interaction string `json:"interaction,omitempty"`
	// ThreeDS: embedded or redirect, for card_entry only.
	ThreeDS string `json:"three_ds,omitempty"`
	// Interactions lists every distinct interaction of the routes matching the
	// discovery filters; narrow currency/payer_country to get the one a payment uses.
	Interactions []string `json:"interactions,omitempty"`
	// PayerFields: all, some or none of the matching routes need RequiredPayerFields.
	PayerFields string `json:"payer_fields,omitempty"`
	// RequiredPayerFields are buyer fields at least one matching route requires
	// (customer_email, customer_name, customer_phone, billing.line1, billing.city,
	// billing.post_code, billing.country). Unknown values must be ignored.
	RequiredPayerFields []string `json:"required_payer_fields,omitempty"`
	// ReturnURLPolicy: required, optional or unsupported.
	ReturnURLPolicy string `json:"return_url_policy,omitempty"`
}

type CreateLinkRequest struct {
	LinkType string `json:"link_type"`
	// Amount is in minor units. Zero lets the buyer of a one_time or reusable link
	// enter it; an invoice link takes it from Items. A recurring link and an invoice
	// link without items need a positive amount.
	Amount   int64    `json:"amount"`
	Currency Currency `json:"currency"`
	// Deprecated: the API refuses a non-blank value with invalid_request; Arc Pay writes the text.
	Description   string `json:"description,omitempty"`
	Environment   string `json:"environment,omitempty"`
	MaxUses       *int   `json:"max_uses,omitempty"`
	ExpiresAt     string `json:"expires_at,omitempty"`
	CustomerName  string `json:"customer_name,omitempty"`
	CustomerID    string `json:"customer_id,omitempty"`
	CustomerEmail string `json:"customer_email,omitempty"`
	DueDate       string `json:"due_date,omitempty"`
	RedirectURL   string `json:"redirect_url,omitempty"`
	// CallbackURL is the webhook endpoint of payments created from this link.
	CallbackURL string `json:"callback_url,omitempty"`
	// Deprecated: use CallbackURL. The API accepts both.
	WebhookURL         string              `json:"webhook_url,omitempty"`
	ExternalOrderID    string              `json:"external_order_id,omitempty"`
	Metadata           map[string]string   `json:"metadata,omitempty"`
	CaptureMode        CaptureMode         `json:"capture_mode"`
	AutocompletionDate string              `json:"autocompletion_date,omitempty"`
	Locale             string              `json:"locale,omitempty"`
	PaymentMethods     []LinkPaymentMethod `json:"payment_methods"`
	Items              []LinkItem          `json:"items,omitempty"`
	TrialItems         []LinkItem          `json:"trial_items,omitempty"`
	BillingConfig      *BillingConfig      `json:"billing_config,omitempty"`
}

type BillingConfig struct {
	IntervalType  string `json:"interval_type,omitempty"`
	IntervalCount int    `json:"interval_count,omitempty"`
	TrialDays     int    `json:"trial_days,omitempty"`
	TrialPrice    int64  `json:"trial_price,omitempty"`
}

type LinkPaymentMethod struct {
	Method      PaymentMethod `json:"method"`
	DisplayName string        `json:"display_name,omitempty"`
}

type LinkItem struct {
	Name          string `json:"name,omitempty"`
	Quantity      string `json:"quantity,omitempty"`
	UnitPrice     int64  `json:"unit_price,omitempty"`
	VATRate       int    `json:"vat_rate,omitempty"`
	PaymentObject string `json:"payment_object,omitempty"`
	PaymentMethod string `json:"payment_method,omitempty"`
	Measure       string `json:"measure,omitempty"`
	ItemCode      string `json:"item_code,omitempty"`
}

type Link struct {
	ID              string              `json:"id"`
	TenantID        string              `json:"tenant_id,omitempty"`
	OrganizationID  string              `json:"organization_id,omitempty"`
	ShortCode       string              `json:"short_code"`
	LinkType        string              `json:"link_type"`
	Status          string              `json:"status"`
	Environment     string              `json:"environment"`
	Amount          int64               `json:"amount"`
	Currency        Currency            `json:"currency"`
	CreatedAt       string              `json:"created_at,omitempty"`
	UpdatedAt       string              `json:"updated_at,omitempty"`
	Description     string              `json:"description,omitempty"`
	URL             string              `json:"url"`
	MaxUses         *int                `json:"max_uses,omitempty"`
	UsesCount       int                 `json:"uses_count,omitempty"`
	ExpiresAt       string              `json:"expires_at,omitempty"`
	CustomerName    string              `json:"customer_name,omitempty"`
	CustomerID      string              `json:"customer_id,omitempty"`
	CustomerEmail   string              `json:"customer_email,omitempty"`
	DueDate         string              `json:"due_date,omitempty"`
	ExternalOrderID string              `json:"external_order_id,omitempty"`
	PaymentMethods  []LinkPaymentMethod `json:"payment_methods"`
	RedirectURL     string              `json:"redirect_url,omitempty"`
	CallbackURL     string              `json:"callback_url,omitempty"`
	// Deprecated: use CallbackURL.
	WebhookURL         string            `json:"webhook_url,omitempty"`
	Items              []LinkItem        `json:"items,omitempty"`
	TrialItems         []LinkItem        `json:"trial_items,omitempty"`
	BillingConfig      *BillingConfig    `json:"billing_config,omitempty"`
	Metadata           map[string]string `json:"metadata,omitempty"`
	CaptureMode        CaptureMode       `json:"capture_mode"`
	AutocompletionDate string            `json:"autocompletion_date,omitempty"`
	Locale             string            `json:"locale,omitempty"`
}

type CreateCheckoutSessionRequest struct {
	Amount      int64    `json:"amount"`
	Currency    Currency `json:"currency"`
	Description string   `json:"description,omitempty"`
	// PaymentMethods may be left nil: the session then offers every available method.
	PaymentMethods     []LinkPaymentMethod `json:"payment_methods,omitzero"`
	CaptureMode        CaptureMode         `json:"capture_mode"`
	SuccessURL         string              `json:"success_url,omitempty"`
	FailURL            string              `json:"fail_url,omitempty"`
	CancelURL          string              `json:"cancel_url,omitempty"`
	CustomerEmail      string              `json:"customer_email,omitempty"`
	CustomerID         string              `json:"customer_id,omitempty"`
	ExternalID         string              `json:"external_id,omitempty"`
	Metadata           map[string]string   `json:"metadata,omitempty"`
	FiscalItems        []FiscalItem        `json:"fiscal_items,omitempty"`
	AutocompletionDate string              `json:"autocompletion_date,omitempty"`
	Locale             string              `json:"locale,omitempty"`
	MerchantINN        string              `json:"merchant_inn,omitempty"`
	// PayerCountry is preselected on the hosted page (upper-case ISO 3166-1 alpha-2).
	PayerCountry string `json:"payer_country,omitempty"`
}

type CheckoutSession struct {
	ID  string `json:"id"`
	URL string `json:"url"`
}

// CheckoutSessionStatus is the lifecycle of a hosted checkout session: pending, processing,
// requires_3ds, completed, failed or canceled. Treat an unknown value as in progress.
type CheckoutSessionStatus string

// CheckoutSessionPayment is one payment of a hosted checkout session.
type CheckoutSessionPayment struct {
	ID string `json:"id"`
	// Attempt is the attempt number within the session, from 1.
	Attempt int           `json:"attempt,omitempty"`
	Status  PaymentStatus `json:"status"`
	// Amount is in minor units of Currency.
	Amount    int64    `json:"amount"`
	Currency  Currency `json:"currency"`
	CreatedAt string   `json:"created_at"`
}

// CheckoutSessionDetails is the result of GET /checkout/sessions/{id}: what was sent when the
// session was created plus its progress. A session lives 6 hours; after ExpiresAt the read
// returns 404. The session status is not a payment status: confirm money with PaymentStatus
// and GetPayment.
type CheckoutSessionDetails struct {
	ID            string                `json:"id"`
	Status        CheckoutSessionStatus `json:"status"`
	Amount        int64                 `json:"amount"`
	Currency      Currency              `json:"currency"`
	Description   string                `json:"description,omitempty"`
	ExternalID    string                `json:"external_id,omitempty"`
	SuccessURL    string                `json:"success_url,omitempty"`
	FailURL       string                `json:"fail_url,omitempty"`
	CancelURL     string                `json:"cancel_url,omitempty"`
	Locale        string                `json:"locale,omitempty"`
	PaymentID     string                `json:"payment_id,omitempty"`
	PaymentStatus PaymentStatus         `json:"payment_status,omitempty"`
	// Payments is every payment of the session, oldest first; nil when the list could not be read.
	Payments  []CheckoutSessionPayment `json:"payments,omitempty"`
	Metadata  map[string]string        `json:"metadata,omitempty"`
	CreatedAt string                   `json:"created_at"`
	ExpiresAt string                   `json:"expires_at"`
}

// ListPaymentsQuery is the query of GET /payments. Every filter takes a single value;
// zero values are not sent.
type ListPaymentsQuery struct {
	Cursor         string
	PageSize       int
	Status         PaymentStatus
	PaymentMethod  PaymentMethod
	BankCode       string
	DeclineCode    string
	PaymentFlowID  string
	OrganizationID string
	// Currency is required when AmountMin or AmountMax is set.
	Currency Currency
	// AmountMin and AmountMax are inclusive bounds in minor units.
	AmountMin *int64
	AmountMax *int64
	Search    string
	// DateFrom is inclusive and DateTo exclusive, RFC 3339.
	DateFrom string
	DateTo   string
}

type ListAvailablePaymentMethodsQuery struct {
	Environment string
	// Currency limits the list to methods for this upper-case ISO 4217 currency.
	Currency Currency
	// PayerCountry limits the list to methods with a route serving this upper-case
	// ISO 3166-1 alpha-2 payer country.
	PayerCountry string
}

// PaymentMethodsSummaryMethod is one payment method inside the summary.
type PaymentMethodsSummaryMethod struct {
	Method      PaymentMethod `json:"method"`
	DisplayName string        `json:"display_name"`
	IsActive    bool          `json:"is_active"`
	Interaction string        `json:"interaction,omitempty"`
}

// PaymentMethodsSummaryCountry lists the methods of one payer country.
type PaymentMethodsSummaryCountry struct {
	Country string                        `json:"country"`
	Methods []PaymentMethodsSummaryMethod `json:"methods"`
}

// PaymentMethodsSummaryCurrency is one currency the shop can accept.
type PaymentMethodsSummaryCurrency struct {
	Currency Currency `json:"currency"`
	// MinorUnitExponent: amount = price * 10^exponent (GHS 2, XOF 0).
	MinorUnitExponent *int                           `json:"minor_unit_exponent,omitempty"`
	MethodsCount      int                            `json:"methods_count"`
	Countries         []PaymentMethodsSummaryCountry `json:"countries"`
	AnyCountryMethods []PaymentMethodsSummaryMethod  `json:"any_country_methods"`
}

// PaymentMethodsSummaryCountryIndex is the reverse index by payer country.
type PaymentMethodsSummaryCountryIndex struct {
	Country      string     `json:"country"`
	Currencies   []Currency `json:"currencies"`
	MethodsCount int        `json:"methods_count"`
}

// PaymentMethodsSummaryEmpty explains an answer without methods.
type PaymentMethodsSummaryEmpty struct {
	// Reason is no_methods_configured, currency_not_available,
	// country_not_available or currency_country_mismatch.
	Reason              string     `json:"reason"`
	Message             string     `json:"message"`
	AvailableCurrencies []Currency `json:"available_currencies"`
	AvailableCountries  []string   `json:"available_countries"`
}

// PaymentMethodsSummaryFilter echoes the filters of the request.
type PaymentMethodsSummaryFilter struct {
	Currency     Currency `json:"currency,omitempty"`
	PayerCountry string   `json:"payer_country,omitempty"`
}

// PaymentMethodsSummary is the answer of GET /payment-methods/summary.
type PaymentMethodsSummary struct {
	Environment     string                              `json:"environment"`
	Filter          *PaymentMethodsSummaryFilter        `json:"filter,omitempty"`
	MethodsCount    int                                 `json:"methods_count"`
	Currencies      []PaymentMethodsSummaryCurrency     `json:"currencies"`
	Countries       []PaymentMethodsSummaryCountryIndex `json:"countries"`
	InactiveMethods []PaymentMethodsSummaryMethod       `json:"inactive_methods"`
	Empty           *PaymentMethodsSummaryEmpty         `json:"empty,omitempty"`
}

// PayerInput lists what the payer enters for a method approved on the payer's own device.
type PayerInput struct {
	CustomerAction string            `json:"customer_action"`
	Fields         []PayerInputField `json:"fields"`
}

type PayerInputField struct {
	Name      string `json:"name"`
	Type      string `json:"type"`
	Required  bool   `json:"required"`
	Label     string `json:"label,omitempty"`
	Pattern   string `json:"pattern,omitempty"`
	MinLength *int   `json:"min_length,omitempty"`
	MaxLength *int   `json:"max_length,omitempty"`
	Example   string `json:"example,omitempty"`
}
