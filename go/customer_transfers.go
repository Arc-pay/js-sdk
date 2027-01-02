package arcpay

import (
	"context"
	"net/http"
	"net/url"
)

// CustomerTransferRail is a payout rail; bank capabilities decide which are available.
type CustomerTransferRail string

const (
	RailCardOCT     CustomerTransferRail = "card_oct"
	RailCardAFT     CustomerTransferRail = "card_aft"
	RailSBPB2C      CustomerTransferRail = "sbp_b2c"
	RailBankAccount CustomerTransferRail = "bank_account"
)

type CustomerTransferStatus string

const (
	TransferCreated        CustomerTransferStatus = "created"
	TransferReserved       CustomerTransferStatus = "reserved"
	TransferBankChecked    CustomerTransferStatus = "bank_checked"
	TransferBankProcessing CustomerTransferStatus = "bank_processing"
	TransferCompleted      CustomerTransferStatus = "completed"
	TransferFailed         CustomerTransferStatus = "failed"
	TransferCanceled       CustomerTransferStatus = "canceled"
	TransferOutcomeUnknown CustomerTransferStatus = "outcome_unknown"
	TransferReturned       CustomerTransferStatus = "returned"
)

// PayoutPartyProfile is optional identity metadata; personal data, do not log it.
type PayoutPartyProfile struct {
	FirstName          string `json:"first_name,omitempty"`
	MiddleName         string `json:"middle_name,omitempty"`
	LastName           string `json:"last_name,omitempty"`
	Street             string `json:"street,omitempty"`
	City               string `json:"city,omitempty"`
	StateCode          string `json:"state_code,omitempty"`
	Country            string `json:"country,omitempty"`
	PostalCode         string `json:"postal_code,omitempty"`
	Phone              string `json:"phone,omitempty"`
	DateOfBirth        string `json:"date_of_birth,omitempty"`
	IdentityType       string `json:"identity_type,omitempty"`
	IdentityID         string `json:"identity_id,omitempty"`
	IdentityCountry    string `json:"identity_country,omitempty"`
	IdentityExpiryDate string `json:"identity_expiry_date,omitempty"`
	Nationality        string `json:"nationality,omitempty"`
	CountryOfBirth     string `json:"country_of_birth,omitempty"`
}

type CustomerTransferPayer struct {
	PayerAccount   string `json:"payer_account,omitempty"`
	PayerINN       string `json:"payer_inn,omitempty"`
	IncomeTypeCode string `json:"income_type_code,omitempty"`
}

type CreateCustomerTransferSessionRequest struct {
	// Amount is in minor units.
	Amount   int64    `json:"amount"`
	Currency Currency `json:"currency"`
	// ExternalID is your order reference. Send it or ExternalReference.
	ExternalID string `json:"external_id,omitempty"`
	// Deprecated: use ExternalID. The API accepts both.
	ExternalReference string                 `json:"external_reference,omitempty"`
	PurposeCode       string                 `json:"purpose_code,omitempty"`
	CustomerReference string                 `json:"customer_reference,omitempty"`
	Description       string                 `json:"description,omitempty"`
	SuccessURL        string                 `json:"success_url,omitempty"`
	FailURL           string                 `json:"fail_url,omitempty"`
	CallbackURL       string                 `json:"callback_url,omitempty"`
	AllowedRails      []CustomerTransferRail `json:"allowed_rails,omitempty"`
	ExpiresInHours    int                    `json:"expires_in_hours,omitempty"`
	RecipientPhone    string                 `json:"recipient_phone,omitempty"`
	RecipientEmail    string                 `json:"recipient_email,omitempty"`
	RecipientProfile  *PayoutPartyProfile    `json:"recipient_profile,omitempty"`
	SenderProfile     *PayoutPartyProfile    `json:"sender_profile,omitempty"`
	Payer             *CustomerTransferPayer `json:"payer,omitempty"`
}

type CustomerTransferSessionCard struct {
	CardMask   string `json:"card_mask,omitempty"`
	CardScheme string `json:"card_scheme,omitempty"`
}

