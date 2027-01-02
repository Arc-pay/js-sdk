package arcpay

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const testIdempotencyKey = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a31"

type roundTripFunc func(*http.Request) (*http.Response, error)

func (fn roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return fn(req)
}

func TestNewClientRejectsPublishableKeys(t *testing.T) {
	_, err := NewClient(ClientOptions{SecretKey: "pk_test_123"})
	if err == nil {
		t.Fatal("expected publishable key to be rejected")
	}
	var apiErr *Error
	if !AsError(err, &apiErr) {
		t.Fatalf("expected *Error, got %T", err)
	}
	if apiErr.Type != AuthenticationError || apiErr.Code != "invalid_secret_key" {
		t.Fatalf("unexpected error: %#v", apiErr)
	}
}

func TestCreatePaymentSendsServerHeadersAndIdempotencyKey(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/payments" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		if r.Method != http.MethodPost {
			t.Fatalf("unexpected method %s", r.Method)
		}
		if got := r.Header.Get("Authorization"); got != "Bearer sk_test_123" {
			t.Fatalf("Authorization = %q", got)
		}
		if got := r.Header.Get("X-Arc-Pay-Api-Version"); got != "2026-05-06" {
			t.Fatalf("X-Arc-Pay-API-Version = %q", got)
		}
		if got := r.Header.Get("Idempotency-Key"); got != testIdempotencyKey {
			t.Fatalf("Idempotency-Key = %q", got)
		}
		if got := r.Header.Get("User-Agent"); got != "ArcPay-Go/"+goSDKVersion {
			t.Fatalf("User-Agent = %q", got)
		}
		var body CreatePaymentRequest
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.Amount != 10000 || body.Currency != RUB || body.PaymentMethod != BankCard {
			t.Fatalf("unexpected body: %#v", body)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"id":"11111111-1111-1111-1111-111111111111",
			"amount":10000,
			"currency":"RUB",
			"payment_method":"bank_card",
			"status":"created",
			"created_at":"2026-05-12T09:00:00Z",
			"updated_at":"2026-05-12T09:00:00Z"
		}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1/"})
	if err != nil {
		t.Fatal(err)
	}
	payment, err := client.CreatePayment(context.Background(), CreatePaymentRequest{
		Amount:        10000,
		Currency:      RUB,
		PaymentMethod: BankCard,
		ExternalID:    "order-1",
		CaptureMode:   OneStage,
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
	if payment.Status != PaymentCreated {
		t.Fatalf("status = %s", payment.Status)
	}
}

func TestCreatePaymentSendsOptionalSBPReturnURL(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body CreatePaymentRequest
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.PaymentMethod != SBP {
			t.Fatalf("payment method = %s", body.PaymentMethod)
		}
		if body.ReturnURL != "https://merchant.example/return" {
			t.Fatalf("return_url = %q", body.ReturnURL)
		}
		if body.SuccessURL != "" || body.FailURL != "" {
			t.Fatalf("unexpected redirect URLs: success=%q fail=%q", body.SuccessURL, body.FailURL)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"id":"11111111-1111-1111-1111-111111111113",
			"amount":10000,
			"currency":"RUB",
			"payment_method":"sbp",
			"status":"created",
			"created_at":"2026-05-12T09:00:00Z",
			"updated_at":"2026-05-12T09:00:00Z"
		}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1/"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{
		Amount:        10000,
		Currency:      RUB,
		PaymentMethod: SBP,
		ExternalID:    "order-sbp-return",
		CaptureMode:   OneStage,
		ReturnURL:     "https://merchant.example/return",
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
}

func TestCreatePaymentRequiresUUIDIdempotencyKey(t *testing.T) {
	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{}, IdempotencyOptions{})
	var apiErr *Error
	if !AsError(err, &apiErr) {
		t.Fatalf("expected *Error, got %T", err)
	}
	if apiErr.Code != "missing_idempotency_key" {
		t.Fatalf("code = %q", apiErr.Code)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{}, IdempotencyOptions{IdempotencyKey: "not-a-uuid"})
	if !AsError(err, &apiErr) {
		t.Fatalf("expected *Error, got %T", err)
	}
	if apiErr.Code != "invalid_idempotency_key" {
		t.Fatalf("code = %q", apiErr.Code)
	}
}

