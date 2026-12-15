package arcpay

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type recordedRequest struct {
	method, path, query, body, idempotencyKey, authorization string
}

func recordingClient(t *testing.T, status int, response string) (*Client, *[]recordedRequest) {
	t.Helper()
	requests := &[]recordedRequest{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Error(err)
		}
		*requests = append(*requests, recordedRequest{
			method:         r.Method,
			path:           r.URL.EscapedPath(),
			query:          r.URL.RawQuery,
			body:           string(body),
			idempotencyKey: r.Header.Get("Idempotency-Key"),
			authorization:  r.Header.Get("Authorization"),
		})
		w.WriteHeader(status)
		_, _ = w.Write([]byte(response))
	}))
	t.Cleanup(server.Close)
	client, err := NewClient(ClientOptions{
		SecretKey:  "sk_test_123",
		APIBase:    server.URL + "/v1",
		RetryDelay: func(int, *Error) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatal(err)
	}
	return client, requests
}

func assertJSONBody(t *testing.T, got, want string) {
	t.Helper()
	if want == "" {
		if got != "" {
			t.Fatalf("body = %s, want none", got)
		}
		return
	}
	var gotValue, wantValue any
	if err := json.Unmarshal([]byte(got), &gotValue); err != nil {
		t.Fatalf("body %q: %v", got, err)
	}
	if err := json.Unmarshal([]byte(want), &wantValue); err != nil {
		t.Fatalf("want %q: %v", want, err)
	}
	if !reflect.DeepEqual(gotValue, wantValue) {
		t.Fatalf("body = %s, want %s", got, want)
	}
}

type operation struct {
	name   string
	call   func(context.Context, *Client) error
	method string
	path   string
	query  string
	body   string
	// keyed operations send Idempotency-Key and are retried.
	keyed bool
}

func discard[T any](_ T, err error) error { return err }