// CustomerTransferSession is a hosted payout session. Its status fields are open:
// unknown values can appear later.
type CustomerTransferSession struct {
	SessionID   string   `json:"session_id"`
	Amount      int64    `json:"amount"`
	SourceDebit int64    `json:"source_debit"`
	Fee         int64    `json:"fee"`
	Currency    Currency `json:"currency"`
	PurposeCode string   `json:"purpose_code"`
	Status      string   `json:"status"`
	Environment string   `json:"environment"`
	ExpiresAt   string   `json:"expires_at"`
	HostedURL   string   `json:"hosted_url,omitempty"`
	ExternalID  string   `json:"external_id,omitempty"`
	// Deprecated: use ExternalID.
	ExternalReference            string                       `json:"external_reference,omitempty"`
	CustomerReference            string                       `json:"customer_reference,omitempty"`
	DisbursementID               string                       `json:"disbursement_id,omitempty"`
	AllowedRails                 []CustomerTransferRail       `json:"allowed_rails,omitempty"`
	ResolvedRails                []CustomerTransferRail       `json:"resolved_rails,omitempty"`
	Rail                         CustomerTransferRail         `json:"rail,omitempty"`
	Description                  string                       `json:"description,omitempty"`
	OTPRequired                  bool                         `json:"otp_required,omitempty"`
	OTPStatus                    string                       `json:"otp_status,omitempty"`
	DisbursementStatus           CustomerTransferStatus       `json:"disbursement_status,omitempty"`
	ReservationStatus            string                       `json:"reservation_status,omitempty"`
	ManualReconciliationRequired bool                         `json:"manual_reconciliation_required,omitempty"`
	RetryPolicy                  string                       `json:"retry_policy,omitempty"`
	FailureReason                string                       `json:"failure_reason,omitempty"`
	NextCheckAt                  string                       `json:"next_check_at,omitempty"`
	MerchantName                 string                       `json:"merchant_name,omitempty"`
	RecipientPhoneMask           string                       `json:"recipient_phone_mask,omitempty"`
	SuccessURL                   string                       `json:"success_url,omitempty"`
	FailURL                      string                       `json:"fail_url,omitempty"`
	CreatedAt                    string                       `json:"created_at,omitempty"`
	UpdatedAt                    string                       `json:"updated_at,omitempty"`
	Version                      int64                        `json:"version,omitempty"`
	BoundRecipientFields         []string                     `json:"bound_recipient_fields,omitempty"`
	Card                         *CustomerTransferSessionCard `json:"card,omitempty"`
}

type CreateCustomerDisbursementRequest struct {
	// Amount is in minor units.
	Amount      int64    `json:"amount"`
	Currency    Currency `json:"currency"`
	PurposeCode string   `json:"purpose_code,omitempty"`
	// CardTokenID is a payout recipient token, never a PAN.
	CardTokenID string `json:"card_token_id"`
	ExternalID  string `json:"external_id,omitempty"`
	// Deprecated: use ExternalID. The API accepts both.
	ExternalReference string              `json:"external_reference,omitempty"`
	CustomerReference string              `json:"customer_reference,omitempty"`
	Description       string              `json:"description,omitempty"`
	BankBackref       string              `json:"bank_backref,omitempty"`
	RecipientEmail    string              `json:"recipient_email,omitempty"`
	RecipientPhone    string              `json:"recipient_phone,omitempty"`
	RecipientProfile  *PayoutPartyProfile `json:"recipient_profile,omitempty"`
	SenderProfile     *PayoutPartyProfile `json:"sender_profile,omitempty"`
}

