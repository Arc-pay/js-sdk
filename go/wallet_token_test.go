package arcpay

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

const testWalletTokenID = "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a50"

func TestExecutePaymentSendsWalletTokenID(t *testing.T) {
	for _, method := range []PaymentMethod{ApplePay, GooglePay} {
		client, requests := recordingClient(t, 200, `{"payment_id":"pay_1","status":"authorized"}`)
		_, err := client.ExecutePayment(context.Background(), "pay_1", WalletTokenExecutePaymentRequest{
			PaymentMethod: method,
			WalletTokenID: testWalletTokenID,
			PayerCountry:  "RU",
		}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
		if err != nil {
			t.Fatal(err)
		}
		assertJSONBody(t, (*requests)[0].body, `{"payment_method":"`+string(method)+`","wallet_token_id":"`+testWalletTokenID+`","payer_country":"RU"}`)
		for _, forbidden := range []string{"wallet_interaction", "card_token_id"} {
			if strings.Contains((*requests)[0].body, forbidden) {
				t.Fatalf("body must not contain %s: %s", forbidden, (*requests)[0].body)
			}
		}
	}
}

func TestExecutePaymentWalletTokenValidation(t *testing.T) {
	client, requests := recordingClient(t, 200, `{}`)
	key := IdempotencyOptions{IdempotencyKey: testIdempotencyKey}
	cases := map[string]ExecutePaymentRequest{
		"malformed id":    WalletTokenExecutePaymentRequest{PaymentMethod: ApplePay, WalletTokenID: " " + testWalletTokenID},
		"other method":    WalletTokenExecutePaymentRequest{PaymentMethod: SBP, WalletTokenID: testWalletTokenID},
		"wallet variant":  WalletExecutePaymentRequest{PaymentMethod: GooglePay, WalletInteraction: WalletInteraction{Provider: GooglePay, Surface: "merchant_web", Action: "redirect"}},
		"empty method":    WalletTokenExecutePaymentRequest{WalletTokenID: testWalletTokenID},
		"bank card route": WalletTokenExecutePaymentRequest{PaymentMethod: BankCard, WalletTokenID: testWalletTokenID},
	}
	for name, body := range cases {
		_, err := client.ExecutePayment(context.Background(), "pay_1", body, key)
		var apiErr *Error
		if !AsError(err, &apiErr) || apiErr.Type != ValidationError || apiErr.Code != "invalid_request" {
			t.Fatalf("%s: err = %v, want validation invalid_request", name, err)
		}
	}
	if len(*requests) != 0 {
		t.Fatalf("invalid requests must not be sent, got %d", len(*requests))
	}
}

func TestExecutePaymentWalletWithoutTokenIsAccepted(t *testing.T) {
	for _, method := range []PaymentMethod{ApplePay, GooglePay} {
		client, requests := recordingClient(t, 200, `{"payment_id":"pay_1","status":"pending","redirect_url":"https://pay.example/p"}`)
		out, err := client.ExecutePayment(context.Background(), "pay_1", WalletTokenExecutePaymentRequest{PaymentMethod: method}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
		if err != nil {
			t.Fatal(err)
		}
		if out.RedirectURL == "" {
			t.Fatal("redirect_url must be returned")
		}
		assertJSONBody(t, (*requests)[0].body, `{"payment_method":"`+string(method)+`"}`)
	}
}

func TestExecutePaymentOtherVariantsOmitWalletTokenID(t *testing.T) {
	card, err := json.Marshal(CardExecutePaymentRequest{PaymentMethod: BankCard, CardTokenID: "tok_1"})
	if err != nil {
		t.Fatal(err)
	}
	route, err := json.Marshal(BankCardRouteExecutePaymentRequest{})
	if err != nil {
		t.Fatal(err)
	}
	wallet, err := json.Marshal(WalletExecutePaymentRequest{PaymentMethod: SBP, WalletInteraction: WalletInteraction{Provider: SBP, Surface: "merchant_web", Action: "qr"}})
	if err != nil {
		t.Fatal(err)
	}
	for _, body := range [][]byte{card, route, wallet} {
		if strings.Contains(string(body), "wallet_token") {
			t.Fatalf("unexpected wallet_token field: %s", body)
		}
	}
}

func TestCardEntryWalletTokenJSON(t *testing.T) {
	request, err := json.Marshal(CardEntryWalletTokenRequest{
		Provider: WalletTokenProviderApplePay,
		Token:    json.RawMessage(`{"version":"EC_v1","data":"AAAA"}`),
	})
	if err != nil {
		t.Fatal(err)
	}
	assertJSONBody(t, string(request), `{"provider":"apple_pay","token":{"version":"EC_v1","data":"AAAA"}}`)

	var response CardEntryWalletTokenResponse
	raw := `{"wallet_token_id":"` + testWalletTokenID + `","card_mask":"411111****1111","card_scheme":"VISA","card_bin":"411111","expires_in":300,"expires_at":"2026-12-10T10:05:00Z"}`
	if err = json.Unmarshal([]byte(raw), &response); err != nil {
		t.Fatal(err)
	}
	want := CardEntryWalletTokenResponse{WalletTokenID: testWalletTokenID, CardMask: "411111****1111", CardScheme: "VISA", CardBIN: "411111", ExpiresIn: 300, ExpiresAt: "2026-12-10T10:05:00Z"}
	if response != want {
		t.Fatalf("response = %#v, want %#v", response, want)
	}
}

func TestWalletErrorCodesAreParsed(t *testing.T) {
	cases := map[string]struct {
		status int
		code   string
	}{
		"invalid":        {400, ErrorCodeWalletTokenInvalid},
		"expired":        {409, ErrorCodeWalletTokenExpired},
		"not configured": {503, ErrorCodeWalletNotConfigured},
	}
	for name, tc := range cases {
		maxRetries := 0
		client, _ := recordingClient(t, tc.status, `{"error":{"code":"`+tc.code+`","message":"m"}}`)
		client.maxNetworkRetries = maxRetries
		_, err := client.ExecutePayment(context.Background(), "pay_1", WalletTokenExecutePaymentRequest{PaymentMethod: ApplePay, WalletTokenID: testWalletTokenID}, IdempotencyOptions{IdempotencyKey: testIdempotencyKey})
		var apiErr *Error
		if !AsError(err, &apiErr) || apiErr.Code != tc.code {
			t.Fatalf("%s: err = %v, want code %s", name, err, tc.code)
		}
	}
}
