package arcpay

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
)

const subscriptionsPath = "/subscriptions"

type SubscriptionStatus string

const (
	SubscriptionTrial    SubscriptionStatus = "trial"
	SubscriptionActive   SubscriptionStatus = "active"
	SubscriptionPastDue  SubscriptionStatus = "past_due"
	SubscriptionPaused   SubscriptionStatus = "paused"
	SubscriptionCanceled SubscriptionStatus = "canceled"
	// Deprecated: the API has no expired subscription status; an ended subscription is canceled.
	SubscriptionExpired SubscriptionStatus = "expired"
)

// ReceiptItem is a receipt line of a payment link or subscription. Every field is
// optional: the bank decides what it needs.
type ReceiptItem = LinkItem

type CreateSubscriptionRequest struct {
	// LinkID is a recurring link template; leave it empty for a direct subscription,
	// which needs Amount, Currency and BillingInterval*.
	LinkID               string   `json:"link_id,omitempty"`
	CustomerID           string   `json:"customer_id"`
	CustomerEmail        string   `json:"customer_email,omitempty"`
	Amount               int64    `json:"amount,omitempty"`
	Currency             Currency `json:"currency,omitempty"`
	BillingIntervalType  string   `json:"billing_interval_type,omitempty"`
	BillingIntervalCount int      `json:"billing_interval_count,omitempty"`
	BillingTrialDays     int      `json:"billing_trial_days,omitempty"`
	BillingTrialPrice    int64    `json:"billing_trial_price,omitempty"`
	// PaymentMethod is bank_card or sbp.
	PaymentMethod PaymentMethod `json:"payment_method"`
	// InitialPaymentID is a captured payment made with SaveCard that pays the first
	// period; direct subscriptions only. Without it the first period is not charged.
	InitialPaymentID string `json:"initial_payment_id,omitempty"`
	// CardTokenID is required for bank_card unless InitialPaymentID is given.
	CardTokenID       string            `json:"card_token_id,omitempty"`
	SBPSubscriptionID string            `json:"sbp_subscription_id,omitempty"`
	SBPMemberID       string            `json:"sbp_member_id,omitempty"`
	SBPBankCode       string            `json:"sbp_bank_code,omitempty"`
	SBPBankTerminalID string            `json:"sbp_bank_terminal_id,omitempty"`
	ExternalID        string            `json:"external_id,omitempty"`
	Metadata          map[string]string `json:"metadata,omitempty"`
	// RetrySchedule is the days between charge attempts of a failed cycle.
	RetrySchedule []int         `json:"retry_schedule,omitempty"`
	Items         []ReceiptItem `json:"items,omitempty"`
	TrialItems    []ReceiptItem `json:"trial_items,omitempty"`
}

type Subscription struct {
	ID             string             `json:"id"`
	LinkID         string             `json:"link_id,omitempty"`
	TenantID       string             `json:"tenant_id"`
	OrganizationID string             `json:"organization_id"`
	Status         SubscriptionStatus `json:"status"`
	Environment    string             `json:"environment"`
	CustomerID     string             `json:"customer_id"`
	// CustomerEmail is empty when the subscription has no buyer email.
	CustomerEmail      string   `json:"customer_email"`
	Amount             int64    `json:"amount"`
	Currency           Currency `json:"currency"`
	IntervalType       string   `json:"interval_type"`
	IntervalCount      int      `json:"interval_count"`
	BillingDay         int      `json:"billing_day"`
	CreatedAt          string   `json:"created_at"`
	CurrentPeriodStart string   `json:"current_period_start,omitempty"`
	CurrentPeriodEnd   string   `json:"current_period_end,omitempty"`
	// NextBillingDate is empty while a cancellation is scheduled.
	NextBillingDate   string            `json:"next_billing_date,omitempty"`
	TrialDays         int               `json:"trial_days,omitempty"`
	TrialPrice        int64             `json:"trial_price,omitempty"`
	TrialEndDate      string            `json:"trial_end_date,omitempty"`
	RetryCount        int               `json:"retry_count,omitempty"`
	MaxRetries        int               `json:"max_retries,omitempty"`
	NextRetryAt       string            `json:"next_retry_at,omitempty"`
	PausedAt          string            `json:"paused_at,omitempty"`
	PauseUntil        string            `json:"pause_until,omitempty"`
	CanceledAt        string            `json:"canceled_at,omitempty"`
	CancelReason      string            `json:"cancel_reason,omitempty"`
	CanceledBy        string            `json:"canceled_by,omitempty"`
	ExternalID        string            `json:"external_id,omitempty"`
	Metadata          map[string]string `json:"metadata,omitempty"`
	PaymentMethod     PaymentMethod     `json:"payment_method"`
	CardTokenID       string            `json:"card_token_id,omitempty"`
	RetrySchedule     []int             `json:"retry_schedule,omitempty"`
	CancelAtPeriodEnd bool              `json:"cancel_at_period_end,omitempty"`
	// Version grows with every change; apply a webhook or a read only when it is
	// greater than yours.
	Version       int64                      `json:"version,omitempty"`
	BillingHold   *BillingHold               `json:"billing_hold,omitempty"`
	PendingUpdate *PendingSubscriptionUpdate `json:"pending_update,omitempty"`
}