// CreateCustomerSbpDisbursementRequest is a direct SBP transfer to a phone number.
// The route, source and payer authority are server-owned.
type CreateCustomerSbpDisbursementRequest struct {
	// Amount is in kopecks (minor units of RUB).
	Amount   int64    `json:"amount"`
	Currency Currency `json:"currency"`
	// RecipientBankMemberID is the MemberID of ListCustomerSbpBanks, sent as returned.
	RecipientBankMemberID string `json:"recipient_bank_member_id"`
	// RecipientPhone is E.164: a leading plus and 10 to 15 digits.
	RecipientPhone string `json:"recipient_phone"`
	// RecipientPAM is the masked recipient name as the bank shows it. Optional: a transfer is paid without
	// it. When sent it is checked against the mask the bank returns for the phone, and a mismatch refuses
	// the transfer before any money moves. The transfer carries the bank's mask as RecipientPAM.
	RecipientPAM string `json:"recipient_pam,omitempty"`
	PurposeCode  string `json:"purpose_code,omitempty"`
	ExternalID   string `json:"external_id,omitempty"`
	// Deprecated: use ExternalID. The API accepts both.
	ExternalReference string              `json:"external_reference,omitempty"`
	CustomerReference string              `json:"customer_reference,omitempty"`
	Description       string              `json:"description,omitempty"`
	RecipientProfile  *PayoutPartyProfile `json:"recipient_profile,omitempty"`
}

// CustomerSbpBank is a bank the SBP payout route of the account can pay to.
type CustomerSbpBank struct {
	// MemberID is passed as RecipientBankMemberID.
	MemberID      string   `json:"member_id"`
	MemberName    string   `json:"member_name"`
	MemberNameRus string   `json:"member_name_rus,omitempty"`
	BIC           string   `json:"bic,omitempty"`
	EffectiveDate string   `json:"effective_date,omitempty"`
	Scenarios     []string `json:"scenarios,omitempty"`
}

type CustomerSbpBankList struct {
	Banks       []CustomerSbpBank `json:"banks"`
	LastUpdated string            `json:"last_updated,omitempty"`
}

type CancelCustomerDisbursementRequest struct {
	// ExpectedVersion is the version read from the transfer.
	ExpectedVersion int64  `json:"expected_version"`
	Reason          string `json:"reason,omitempty"`
}

type CustomerDisbursement struct {
	DisbursementID string `json:"disbursement_id"`
	Version        int64  `json:"version,omitempty"`
	ExternalID     string `json:"external_id,omitempty"`
	// Deprecated: use ExternalID.
	ExternalReference string                 `json:"external_reference,omitempty"`
	CustomerReference string                 `json:"customer_reference,omitempty"`
	RecipientRef      string                 `json:"recipient_reference,omitempty"`
	Amount            int64                  `json:"amount"`
	SourceDebit       int64                  `json:"source_debit"`
	Fee               int64                  `json:"fee"`
	Currency          Currency               `json:"currency"`
	PurposeCode       string                 `json:"purpose_code,omitempty"`
	Description       string                 `json:"description,omitempty"`
	Status            CustomerTransferStatus `json:"status"`
	Rail              CustomerTransferRail   `json:"rail"`
	ProviderOpID      string                 `json:"provider_operation_id,omitempty"`
	FailedReason      string                 `json:"failed_reason,omitempty"`
	// DeclineCode is the machine-readable reason of a failed or returned transfer,
	// from the payment decline_code vocabulary; treat an unknown value as a generic
	// refusal.
	DeclineCode string `json:"decline_code,omitempty"`
	// ReplacedByDisbursementID is set on a canceled transfer that a session replaced:
	// the payout continues in that transfer.
	ReplacedByDisbursementID string `json:"replaced_by_disbursement_id,omitempty"`
	// BankBackref is the bank_backref sent when the transfer was created.
	BankBackref string `json:"bank_backref,omitempty"`
	// RetryPolicy is do_not_retry, retry_later, change_details, contact_support or
	// reconcile_first.
	RetryPolicy                  string `json:"retry_policy,omitempty"`
	ManualReconciliationRequired bool   `json:"manual_reconciliation_required,omitempty"`
	NextCheckAt                  string `json:"next_check_at,omitempty"`
	BankRRN                      string `json:"bank_rrn,omitempty"`
	BankInternalRef              string `json:"bank_internal_ref,omitempty"`
	BankAuthCode                 string `json:"bank_auth_code,omitempty"`
	CardMask                     string `json:"card_mask,omitempty"`
	// RecipientPAM is the recipient name mask the bank returned for an SBP transfer.
	RecipientPAM string `json:"recipient_pam,omitempty"`
	// RecipientDestinationMask is the masked recipient phone, wallet or account of a non-card rail.
	RecipientDestinationMask string `json:"recipient_destination_mask,omitempty"`
	CreatedAt                string `json:"created_at"`
	UpdatedAt                string `json:"updated_at"`
	CompletedAt              string `json:"completed_at,omitempty"`
}