func serverOperations() []operation {
	key := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	none := RequestOptions{}
	externalID := "order 1"
	owner := SavedCardsQuery{CustomerID: "cust 1"}
	recipient := CustomerTransferCardsQuery{CustomerReference: "rec 1"}
	return []operation{
		{
			name: "cancel payment", method: http.MethodPost, path: "/payments/pay%2F1/cancel", keyed: true,
			body: `{"reason":"abandoned"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CancelPayment(ctx, "pay/1", CancelPaymentRequest{Reason: CancelAbandoned}, key))
			},
		},
		{
			name: "create payment with save_card", method: http.MethodPost, path: "/payments", keyed: true,
			body: `{"amount":100,"currency":"RUB","payment_method":"bank_card","external_id":"o","capture_mode":"one_stage","customer_id":"c","save_card":true,"fiscal_items":[{"name":"Gift"}]}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreatePayment(ctx, CreatePaymentRequest{
					Amount: 100, Currency: RUB, PaymentMethod: BankCard, ExternalID: "o", CaptureMode: OneStage,
					CustomerID: "c", SaveCard: true, FiscalItems: []FiscalItem{{Name: "Gift"}},
				}, key))
			},
		},
		{
			name: "saved card charge with browser info", method: http.MethodPost, path: "/payments/saved-card", keyed: true,
			body: `{"amount":100,"currency":"RUB","card_token_id":"t","customer_id":"c","browser_info":{"language":"ru"}}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.ChargeSavedCard(ctx, ChargeSavedCardRequest{
					Amount: 100, Currency: RUB, CardTokenID: "t", CustomerID: "c",
					BrowserInfo: &CardBrowserInfo{Language: "ru"},
				}, key))
			},
		},
		{
			name: "checkout session payer fields", method: http.MethodPost, path: "/checkout/sessions", keyed: true,
			body: `{"amount":100,"currency":"RUB","capture_mode":"one_stage","merchant_inn":"7700","payer_country":"GH"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateCheckoutSession(ctx, CreateCheckoutSessionRequest{
					Amount: 100, Currency: RUB, CaptureMode: OneStage, MerchantINN: "7700", PayerCountry: "GH",
				}, key))
			},
		},
		{
			name: "get checkout session", method: http.MethodGet, path: "/checkout/sessions/s%2F1",
			call: func(ctx context.Context, c *Client) error { return discard(c.GetCheckoutSession(ctx, "s/1", none)) },
		},
		{
			name: "list saved cards", method: http.MethodGet, path: "/cards", query: "customer_id=cust+1",
			call: func(ctx context.Context, c *Client) error { return discard(c.ListSavedCards(ctx, owner, none)) },
		},
		{
			name: "delete saved card", method: http.MethodDelete, path: "/cards/tok%2F1", query: "customer_id=cust+1",
			call: func(ctx context.Context, c *Client) error { return c.DeleteSavedCard(ctx, "tok/1", owner, none) },
		},
		{
			name: "create subscription", method: http.MethodPost, path: "/subscriptions-v2", keyed: true,
			body: `{"customer_id":"c","amount":500,"currency":"RUB","billing_interval_type":"month","billing_interval_count":1,"billing_trial_days":7,"billing_trial_price":10,"payment_method":"bank_card","initial_payment_id":"p","retry_schedule":[2,3],"items":[{"name":"Plan","vat_rate":22}]}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateSubscription(ctx, CreateSubscriptionRequest{
					CustomerID: "c", Amount: 500, Currency: RUB, BillingIntervalType: "month", BillingIntervalCount: 1,
					BillingTrialDays: 7, BillingTrialPrice: 10, PaymentMethod: BankCard, InitialPaymentID: "p",
					RetrySchedule: []int{2, 3}, Items: []ReceiptItem{{Name: "Plan", VATRate: 22}},
				}, key))
			},
		},
		{
			name: "get subscription", method: http.MethodGet, path: "/subscriptions-v2/sub%2F1",
			call: func(ctx context.Context, c *Client) error { return discard(c.GetSubscription(ctx, "sub/1", none)) },
		},
		{
			name: "list subscriptions", method: http.MethodGet, path: "/subscriptions-v2",
			query: "cursor=n&external_id=order+1&limit=5&link_id=l&status=past_due",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.ListSubscriptions(ctx, ListSubscriptionsQuery{
					LinkID: "l", Status: SubscriptionPastDue, ExternalID: &externalID, Limit: 5, Cursor: "n",
				}, none))
			},
		},
		{
			name: "cancel subscription at once", method: http.MethodPost, path: "/subscriptions-v2/s/cancel", body: `{}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CancelSubscription(ctx, "s", CancelSubscriptionRequest{}, none))
			},
		},
		{
			name: "cancel subscription at period end", method: http.MethodPost, path: "/subscriptions-v2/s/cancel",
			body: `{"cancel_reason":"r","cancel_at_period_end":true}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CancelSubscription(ctx, "s", CancelSubscriptionRequest{CancelReason: "r", CancelAtPeriodEnd: true}, none))
			},
		},
		{
			name: "uncancel subscription", method: http.MethodPost, path: "/subscriptions-v2/s/uncancel",
			call: func(ctx context.Context, c *Client) error { return discard(c.UncancelSubscription(ctx, "s", none)) },
		},
		{
			name: "pause subscription", method: http.MethodPost, path: "/subscriptions-v2/s/pause",
			body: `{"pause_until":"2027-01-01T00:00:00Z"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.PauseSubscription(ctx, "s", PauseSubscriptionRequest{PauseUntil: "2027-01-01T00:00:00Z"}, none))
			},
		},
		{
			name: "resume subscription", method: http.MethodPost, path: "/subscriptions-v2/s/resume",
			call: func(ctx context.Context, c *Client) error { return discard(c.ResumeSubscription(ctx, "s", none)) },
		},
		{
			name: "retry billing", method: http.MethodPost, path: "/subscriptions-v2/s/retry", keyed: true,
			call: func(ctx context.Context, c *Client) error { return discard(c.RetrySubscriptionBilling(ctx, "s", key)) },
		},
		{
			name: "create billing hold", method: http.MethodPost, path: "/subscriptions-v2/s/billing-hold", keyed: true,
			body: `{"expires_in":60}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateBillingHold(ctx, "s", CreateBillingHoldRequest{ExpiresIn: 60}, key))
			},
		},
		{
			name: "bind billing hold payment", method: http.MethodPost, path: "/subscriptions-v2/s/billing-hold/payment", keyed: true,
			body: `{"hold_id":"h","payment_id":"p"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.BindBillingHoldPayment(ctx, "s", BindBillingHoldPaymentRequest{HoldID: "h", PaymentID: "p"}, key))
			},
		},
		{
			name: "release billing hold", method: http.MethodDelete, path: "/subscriptions-v2/s/billing-hold", query: "hold_id=h", keyed: true,
			call: func(ctx context.Context, c *Client) error { return discard(c.ReleaseBillingHold(ctx, "s", "h", key)) },
		},
		{
			name: "pay subscription", method: http.MethodPost, path: "/subscriptions-v2/s/pay", keyed: true,
			body: `{"payment_id":"p"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.PaySubscription(ctx, "s", PaySubscriptionRequest{PaymentID: "p"}, key))
			},
		},
		{
			name: "update subscription terms", method: http.MethodPost, path: "/subscriptions-v2/s/update", keyed: true,
			body: `{"apply":"now","amount":900,"payment_method":"sbp","mandate_payment_id":"m","payment_id":"p","top_up_amount":400,"expected_current_period_end":"2027-01-01T00:00:00Z"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.UpdateSubscriptionTerms(ctx, "s", UpdateSubscriptionTermsRequest{
					Apply: "now", Amount: 900, PaymentMethod: SBP, MandatePaymentID: "m", PaymentID: "p",
					TopUpAmount: 400, ExpectedCurrentPeriodEnd: "2027-01-01T00:00:00Z",
				}, key))
			},
		},
		{
			name: "cancel pending update", method: http.MethodDelete, path: "/subscriptions-v2/s/pending-update", keyed: true,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CancelPendingSubscriptionUpdate(ctx, "s", key))
			},
		},
		{
			name: "list billing cycles", method: http.MethodGet, path: "/subscriptions-v2/s/billing-cycles", query: "cursor=n&limit=2",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.ListSubscriptionBillingCycles(ctx, "s", ListBillingCyclesQuery{Limit: 2, Cursor: "n"}, none))
			},
		},
		{
			name: "create transfer session", method: http.MethodPost, path: "/customer-transfer-sessions", keyed: true,
			body: `{"amount":100,"currency":"RUB","external_reference":"e","allowed_rails":["card_oct"],"expires_in_hours":2,"recipient_profile":{"first_name":"Ada"},"payer":{"payer_account":"a"}}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateCustomerTransferSession(ctx, CreateCustomerTransferSessionRequest{
					Amount: 100, Currency: RUB, ExternalReference: "e", AllowedRails: []CustomerTransferRail{RailCardOCT},
					ExpiresInHours: 2, RecipientProfile: &PayoutPartyProfile{FirstName: "Ada"},
					Payer: &CustomerTransferPayer{PayerAccount: "a"},
				}, key))
			},
		},
		{
			name: "create disbursement", method: http.MethodPost, path: "/customer-disbursements", keyed: true,
			body: `{"amount":100,"currency":"RUB","card_token_id":"t","customer_reference":"r"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateCustomerDisbursement(ctx, CreateCustomerDisbursementRequest{
					Amount: 100, Currency: RUB, CardTokenID: "t", CustomerReference: "r",
				}, key))
			},
		},
		{
			name: "create sbp disbursement", method: http.MethodPost, path: "/customer-disbursements/sbp", keyed: true,
			body: `{"amount":100,"currency":"RUB","recipient_bank_member_id":"100000000111","recipient_phone":"+79011234567","recipient_pam":"И Иванов"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateCustomerSbpDisbursement(ctx, CreateCustomerSbpDisbursementRequest{
					Amount: 100, Currency: RUB, RecipientBankMemberID: "100000000111", RecipientPhone: "+79011234567", RecipientPAM: "И Иванов",
				}, key))
			},
		},
		{
			name: "list sbp banks", method: http.MethodGet, path: "/customer-disbursements/sbp/banks",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.ListCustomerSbpBanks(ctx, none))
			},
		},
		{
			name: "get disbursement", method: http.MethodGet, path: "/customer-disbursements/d%2F1",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.GetCustomerDisbursement(ctx, "d/1", none))
			},
		},
		{
			name: "list disbursements", method: http.MethodGet, path: "/customer-disbursements", query: "cursor=n&limit=3&status=outcome_unknown",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.ListCustomerDisbursements(ctx, ListCustomerDisbursementsQuery{
					Cursor: "n", Limit: 3, Status: TransferOutcomeUnknown,
				}, none))
			},
		},
		{
			name: "refresh disbursement", method: http.MethodPost, path: "/customer-disbursements/d/refresh",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.RefreshCustomerDisbursement(ctx, "d", none))
			},
		},
		{
			name: "cancel disbursement", method: http.MethodPost, path: "/customer-disbursements/d/cancel", keyed: true,
			body: `{"expected_version":2,"reason":"r"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CancelCustomerDisbursement(ctx, "d", CancelCustomerDisbursementRequest{ExpectedVersion: 2, Reason: "r"}, key))
			},
		},
		{
			name: "card entry ticket", method: http.MethodPost, path: "/customer-disbursements/card-entry-ticket", body: `{}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateCustomerDisbursementCardEntryTicket(ctx, CreateCustomerDisbursementCardEntryTicketRequest{}, none))
			},
		},
		{
			name: "list transfer cards", method: http.MethodGet, path: "/customer-transfer-cards", query: "customer_reference=rec+1",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.ListCustomerTransferCards(ctx, recipient, none))
			},
		},
		{
			name: "get transfer card", method: http.MethodGet, path: "/customer-transfer-cards/tok%2F1", query: "customer_reference=rec+1",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.GetCustomerTransferCard(ctx, "tok/1", recipient, none))
			},
		},
		{
			name: "create transfer card setup", method: http.MethodPost, path: "/customer-transfer-card-setups", keyed: true,
			body: `{"customer_reference":"r","allowed_origin":"https://app.example"}`,
			call: func(ctx context.Context, c *Client) error {
				return discard(c.CreateCustomerTransferCardSetup(ctx, CreateCustomerTransferCardSetupRequest{
					CustomerReference: "r", AllowedOrigin: "https://app.example",
				}, key))
			},
		},
		{
			name: "get transfer card setup", method: http.MethodGet, path: "/customer-transfer-card-setups/set%2F1",
			call: func(ctx context.Context, c *Client) error {
				return discard(c.GetCustomerTransferCardSetup(ctx, "set/1", none))
			},
		},
	}
}

func TestServerOperationsSendContractRequests(t *testing.T) {
	for _, op := range serverOperations() {
		t.Run(op.name, func(t *testing.T) {
			client, requests := recordingClient(t, http.StatusOK, `{}`)
			if err := op.call(context.Background(), client); err != nil {
				t.Fatal(err)
			}
			if len(*requests) != 1 {
				t.Fatalf("requests = %d", len(*requests))
			}
			got := (*requests)[0]
			if got.method != op.method || got.path != "/v1"+op.path || got.query != op.query {
				t.Fatalf("request = %s %s?%s", got.method, got.path, got.query)
			}
			wantKey := ""
			if op.keyed {
				wantKey = testIdempotencyKey
			}
			if got.idempotencyKey != wantKey || got.authorization != "Bearer sk_test_123" {
				t.Fatalf("Idempotency-Key = %q, Authorization = %q", got.idempotencyKey, got.authorization)
			}
			assertJSONBody(t, got.body, op.body)
		})
	}
}

func TestOnlyReadsAndKeyedOperationsAreRetried(t *testing.T) {
	for _, op := range serverOperations() {
		t.Run(op.name, func(t *testing.T) {
			client, requests := recordingClient(t, http.StatusBadGateway, `{"error":{"type":"api_error"}}`)
			if err := op.call(context.Background(), client); err == nil {
				t.Fatal("expected an error")
			}
			want := 1
			if op.keyed || op.method == http.MethodGet {
				want = 2
			}
			if len(*requests) != want {
				t.Fatalf("attempts = %d, want %d", len(*requests), want)
			}
		})
	}
}

func TestOwnerScopedRequestsRefuseBlankValuesBeforeSending(t *testing.T) {
	client, requests := recordingClient(t, http.StatusOK, `{}`)
	ctx := context.Background()
	blank := " "
	key := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	for name, err := range map[string]error{
		"list cards":         discard(client.ListSavedCards(ctx, SavedCardsQuery{}, RequestOptions{})),
		"delete card":        client.DeleteSavedCard(ctx, "t", SavedCardsQuery{CustomerID: blank}, RequestOptions{}),
		"external id":        discard(client.ListSubscriptions(ctx, ListSubscriptionsQuery{ExternalID: &blank}, RequestOptions{})),
		"hold id":            discard(client.ReleaseBillingHold(ctx, "s", "", key)),
		"transfer cards":     discard(client.ListCustomerTransferCards(ctx, CustomerTransferCardsQuery{}, RequestOptions{})),
		"transfer card":      discard(client.GetCustomerTransferCard(ctx, "t", CustomerTransferCardsQuery{}, RequestOptions{})),
		"transfer card step": discard(client.GetCustomerTransferCardSetup(ctx, blank, RequestOptions{})),
	} {
		var apiErr *Error
		if !AsError(err, &apiErr) || apiErr.Code != "invalid_request" {
			t.Errorf("%s: error = %v", name, err)
		}
	}
	if len(*requests) != 0 {
		t.Fatalf("requests = %d", len(*requests))
	}
}

func TestCancelPaymentDecodesPendingCancellation(t *testing.T) {
	client, _ := recordingClient(t, http.StatusAccepted, `{"id":"p","status":"pending","new_attempt_allowed":false,
		"cancellation":{"state":"pending","requested_at":"2026-11-30T00:00:00Z","resolved_at":null}}`)
	payment, err := client.CancelPayment(context.Background(), "p", CancelPaymentRequest{}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
	if payment.Cancellation == nil || payment.Cancellation.State != "pending" || payment.NewAttemptAllowed == nil || *payment.NewAttemptAllowed {
		t.Fatalf("payment = %#v", payment)
	}
}

func TestCancelPaymentWaitsAtLeastSixtySeconds(t *testing.T) {
	var remaining time.Duration
	client, err := NewClient(ClientOptions{
		SecretKey: "sk_test_123",
		Timeout:   time.Second,
		HTTPClient: &http.Client{Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			deadline, _ := req.Context().Deadline()
			remaining = time.Until(deadline)
			return &http.Response{StatusCode: http.StatusNoContent, Body: http.NoBody, Header: http.Header{}}, nil
		})},
	})
	if err != nil {
		t.Fatal(err)
	}
	opts := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	if _, err = client.CancelPayment(context.Background(), "p", CancelPaymentRequest{}, opts); err != nil {
		t.Fatal(err)
	}
	if remaining < 55*time.Second {
		t.Fatalf("default timeout = %s", remaining)
	}
	opts.Timeout = 2 * time.Second
	if _, err = client.CancelPayment(context.Background(), "p", CancelPaymentRequest{}, opts); err != nil {
		t.Fatal(err)
	}
	if remaining > 2*time.Second {
		t.Fatalf("explicit timeout = %s", remaining)
	}
}

func TestCreateLinkAmountRules(t *testing.T) {
	items := []LinkItem{{Name: "Item", Quantity: "1", UnitPrice: 100}}
	for _, tc := range []struct {
		linkType string
		amount   int64
		items    []LinkItem
		ok       bool
	}{
		{"one_time", 0, nil, true},
		{"reusable", 0, nil, true},
		{"invoice", 0, items, true},
		{"invoice", 100, nil, true},
		{"invoice", 0, nil, false},
		{"recurring", 0, items, false},
		{"recurring", 100, nil, true},
		{"one_time", -1, nil, false},
	} {
		client, requests := recordingClient(t, http.StatusCreated, `{}`)
		_, err := client.CreateLink(context.Background(), CreateLinkRequest{
			LinkType: tc.linkType, Amount: tc.amount, Items: tc.items,
		}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
		if (err == nil) != tc.ok || (len(*requests) == 1) != tc.ok {
			t.Errorf("%s amount %d items %d: err = %v, requests = %d", tc.linkType, tc.amount, len(tc.items), err, len(*requests))
		}
		if tc.ok && len(*requests) == 1 && tc.amount == 0 && !strings.Contains((*requests)[0].body, `"amount":0,`) {
			t.Errorf("amount 0 not sent: %s", (*requests)[0].body)
		}
	}
}

const testPAN = "4111111111111111"

func cardEntryFixture(t *testing.T, handler http.HandlerFunc) (*Client, CustomerDisbursementCardEntryTicket) {
	t.Helper()
	server := httptest.NewTLSServer(handler)
	t.Cleanup(server.Close)
	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", HTTPClient: server.Client(), MaxNetworkRetries: new(3), CardEntryHosts: []string{"127.0.0.1"}})
	if err != nil {
		t.Fatal(err)
	}
	return client, CustomerDisbursementCardEntryTicket{Ticket: "ticket-1", CardEntryURL: server.URL + "/v1/card-entry/disbursement-pan"}
}

func TestSubmitCustomerDisbursementCardPinsTheCardHost(t *testing.T) {
	for apiBase, cardURL := range map[string]string{
		"":                                "https://cards.arcpay.space/v1/card-entry/disbursement-pan",
		"https://dev-api.arcpay.space/v1": "https://dev-cards.arcpay.space:30444/v1/card-entry/disbursement-pan",
	} {
		client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: apiBase})
		if err != nil {
			t.Fatal(err)
		}
		target, err := url.Parse(cardURL)
		if err != nil || !slices.Contains(client.cardEntryHosts, target.Hostname()) {
			t.Errorf("api base %q must accept %s, hosts %v", apiBase, cardURL, client.cardEntryHosts)
		}
	}

	var requests atomic.Int32
	client, ticket := cardEntryFixture(t, func(http.ResponseWriter, *http.Request) { requests.Add(1) })
	client.cardEntryHosts = cardEntryHosts(nil, defaultAPIBase)
	otherPath := ticket
	otherPath.CardEntryURL = "https://cards.arcpay.space/v1/other"
	lookalike := ticket
	lookalike.CardEntryURL = "https://cards.arcpay.space.example/v1/card-entry/disbursement-pan"
	for name, tampered := range map[string]CustomerDisbursementCardEntryTicket{"foreign host": ticket, "other path": otherPath, "lookalike": lookalike} {
		_, err := client.SubmitCustomerDisbursementCard(context.Background(), tampered, []byte(testPAN), RequestOptions{})
		var apiErr *Error
		if !errors.As(err, &apiErr) || apiErr.Code != "invalid_card_entry_url" {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	if requests.Load() != 0 {
		t.Fatalf("the card left the process %d times", requests.Load())
	}
}

func TestSubmitCustomerDisbursementCardUsesTicketOnly(t *testing.T) {
	client, ticket := cardEntryFixture(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v1/card-entry/disbursement-pan" || r.URL.RawQuery != "" {
			t.Errorf("request = %s %s", r.Method, r.URL)
		}
		for _, header := range []string{"Authorization", "X-Api-Key", "Origin", "Idempotency-Key", "Cookie"} {
			if got := r.Header.Get(header); got != "" {
				t.Errorf("%s = %q", header, got)
			}
		}
		if got := r.Header.Get("X-Card-Entry-Ticket"); got != "ticket-1" {
			t.Errorf("ticket header = %q", got)
		}
		body, err := io.ReadAll(r.Body)
		if err != nil || string(body) != `{"pan":"`+testPAN+`"}` || r.ContentLength != int64(len(body)) {
			t.Errorf("unexpected body of %d bytes: %v", len(body), err)
		}
		_, _ = w.Write([]byte(`{"card_token_id":"tok","card_mask":"411111****1111","card_scheme":"visa","card_bin":"41111111","customer_reference":"r"}`))
	})
	pan := []byte(testPAN)
	card, err := client.SubmitCustomerDisbursementCard(context.Background(), ticket, pan, RequestOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if card.CardTokenID != "tok" || card.CardBIN != "41111111" || string(pan) != testPAN {
		t.Fatalf("card = %#v", card)
	}
}

func TestSubmitCustomerDisbursementCardFailsOnceWithoutLeakingPAN(t *testing.T) {
	for name, tc := range map[string]struct {
		status    int
		body      string
		location  string
		code      string
		retryable bool
	}{
		"echoing error": {status: 502, body: `{"error":{"type":"api_error","code":"tokenization_failed","message":"` + testPAN + `","param":"` + testPAN + `"}}`, code: "tokenization_failed", retryable: true},
		"echoing code":  {status: 400, body: `{"error":{"code":"` + testPAN + `"}}`},
		"plain text":    {status: 413, body: "Payload " + testPAN},
		"redirect":      {status: 307, location: "/elsewhere"},
		"bad success":   {status: 200, body: testPAN, code: "invalid_response"},
	} {
		t.Run(name, func(t *testing.T) {
			attempts := 0
			client, ticket := cardEntryFixture(t, func(w http.ResponseWriter, _ *http.Request) {
				attempts++
				if tc.location != "" {
					w.Header().Set("Location", tc.location)
				}
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			})
			_, err := client.SubmitCustomerDisbursementCard(context.Background(), ticket, []byte(testPAN), RequestOptions{})
			var apiErr *Error
			if !AsError(err, &apiErr) || apiErr.Code != tc.code || apiErr.Retryable != tc.retryable {
				t.Fatalf("error = %#v", err)
			}
			if strings.Contains(apiErr.Message+apiErr.Code+apiErr.Param+apiErr.RequestID+apiErr.DeclineCode, testPAN) {
				t.Fatal("error carries the PAN")
			}
			if attempts != 1 {
				t.Fatalf("attempts = %d", attempts)
			}
		})
	}
}

func TestSubmitCustomerDisbursementCardRefusesUnsafeInput(t *testing.T) {
	client, ticket := cardEntryFixture(t, func(http.ResponseWriter, *http.Request) { t.Error("request sent") })
	plain := ticket
	plain.CardEntryURL = "http://cards.example/v1/card-entry/disbursement-pan"
	withUser := ticket
	withUser.CardEntryURL = "https://user@cards.example/x"
	relative := ticket
	relative.CardEntryURL = "/card-entry"
	for name, tc := range map[string]struct {
		ticket CustomerDisbursementCardEntryTicket
		pan    string
		code   string
	}{
		"http":      {plain, testPAN, "invalid_card_entry_url"},
		"userinfo":  {withUser, testPAN, "invalid_card_entry_url"},
		"relative":  {relative, testPAN, "invalid_card_entry_url"},
		"short":     {ticket, "411111111111", "invalid_card_number"},
		"long":      {ticket, strings.Repeat("4", 20), "invalid_card_number"},
		"injection": {ticket, `4111111111111","x":"`, "invalid_card_number"},
		"no ticket": {CustomerDisbursementCardEntryTicket{CardEntryURL: ticket.CardEntryURL}, testPAN, "invalid_request"},
	} {
		_, err := client.SubmitCustomerDisbursementCard(context.Background(), tc.ticket, []byte(tc.pan), RequestOptions{})
		var apiErr *Error
		if !AsError(err, &apiErr) || apiErr.Code != tc.code || strings.Contains(apiErr.Message, tc.pan) {
			t.Errorf("%s: error = %v", name, err)
		}
	}
}

func TestCardEntryBodyIsWipedOnClose(t *testing.T) {
	data := []byte(testPAN)
	body := &wipingBody{data: data}
	if err := body.Close(); err != nil {
		t.Fatal(err)
	}
	if string(data) != strings.Repeat("\x00", len(testPAN)) {
		t.Fatal("body not wiped")
	}
	if _, err := body.Read(make([]byte, 1)); err == nil {
		t.Fatal("read after close succeeded")
	}
}