// BillingHold stops automatic charges while you collect a payment.
type BillingHold struct {
	ID        string `json:"id"`
	CreatedAt string `json:"created_at"`
	// ExpiresAt is ignored while a payment is bound.
	ExpiresAt string `json:"expires_at"`
	PaymentID string `json:"payment_id,omitempty"`
}

// PendingSubscriptionUpdate waits for the next period; only changed fields are present.
type PendingSubscriptionUpdate struct {
	Amount        *int64        `json:"amount,omitempty"`
	PaymentMethod PaymentMethod `json:"payment_method,omitempty"`
	CardMask      string        `json:"card_mask,omitempty"`
	EffectiveAt   string        `json:"effective_at"`
	CreatedAt     string        `json:"created_at"`
}

type SubscriptionList struct {
	Subscriptions []Subscription `json:"subscriptions"`
	TotalCount    int64          `json:"total_count"`
	NextCursor    string         `json:"next_cursor,omitempty"`
}

// ListSubscriptionsQuery zero values are not sent.
type ListSubscriptionsQuery struct {
	LinkID string
	Status SubscriptionStatus
	// ExternalID is an exact, non-unique merchant reference; nil means no filter and a
	// blank value is refused, so that it never lists everything.
	ExternalID *string
	Limit      int
	Cursor     string
}

type CancelSubscriptionRequest struct {
	CancelReason string `json:"cancel_reason,omitempty"`
	// CancelAtPeriodEnd cancels at the end of the paid period instead of at once.
	CancelAtPeriodEnd bool `json:"cancel_at_period_end,omitempty"`
}

type PauseSubscriptionRequest struct {
	// PauseUntil is the automatic resume time, RFC 3339.
	PauseUntil string `json:"pause_until,omitempty"`
}

type CreateBillingHoldRequest struct {
	// ExpiresIn is the seconds an unbound hold stops charges, 60 to 10800; default 1800.
	ExpiresIn int `json:"expires_in,omitempty"`
}

type BindBillingHoldPaymentRequest struct {
	HoldID    string `json:"hold_id"`
	PaymentID string `json:"payment_id"`
}

type PaySubscriptionRequest struct {
	PaymentID string `json:"payment_id"`
}

type UpdateSubscriptionTermsRequest struct {
	// Apply is now or next_period.
	Apply         string        `json:"apply"`
	Amount        int64         `json:"amount,omitempty"`
	PaymentMethod PaymentMethod `json:"payment_method,omitempty"`
	// CardTokenID and MandatePaymentID are mutually exclusive.
	CardTokenID      string `json:"card_token_id,omitempty"`
	MandatePaymentID string `json:"mandate_payment_id,omitempty"`
	// PaymentID is a captured top-up for a price increase with Apply now; send it with
	// TopUpAmount and ExpectedCurrentPeriodEnd.
	PaymentID                string `json:"payment_id,omitempty"`
	TopUpAmount              int64  `json:"top_up_amount,omitempty"`
	ExpectedCurrentPeriodEnd string `json:"expected_current_period_end,omitempty"`
}