type CustomerDisbursementList struct {
	Disbursements []CustomerDisbursement `json:"disbursements"`
	NextCursor    string                 `json:"next_cursor,omitempty"`
}

// ListCustomerDisbursementsQuery zero values are not sent.
type ListCustomerDisbursementsQuery struct {
	Cursor string
	Limit  int
	Status CustomerTransferStatus
}

// CustomerTransferCard is a stored payout recipient card.
type CustomerTransferCard struct {
	CardTokenID       string `json:"card_token_id"`
	CardMask          string `json:"card_mask"`
	CardScheme        string `json:"card_scheme"`
	CustomerReference string `json:"customer_reference"`
	CreatedAt         string `json:"created_at"`
	// ExpiresAt is the end of the token storage period, not the card expiry.
	ExpiresAt string `json:"expires_at,omitempty"`
}

type CustomerTransferCardList struct {
	Cards []CustomerTransferCard `json:"cards"`
}

type CustomerTransferCardsQuery struct {
	// CustomerReference is the reference the cards were tokenized for.
	CustomerReference string
}

type CreateCustomerTransferCardSetupRequest struct {
	// CustomerReference is your recipient id; it must not start with "anon-".
	CustomerReference string `json:"customer_reference"`
	// AllowedOrigin is the exact https origin of the page that mounts Elements.
	AllowedOrigin string `json:"allowed_origin"`
}

type CustomerTransferCardSetupCard struct {
	CardTokenID string `json:"card_token_id"`
	CardMask    string `json:"card_mask"`
	CardScheme  string `json:"card_scheme"`
	ExpiresAt   string `json:"expires_at,omitempty"`
}

type CustomerTransferCardSetup struct {
	CardSetupID string `json:"card_setup_id"`
	// Status is created, completed or expired; unknown values can appear later.
	Status            string                         `json:"status"`
	CustomerReference string                         `json:"customer_reference"`
	AllowedOrigin     string                         `json:"allowed_origin"`
	CreatedAt         string                         `json:"created_at"`
	ExpiresAt         string                         `json:"expires_at"`
	CompletedAt       string                         `json:"completed_at,omitempty"`
	Card              *CustomerTransferCardSetupCard `json:"card,omitempty"`
}