func TestCreatePaymentRetriesTransientErrorsWithSameIdempotencyKey(t *testing.T) {
	attempts := 0
	maxNetworkRetries := 1
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		attempts++
		if got := r.Header.Get("Idempotency-Key"); got != testIdempotencyKey {
			t.Fatalf("Idempotency-Key = %q", got)
		}
		w.Header().Set("Content-Type", "application/json")
		if attempts == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":{"type":"api_error","code":"service_unavailable","message":"dependency unavailable","request_id":"req_retry_1"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"id":"pay_1","amount":10000,"currency":"RUB","payment_method":"bank_card","status":"created","created_at":"2026-05-12T09:00:00Z","updated_at":"2026-05-12T09:00:00Z"}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{
		SecretKey:         "sk_test_123",
		APIBase:           server.URL + "/v1",
		MaxNetworkRetries: &maxNetworkRetries,
		RetryDelay:        func(int, *Error) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{
		Amount:        10000,
		Currency:      RUB,
		PaymentMethod: BankCard,
		ExternalID:    "order-retry",
		CaptureMode:   OneStage,
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
	if attempts != 2 {
		t.Fatalf("attempts = %d", attempts)
	}
}

func TestDefaultRetryDelayHonorsRetryAfter(t *testing.T) {
	client := &Client{}

	delay := client.delay(1, &Error{
		Type:              RateLimitError,
		Retryable:         true,
		RetryAfterSeconds: 2,
	})

	if delay != 2*time.Second {
		t.Fatalf("delay = %s, want 2s", delay)
	}
}

func TestMaxNetworkRetriesZeroDisablesRetries(t *testing.T) {
	attempts := 0
	maxNetworkRetries := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		attempts++
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"error":{"type":"api_error","code":"service_unavailable","message":"dependency unavailable","request_id":"req_no_retry"}}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{
		SecretKey:         "sk_test_123",
		APIBase:           server.URL + "/v1",
		MaxNetworkRetries: &maxNetworkRetries,
		RetryDelay:        func(int, *Error) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{
		Amount:        10000,
		Currency:      RUB,
		PaymentMethod: BankCard,
		ExternalID:    "order-no-retry",
		CaptureMode:   OneStage,
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	var apiErr *Error
	if !AsError(err, &apiErr) {
		t.Fatalf("expected *Error, got %T", err)
	}
	if apiErr.Code != "service_unavailable" || !apiErr.Retryable {
		t.Fatalf("unexpected error: %#v", apiErr)
	}
	if attempts != 1 {
		t.Fatalf("attempts = %d", attempts)
	}
}

func TestRequestTimeoutReturnsTypedRetryableAPIError(t *testing.T) {
	maxNetworkRetries := 0
	client, err := NewClient(ClientOptions{
		SecretKey: "sk_test_123",
		APIBase:   "https://api.example.test/v1",
		HTTPClient: &http.Client{Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			<-req.Context().Done()
			return nil, req.Context().Err()
		})},
		Timeout:           time.Millisecond,
		MaxNetworkRetries: &maxNetworkRetries,
	})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{
		Amount:        10000,
		Currency:      RUB,
		PaymentMethod: BankCard,
		ExternalID:    "order-timeout-ms",
		CaptureMode:   OneStage,
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	var apiErr *Error
	if !AsError(err, &apiErr) {
		t.Fatalf("expected *Error, got %T", err)
	}
	if apiErr.Type != APIError || apiErr.Code != "request_timeout" || !apiErr.Retryable {
		t.Fatalf("unexpected error: %#v", apiErr)
	}
}

func TestCreatePaymentDoesNotRetryArcPayTimeoutResponse(t *testing.T) {
	attempts := 0
	maxNetworkRetries := 2
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		attempts++
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusGatewayTimeout)
		_, _ = w.Write([]byte(`{"error":{"type":"api_error","code":"timeout","message":"processing timeout; poll payment status","request_id":"req_timeout"}}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{
		SecretKey:         "sk_test_123",
		APIBase:           server.URL + "/v1",
		MaxNetworkRetries: &maxNetworkRetries,
		RetryDelay:        func(int, *Error) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.CreatePayment(context.Background(), CreatePaymentRequest{
		Amount:        10000,
		Currency:      RUB,
		PaymentMethod: BankCard,
		ExternalID:    "order-timeout",
		CaptureMode:   OneStage,
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	var apiErr *Error
	if !AsError(err, &apiErr) {
		t.Fatalf("expected *Error, got %T", err)
	}
	if apiErr.Code != "timeout" || apiErr.Retryable {
		t.Fatalf("unexpected error: %#v", apiErr)
	}
	if attempts != 1 {
		t.Fatalf("attempts = %d", attempts)
	}
}

func TestPaymentModeIsNeverSent(t *testing.T) {
	client, requests := recordingClient(t, http.StatusOK, `{"payment_id":"pay_1","status":"pending","bank_page_url":"https://bank.example/page"}`)
	key := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	response, err := client.ExecutePayment(context.Background(), "pay_1", CardExecutePaymentRequest{PaymentMethod: BankCard, CardTokenID: "tok_1"}, key)
	if err != nil {
		t.Fatal(err)
	}
	if response.BankPageURL != "https://bank.example/page" {
		t.Fatalf("bank_page_url = %q", response.BankPageURL)
	}
	methods := []LinkPaymentMethod{{Method: BankCard}, {Method: SBP}}
	if _, err = client.CreateCheckoutSession(context.Background(), CreateCheckoutSessionRequest{Amount: 100, Currency: RUB, CaptureMode: OneStage, PaymentMethods: methods}, key); err != nil {
		t.Fatal(err)
	}
	if _, err = client.CreateLink(context.Background(), CreateLinkRequest{LinkType: "one_time", Amount: 100, Currency: RUB, CaptureMode: OneStage, PaymentMethods: methods}, key); err != nil {
		t.Fatal(err)
	}
	assertJSONBody(t, (*requests)[0].body, `{"payment_method":"bank_card","card_token_id":"tok_1"}`)
	const sentMethods = `"payment_methods":[{"method":"bank_card"},{"method":"sbp"}]`
	for _, request := range (*requests)[1:] {
		if !strings.Contains(request.body, sentMethods) {
			t.Fatalf("body = %s, want %s", request.body, sentMethods)
		}
	}
}

func TestCardExecutePaymentRequestBrowserInfoIsOptional(t *testing.T) {
	omitted, err := json.Marshal(CardExecutePaymentRequest{PaymentMethod: BankCard, CardTokenID: "tok_1"})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(omitted), "browser_info") {
		t.Fatalf("nil BrowserInfo must be omitted, got %s", omitted)
	}
	set, err := json.Marshal(CardExecutePaymentRequest{
		PaymentMethod: BankCard, CardTokenID: "tok_1",
		BrowserInfo: &CardBrowserInfo{Language: "ru-RU", ScreenWidth: 1920},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(set), `"browser_info":{"language":"ru-RU","screen_width":1920}`) {
		t.Fatalf("BrowserInfo must be sent when set, got %s", set)
	}
}

func TestExecutePaymentDecodesTypedWalletAction(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"payment_id":"pay_1",
			"status":"pending",
			
			"wallet_action":{
				"provider":"sberpay",
				"action":"qr",
				"qr_url":"https://bank.example/sberpay/qr/123",
				"back_url":"https://merchant.example/back"
			}
		}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := client.ExecutePayment(context.Background(), "pay_1", WalletExecutePaymentRequest{
		PaymentMethod: SberPay,
		WalletInteraction: WalletInteraction{
			Provider: SberPay,
			Surface:  "merchant_web",
			Action:   "qr",
		},
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
	if result.WalletAction == nil {
		t.Fatal("expected wallet action")
	}
	if result.WalletAction.Provider != SberPay || result.WalletAction.Action != "qr" {
		t.Fatalf("unexpected wallet action: %#v", result.WalletAction)
	}
	if result.WalletAction.QRURL != "https://bank.example/sberpay/qr/123" {
		t.Fatalf("QRURL = %q", result.WalletAction.QRURL)
	}
}

func TestExecutePaymentSendsProviderCardRouteWithCardData(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body["payment_method"] != "bank_card" || body["card_token_id"] != "tok_1" || body["payer_country"] != "AZ" {
			t.Fatalf("unexpected body %#v", body)
		}
		if _, ok := body["wallet_interaction"]; ok {
			t.Fatalf("wallet_interaction must not be sent: %#v", body)
		}
		if billing, _ := body["billing"].(map[string]any); billing["country"] != "AZ" || body["customer_name"] != "Aysel Mammadova" {
			t.Fatalf("buyer fields missing: %#v", body)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"payment_id":"pay_az","status":"pending","redirect_url":"https://provider.example/3ds","wallet_action":{"provider":"bank_card","action":"redirect","url":"https://provider.example/3ds"}}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := client.ExecutePayment(context.Background(), "pay_az", CardExecutePaymentRequest{
		PaymentMethod: "bank_card",
		CardTokenID:   "tok_1",
		PayerCountry:  "AZ",
		CustomerName:  "Aysel Mammadova",
		CustomerPhone: "+994501234567",
		Billing:       &CardBillingAddress{Line1: "Nizami 10", City: "Baku", PostCode: "AZ1000", Country: "AZ"},
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
	if result.RedirectURL != "https://provider.example/3ds" || result.WalletAction == nil || result.WalletAction.URL != result.RedirectURL {
		t.Fatalf("unexpected result %#v", result)
	}
}

func TestListAvailablePaymentMethodsSendsCurrencyAndPayerCountry(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if r.URL.Path != "/v1/payment-methods/available" || q.Get("environment") != "sandbox" || q.Get("currency") != "GHS" || q.Get("payer_country") != "GH" {
			t.Fatalf("unexpected request %s", r.URL.String())
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"method":"airtel_gh","display_name":"Airtel","is_active":true,"supported_currencies":["GHS"],"supported_countries":["GH"],"any_country":false,"payer_input":{"customer_action":"direct","fields":[{"name":"phone","type":"phone","required":true}]}}]`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	methods, err := client.ListAvailablePaymentMethods(context.Background(), ListAvailablePaymentMethodsQuery{
		Environment:  "sandbox",
		Currency:     "GHS",
		PayerCountry: "GH",
	}, RequestOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if len(methods) != 1 || methods[0].AnyCountry == nil || *methods[0].AnyCountry || methods[0].PayerInput == nil || methods[0].PayerInput.Fields[0].Name != "phone" {
		t.Fatalf("unexpected methods %#v", methods)
	}
}

func TestListPaymentsSendsContractQueryParameters(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		want := "amount_max=10000&amount_min=0&bank_code=sber&currency=RUB&cursor=c1&date_from=2026-05-01T00%3A00%3A00Z" +
			"&date_to=2026-06-01T00%3A00%3A00Z&decline_code=do_not_honor&organization_id=org-1&page_size=50" +
			"&payment_flow_id=flow-1&payment_method=bank_card&search=order-1&status=captured"
		if r.URL.Path != "/payments" || r.URL.RawQuery != want {
			t.Errorf("unexpected request %s?%s", r.URL.Path, r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{"payments":[],"total":0,"page_size":50}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL})
	if err != nil {
		t.Fatal(err)
	}
	amountMin, amountMax := int64(0), int64(10000)
	_, err = client.ListPayments(context.Background(), ListPaymentsQuery{
		Cursor: "c1", PageSize: 50, Status: "captured", PaymentMethod: "bank_card", BankCode: "sber",
		DeclineCode: "do_not_honor", PaymentFlowID: "flow-1", OrganizationID: "org-1", Currency: "RUB",
		AmountMin: &amountMin, AmountMax: &amountMax, Search: "order-1",
		DateFrom: "2026-05-01T00:00:00Z", DateTo: "2026-06-01T00:00:00Z",
	}, RequestOptions{})
	if err != nil {
		t.Fatal(err)
	}
}

func TestGetPaymentMethodsSummaryDecodesEmptyReason(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/payment-methods/summary" || r.URL.Query().Get("currency") != "RUB" {
			t.Fatalf("unexpected request %s", r.URL.String())
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"environment":"sandbox","methods_count":0,"currencies":[],"countries":[],"inactive_methods":[],"empty":{"reason":"currency_not_available","message":"m","available_currencies":["GHS"],"available_countries":["GH"]}}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	summary, err := client.GetPaymentMethodsSummary(context.Background(), ListAvailablePaymentMethodsQuery{Environment: "sandbox", Currency: "RUB"}, RequestOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if summary.Empty == nil || summary.Empty.Reason != "currency_not_available" || summary.Empty.AvailableCurrencies[0] != "GHS" {
		t.Fatalf("unexpected summary %#v", summary)
	}
}

func TestChargeSavedCardSendsFiscalBuyerContactAndItemCode(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/payments/saved-card" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		if got := r.Header.Get("Idempotency-Key"); got != testIdempotencyKey {
			t.Fatalf("Idempotency-Key = %q", got)
		}
		var body ChargeSavedCardRequest
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.CustomerEmail != "buyer@example.test" || body.CustomerPhone != "+79990001122" {
			t.Fatalf("buyer contact was not serialized: %#v", body)
		}
		if len(body.FiscalItems) != 1 || body.FiscalItems[0].ItemCode != "sku-1" {
			t.Fatalf("fiscal item code was not serialized: %#v", body.FiscalItems)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"payment_id":"11111111-1111-1111-1111-111111111111",
			"status":"pending"
		}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.ChargeSavedCard(context.Background(), ChargeSavedCardRequest{
		Amount:        10000,
		Currency:      RUB,
		CardTokenID:   "22222222-2222-2222-2222-222222222222",
		CustomerID:    "customer-1",
		CustomerEmail: "buyer@example.test",
		CustomerPhone: "+79990001122",
		MerchantINN:   "5027119066",
		FiscalItems: []FiscalItem{{
			Name:          "Service",
			Quantity:      "1",
			UnitPrice:     10000,
			VATRate:       FiscalVATRate("no_vat"),
			PaymentObject: "service",
			PaymentMethod: "full_payment",
			Measure:       "piece",
			ItemCode:      "sku-1",
		}},
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
}

func TestCreateLinkDecodesFullLinkShape(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"id":"link_1",
			"tenant_id":"tenant_1",
			"organization_id":"org_1",
			"short_code":"abc123",
			"link_type":"recurring",
			"status":"active",
			"environment":"sandbox",
			"amount":10000,
			"currency":"RUB",
			"created_at":"2026-06-02T10:00:00Z",
			"updated_at":"2026-06-02T10:00:00Z",
			"description":"Subscription",
			"url":"https://pay.example/link/abc123",
			"max_uses":3,
			"uses_count":1,
			"expires_at":"2026-07-02T10:00:00Z",
			"customer_name":"Ivan",
			"customer_id":"cust_1",
			"customer_email":"ivan@example.test",
			"due_date":"2026-06-15",
			"external_order_id":"order_1",
			"payment_methods":[{"method":"bank_card","display_name":"Card"}],
			"redirect_url":"https://merchant.example/return",
			"webhook_url":"https://merchant.example/webhook",
			"items":[{"name":"Plan","quantity":"1","unit_price":10000,"vat_rate":20}],
			"billing_config":{"interval_type":"month","interval_count":1,"trial_days":7,"trial_price":100},
			"metadata":{"plan":"pro"},
			"capture_mode":"one_stage",
			"autocompletion_date":"2026-06-03",
			"locale":"ru"
		}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	link, err := client.CreateLink(context.Background(), CreateLinkRequest{
		LinkType:    "recurring",
		Amount:      10000,
		Currency:    RUB,
		CaptureMode: OneStage,
		PaymentMethods: []LinkPaymentMethod{
			{Method: BankCard},
		},
		BillingConfig: &BillingConfig{IntervalType: "month", IntervalCount: 1},
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
	if link.TenantID != "tenant_1" || link.OrganizationID != "org_1" || link.UsesCount != 1 {
		t.Fatalf("unexpected link shape: %#v", link)
	}
	if link.BillingConfig == nil || link.BillingConfig.IntervalType != "month" || link.BillingConfig.TrialPrice != 100 {
		t.Fatalf("unexpected billing config: %#v", link.BillingConfig)
	}
	if len(link.Items) != 1 || link.Items[0].Name != "Plan" {
		t.Fatalf("unexpected link items: %#v", link.Items)
	}
}

func TestWaitForPaymentTerminalResultReturnsDiagnostics(t *testing.T) {
	attempts := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		attempts++
		w.Header().Set("Content-Type", "application/json")
		if attempts == 1 {
			_, _ = w.Write([]byte(`{"id":"pay_1","amount":10000,"currency":"RUB","payment_method":"bank_card","status":"pending_3ds","created_at":"2026-05-12T09:00:00Z","updated_at":"2026-05-12T09:00:00Z"}`))
			return
		}
		_, _ = w.Write([]byte(`{"id":"pay_1","amount":10000,"currency":"RUB","payment_method":"bank_card","status":"captured","created_at":"2026-05-12T09:00:00Z","updated_at":"2026-05-12T09:00:02Z"}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := client.WaitForPaymentTerminalResult(context.Background(), "pay_1", WaitForPaymentOptions{
		Interval: time.Millisecond,
		Timeout:  100 * time.Millisecond,
	})
	if err != nil {
		t.Fatal(err)
	}
	if result.Status != WaitStatusTerminal || result.PaymentStatus != PaymentCaptured || result.Attempts != 2 {
		t.Fatalf("unexpected result: %#v", result)
	}
}

func TestChargeSavedCardSendsStoredCredentialFields(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body["stored_credential_reason"] != "recurring" ||
			body["recurring_frequency_days"] != float64(30) ||
			body["recurring_expiry"] != "20271231" {
			t.Fatalf("stored credential fields were not serialized: %#v", body)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"payment_id":"11111111-1111-1111-1111-111111111111","status":"pending"}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.ChargeSavedCard(context.Background(), ChargeSavedCardRequest{
		Amount:                 10000,
		Currency:               RUB,
		CardTokenID:            "22222222-2222-2222-2222-222222222222",
		CustomerID:             "customer-1",
		StoredCredentialReason: "recurring",
		RecurringFrequencyDays: 30,
		RecurringExpiry:        "20271231",
	}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
	if err != nil {
		t.Fatal(err)
	}
}

func TestChargeSavedCardSendsCaptureModeAndOmitsItByDefault(t *testing.T) {
	var seen map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := json.NewDecoder(r.Body).Decode(&seen); err != nil {
			t.Fatal(err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"payment_id":"11111111-1111-1111-1111-111111111111","status":"authorized"}`))
	}))
	defer server.Close()

	client, err := NewClient(ClientOptions{SecretKey: "sk_test_123", APIBase: server.URL + "/v1"})
	if err != nil {
		t.Fatal(err)
	}
	req := ChargeSavedCardRequest{Amount: 10000, Currency: RUB, CardTokenID: "22222222-2222-2222-2222-222222222222", CustomerID: "customer-1"}
	if _, err = client.ChargeSavedCard(context.Background(), req, IdempotencyOptions{IdempotencyKey: testIdempotencyKey}); err != nil {
		t.Fatal(err)
	}
	if _, present := seen["capture_mode"]; present {
		t.Fatalf("capture_mode must be omitted by default: %#v", seen)
	}
	req.CaptureMode = TwoStage
	if _, err = client.ChargeSavedCard(context.Background(), req, IdempotencyOptions{IdempotencyKey: testIdempotencyKey}); err != nil {
		t.Fatal(err)
	}
	if seen["capture_mode"] != "two_stage" {
		t.Fatalf("capture_mode was not serialized: %#v", seen)
	}
}

func TestChargeSavedCardOmitsStoredCredentialFieldsByDefault(t *testing.T) {
	raw, err := json.Marshal(ChargeSavedCardRequest{Amount: 1, Currency: RUB, CardTokenID: "t", CustomerID: "c"})
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"stored_credential_reason", "recurring_frequency_days", "recurring_expiry"} {
		if strings.Contains(string(raw), key) {
			t.Fatalf("%s must be omitted: %s", key, raw)
		}
	}
}

func TestConfigurationErrorTypeIsPublic(t *testing.T) {
	if got := publicErrorType("configuration_error", http.StatusUnprocessableEntity); got != ConfigurationError {
		t.Fatalf("publicErrorType = %q", got)
	}
}

func TestWalletActionDecodesParams(t *testing.T) {
	var action WalletAction
	if err := json.Unmarshal([]byte(`{"provider":"sberpay","action":"sdk","params":{"k":"v"}}`), &action); err != nil {
		t.Fatal(err)
	}
	if action.Params["k"] != "v" {
		t.Fatalf("params = %#v", action.Params)
	}
}

func TestAvailablePaymentMethodDecodesCapabilities(t *testing.T) {
	var m AvailablePaymentMethod
	body := `{"method":"bank_card","display_name":"Card","is_active":true,"capabilities":{"refund":"all","two_stage":"none","interaction":"card_entry","interactions":["card_entry","redirect"],"payer_fields":"some","required_payer_fields":["customer_name","billing.line1"],"three_ds":"redirect","return_url_policy":"required"}}`
	if err := json.Unmarshal([]byte(body), &m); err != nil {
		t.Fatal(err)
	}
	if m.Capabilities == nil || m.Capabilities.Refund != "all" || m.Capabilities.TwoStage != "none" || m.Capabilities.ReturnURLPolicy != "required" ||
		len(m.Capabilities.Interactions) != 2 || m.Capabilities.PayerFields != "some" || len(m.Capabilities.RequiredPayerFields) != 2 {
		t.Fatalf("unexpected capabilities %#v", m.Capabilities)
	}
}

func TestBankCardRouteExecutePaymentRequestTokenIsOptional(t *testing.T) {
	raw, err := json.Marshal(BankCardRouteExecutePaymentRequest{CustomerName: "A B"})
	if err != nil {
		t.Fatal(err)
	}
	var got map[string]any
	if err = json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if got["payment_method"] != "bank_card" || got["payment_mode"] != nil || got["customer_name"] != "A B" {
		t.Fatalf("unexpected body %s", raw)
	}
	if _, ok := got["card_token_id"]; ok {
		t.Fatalf("tokenless request must omit card_token_id: %s", raw)
	}
}

func TestWalletInteractionCarriesPaymentMethodData(t *testing.T) {
	body, err := json.Marshal(WalletExecutePaymentRequest{
		PaymentMethod: PaymentMethod("airtel_gh"),
		WalletInteraction: WalletInteraction{
			Provider:          PaymentMethod("airtel_gh"),
			Surface:           "merchant_web",
			Action:            "phone_push",
			PaymentMethodData: map[string]string{"phone_number": "+233000000000"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	var decoded struct {
		WalletInteraction struct {
			PaymentMethodData map[string]string `json:"payment_method_data"`
		} `json:"wallet_interaction"`
	}
	if err = json.Unmarshal(body, &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.WalletInteraction.PaymentMethodData["phone_number"] != "+233000000000" {
		t.Fatalf("payment_method_data missing from request: %s", body)
	}
}

// wallet_interaction is optional: the server decides whether the method's route needs it.
// A zero WalletInteraction is not sent, empty fields are not sent, and only a sent
// provider that differs from payment_method is refused locally.
func TestWalletExecuteWalletInteractionIsOptional(t *testing.T) {
	client, requests := recordingClient(t, http.StatusOK, `{"payment_id":"pay_1","status":"pending"}`)
	key := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	ctx := context.Background()
	if _, err := client.ExecutePayment(ctx, "pay_1", WalletExecutePaymentRequest{PaymentMethod: PaymentMethod("airtel_gh")}, key); err != nil {
		t.Fatal(err)
	}
	if _, err := client.ExecutePayment(ctx, "pay_1", WalletExecutePaymentRequest{PaymentMethod: SBP, WalletInteraction: WalletInteraction{Action: "qr"}}, key); err != nil {
		t.Fatal(err)
	}
	if got, want := (*requests)[0].body, `{"payment_method":"airtel_gh"}`; got != want {
		t.Fatalf("body = %s, want %s", got, want)
	}
	if got, want := (*requests)[1].body, `{"payment_method":"sbp","wallet_interaction":{"action":"qr"}}`; got != want {
		t.Fatalf("body = %s, want %s", got, want)
	}

	_, err := client.ExecutePayment(ctx, "pay_1", WalletExecutePaymentRequest{PaymentMethod: SBP, WalletInteraction: WalletInteraction{Provider: SberPay}}, key)
	var apiErr *Error
	if !errors.As(err, &apiErr) || apiErr.Code != "invalid_request" {
		t.Fatalf("mismatched provider: err = %v, want invalid_request", err)
	}
	if len(*requests) != 2 {
		t.Fatalf("mismatched provider was sent: %d requests", len(*requests))
	}
}

// The API rejects "payment_methods": null; only a nil list may be omitted, so an
// explicit empty list is still sent and refused by the API.
func TestCheckoutSessionPaymentMethodsSerialization(t *testing.T) {
	client, requests := recordingClient(t, http.StatusOK, `{}`)
	key := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	for _, methods := range [][]LinkPaymentMethod{nil, {}} {
		if _, err := client.CreateCheckoutSession(context.Background(), CreateCheckoutSessionRequest{Amount: 100, Currency: RUB, CaptureMode: OneStage, PaymentMethods: methods}, key); err != nil {
			t.Fatal(err)
		}
	}
	if body := (*requests)[0].body; strings.Contains(body, "payment_methods") {
		t.Fatalf("nil list must be omitted: %s", body)
	}
	if body := (*requests)[1].body; !strings.Contains(body, `"payment_methods":[]`) {
		t.Fatalf("empty list must be sent: %s", body)
	}
}