// SubscriptionUpdatedEventData is the data of the subscription.updated webhook event.
type SubscriptionUpdatedEventData struct {
	SubscriptionID string `json:"subscription_id"`
	OrganizationID string `json:"organization_id,omitempty"`
	// Change is accepted, applied or canceled.
	Change        string            `json:"change"`
	Apply         string            `json:"apply"`
	Amount        *int64            `json:"amount,omitempty"`
	Currency      Currency          `json:"currency,omitempty"`
	PaymentMethod PaymentMethod     `json:"payment_method,omitempty"`
	CardMask      string            `json:"card_mask,omitempty"`
	EffectiveAt   string            `json:"effective_at,omitempty"`
	PaymentID     string            `json:"payment_id,omitempty"`
	TopUpAmount   *int64            `json:"top_up_amount,omitempty"`
	ExternalID    string            `json:"external_id,omitempty"`
	Metadata      map[string]string `json:"metadata,omitempty"`
	OccurredAt    string            `json:"occurred_at,omitempty"`
	Version       int64             `json:"version,omitempty"`
}

type BillingCycle struct {
	ID             string `json:"id"`
	SubscriptionID string `json:"subscription_id"`
	// Status is pending, paid, failed or waived.
	Status          string   `json:"status"`
	Amount          int64    `json:"amount"`
	Currency        Currency `json:"currency"`
	PeriodStart     string   `json:"period_start"`
	PeriodEnd       string   `json:"period_end"`
	CreatedAt       string   `json:"created_at"`
	PaymentID       string   `json:"payment_id,omitempty"`
	Attempts        int      `json:"attempts"`
	LastDeclineCode string   `json:"last_decline_code,omitempty"`
}

type BillingCycleList struct {
	Cycles     []BillingCycle `json:"cycles"`
	TotalCount int64          `json:"total_count"`
	NextCursor string         `json:"next_cursor,omitempty"`
}

// ListBillingCyclesQuery zero values are not sent.
type ListBillingCyclesQuery struct {
	Limit  int
	Cursor string
}

func subscriptionPath(subscriptionID, suffix string) string {
	return subscriptionsPath + "/" + url.PathEscape(subscriptionID) + suffix
}

func pageValues(limit int, cursor string) url.Values {
	values := url.Values{}
	if limit > 0 {
		values.Set("limit", strconv.Itoa(limit))
	}
	if cursor != "" {
		values.Set("cursor", cursor)
	}
	return values
}