func (c *Client) CreateCustomerTransferSession(ctx context.Context, body CreateCustomerTransferSessionRequest, opts IdempotencyOptions) (CustomerTransferSession, error) {
	var out CustomerTransferSession
	err := c.request(ctx, http.MethodPost, "/customer-transfer-sessions", body, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

func (c *Client) CreateCustomerDisbursement(ctx context.Context, body CreateCustomerDisbursementRequest, opts IdempotencyOptions) (CustomerDisbursement, error) {
	var out CustomerDisbursement
	err := c.request(ctx, http.MethodPost, "/customer-disbursements", body, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

// CreateCustomerSbpDisbursement sends an SBP transfer to a phone number; take
// RecipientBankMemberID from ListCustomerSbpBanks.
func (c *Client) CreateCustomerSbpDisbursement(ctx context.Context, body CreateCustomerSbpDisbursementRequest, opts IdempotencyOptions) (CustomerDisbursement, error) {
	var out CustomerDisbursement
	err := c.request(ctx, http.MethodPost, "/customer-disbursements/sbp", body, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

// ListCustomerSbpBanks returns the banks the SBP payout route of the account can pay to.
func (c *Client) ListCustomerSbpBanks(ctx context.Context, opts RequestOptions) (CustomerSbpBankList, error) {
	var out CustomerSbpBankList
	err := c.request(ctx, http.MethodGet, "/customer-disbursements/sbp/banks", nil, "", opts.Timeout, &out)
	return out, err
}

func (c *Client) GetCustomerDisbursement(ctx context.Context, disbursementID string, opts RequestOptions) (CustomerDisbursement, error) {
	var out CustomerDisbursement
	err := c.request(ctx, http.MethodGet, "/customer-disbursements/"+url.PathEscape(disbursementID), nil, "", opts.Timeout, &out)
	return out, err
}

func (c *Client) ListCustomerDisbursements(ctx context.Context, query ListCustomerDisbursementsQuery, opts RequestOptions) (CustomerDisbursementList, error) {
	var out CustomerDisbursementList
	values := pageValues(query.Limit, query.Cursor)
	if query.Status != "" {
		values.Set("status", string(query.Status))
	}
	err := c.request(ctx, http.MethodGet, appendQuery("/customer-disbursements", values), nil, "", opts.Timeout, &out)
	return out, err
}

// RefreshCustomerDisbursement refreshes the status of a transfer. It is not retried.
func (c *Client) RefreshCustomerDisbursement(ctx context.Context, disbursementID string, opts RequestOptions) (CustomerDisbursement, error) {
	var out CustomerDisbursement
	path := "/customer-disbursements/" + url.PathEscape(disbursementID) + "/refresh"
	err := c.send(ctx, http.MethodPost, path, nil, "", opts.Timeout, &out)
	return out, err
}

func (c *Client) CancelCustomerDisbursement(ctx context.Context, disbursementID string, body CancelCustomerDisbursementRequest, opts IdempotencyOptions) (CustomerDisbursement, error) {
	var out CustomerDisbursement
	path := "/customer-disbursements/" + url.PathEscape(disbursementID) + "/cancel"
	err := c.request(ctx, http.MethodPost, path, body, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

func (c *Client) ListCustomerTransferCards(ctx context.Context, query CustomerTransferCardsQuery, opts RequestOptions) (CustomerTransferCardList, error) {
	var out CustomerTransferCardList
	if err := requireNonBlank(query.CustomerReference, "customer_reference"); err != nil {
		return out, err
	}
	path := appendQuery("/customer-transfer-cards", url.Values{"customer_reference": {query.CustomerReference}})
	err := c.request(ctx, http.MethodGet, path, nil, "", opts.Timeout, &out)
	return out, err
}

func (c *Client) GetCustomerTransferCard(ctx context.Context, cardTokenID string, query CustomerTransferCardsQuery, opts RequestOptions) (CustomerTransferCard, error) {
	var out CustomerTransferCard
	if err := requireNonBlank(query.CustomerReference, "customer_reference"); err != nil {
		return out, err
	}
	path := appendQuery("/customer-transfer-cards/"+url.PathEscape(cardTokenID), url.Values{"customer_reference": {query.CustomerReference}})
	err := c.request(ctx, http.MethodGet, path, nil, "", opts.Timeout, &out)
	return out, err
}

// CreateCustomerTransferCardSetup creates a 30-minute browser card setup for a payout
// recipient. The merchant page finishes it with Elements tokenizeRecipientCard; confirm
// the card through the customer_transfer_card_setup.completed webhook or
// GetCustomerTransferCardSetup.
func (c *Client) CreateCustomerTransferCardSetup(ctx context.Context, body CreateCustomerTransferCardSetupRequest, opts IdempotencyOptions) (CustomerTransferCardSetup, error) {
	var out CustomerTransferCardSetup
	err := c.request(ctx, http.MethodPost, "/customer-transfer-card-setups", body, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

func (c *Client) GetCustomerTransferCardSetup(ctx context.Context, cardSetupID string, opts RequestOptions) (CustomerTransferCardSetup, error) {
	var out CustomerTransferCardSetup
	if err := requireNonBlank(cardSetupID, "card_setup_id"); err != nil {
		return out, err
	}
	err := c.request(ctx, http.MethodGet, "/customer-transfer-card-setups/"+url.PathEscape(cardSetupID), nil, "", opts.Timeout, &out)
	return out, err
}