// subscriptionCommand sends a keyed subscription change.
func (c *Client) subscriptionCommand(ctx context.Context, method, path string, body any, opts IdempotencyOptions) (Subscription, error) {
	var out Subscription
	err := c.request(ctx, method, path, body, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

// subscriptionAction sends a lifecycle change whose contract has no Idempotency-Key;
// it is not retried.
func (c *Client) subscriptionAction(ctx context.Context, path string, body any, opts RequestOptions) (Subscription, error) {
	var out Subscription
	err := c.send(ctx, http.MethodPost, path, body, "", opts.Timeout, &out)
	return out, err
}

func (c *Client) CreateSubscription(ctx context.Context, body CreateSubscriptionRequest, opts IdempotencyOptions) (Subscription, error) {
	return c.subscriptionCommand(ctx, http.MethodPost, subscriptionsPath, body, opts)
}

func (c *Client) GetSubscription(ctx context.Context, subscriptionID string, opts RequestOptions) (Subscription, error) {
	var out Subscription
	err := c.request(ctx, http.MethodGet, subscriptionPath(subscriptionID, ""), nil, "", opts.Timeout, &out)
	return out, err
}

func (c *Client) ListSubscriptions(ctx context.Context, query ListSubscriptionsQuery, opts RequestOptions) (SubscriptionList, error) {
	var out SubscriptionList
	values := pageValues(query.Limit, query.Cursor)
	if query.LinkID != "" {
		values.Set("link_id", query.LinkID)
	}
	if query.Status != "" {
		values.Set("status", string(query.Status))
	}
	if query.ExternalID != nil {
		if err := requireNonBlank(*query.ExternalID, "external_id"); err != nil {
			return out, err
		}
		values.Set("external_id", *query.ExternalID)
	}
	err := c.request(ctx, http.MethodGet, appendQuery(subscriptionsPath, values), nil, "", opts.Timeout, &out)
	return out, err
}

// CancelSubscription cancels at once, or at the end of the paid period with
// CancelAtPeriodEnd.
func (c *Client) CancelSubscription(ctx context.Context, subscriptionID string, body CancelSubscriptionRequest, opts RequestOptions) (Subscription, error) {
	return c.subscriptionAction(ctx, subscriptionPath(subscriptionID, "/cancel"), body, opts)
}

// UncancelSubscription removes a cancellation scheduled for the end of the period.
func (c *Client) UncancelSubscription(ctx context.Context, subscriptionID string, opts RequestOptions) (Subscription, error) {
	return c.subscriptionAction(ctx, subscriptionPath(subscriptionID, "/uncancel"), nil, opts)
}

func (c *Client) PauseSubscription(ctx context.Context, subscriptionID string, body PauseSubscriptionRequest, opts RequestOptions) (Subscription, error) {
	return c.subscriptionAction(ctx, subscriptionPath(subscriptionID, "/pause"), body, opts)
}

func (c *Client) ResumeSubscription(ctx context.Context, subscriptionID string, opts RequestOptions) (Subscription, error) {
	return c.subscriptionAction(ctx, subscriptionPath(subscriptionID, "/resume"), nil, opts)
}

// RetrySubscriptionBilling charges the customer, so the SDK requires the key that the
// API leaves optional.
func (c *Client) RetrySubscriptionBilling(ctx context.Context, subscriptionID string, opts IdempotencyOptions) (BillingCycle, error) {
	var out BillingCycle
	err := c.request(ctx, http.MethodPost, subscriptionPath(subscriptionID, "/retry"), nil, opts.IdempotencyKey, opts.Timeout, &out)
	return out, err
}

// CreateBillingHold stops automatic charges while you collect a payment.
func (c *Client) CreateBillingHold(ctx context.Context, subscriptionID string, body CreateBillingHoldRequest, opts IdempotencyOptions) (Subscription, error) {
	return c.subscriptionCommand(ctx, http.MethodPost, subscriptionPath(subscriptionID, "/billing-hold"), body, opts)
}

// BindBillingHoldPayment binds a created, not yet executed payment to the hold.
func (c *Client) BindBillingHoldPayment(ctx context.Context, subscriptionID string, body BindBillingHoldPaymentRequest, opts IdempotencyOptions) (Subscription, error) {
	return c.subscriptionCommand(ctx, http.MethodPost, subscriptionPath(subscriptionID, "/billing-hold/payment"), body, opts)
}

func (c *Client) ReleaseBillingHold(ctx context.Context, subscriptionID, holdID string, opts IdempotencyOptions) (Subscription, error) {
	if err := requireNonBlank(holdID, "hold_id"); err != nil {
		return Subscription{}, err
	}
	path := appendQuery(subscriptionPath(subscriptionID, "/billing-hold"), url.Values{"hold_id": {holdID}})
	return c.subscriptionCommand(ctx, http.MethodDelete, path, nil, opts)
}

// PaySubscription pays the unpaid period with a captured payment.
func (c *Client) PaySubscription(ctx context.Context, subscriptionID string, body PaySubscriptionRequest, opts IdempotencyOptions) (Subscription, error) {
	return c.subscriptionCommand(ctx, http.MethodPost, subscriptionPath(subscriptionID, "/pay"), body, opts)
}

// UpdateSubscriptionTerms changes the price and/or payment instrument now or from the
// next period.
func (c *Client) UpdateSubscriptionTerms(ctx context.Context, subscriptionID string, body UpdateSubscriptionTermsRequest, opts IdempotencyOptions) (Subscription, error) {
	return c.subscriptionCommand(ctx, http.MethodPost, subscriptionPath(subscriptionID, "/update"), body, opts)
}

func (c *Client) CancelPendingSubscriptionUpdate(ctx context.Context, subscriptionID string, opts IdempotencyOptions) (Subscription, error) {
	return c.subscriptionCommand(ctx, http.MethodDelete, subscriptionPath(subscriptionID, "/pending-update"), nil, opts)
}

func (c *Client) ListSubscriptionBillingCycles(ctx context.Context, subscriptionID string, query ListBillingCyclesQuery, opts RequestOptions) (BillingCycleList, error) {
	var out BillingCycleList
	path := appendQuery(subscriptionPath(subscriptionID, "/billing-cycles"), pageValues(query.Limit, query.Cursor))
	err := c.request(ctx, http.MethodGet, path, nil, "", opts.Timeout, &out)
	return out, err
}
