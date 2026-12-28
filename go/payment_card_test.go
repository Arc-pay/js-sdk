package arcpay

import (
	"context"
	"testing"
)

func TestSubmitPaymentCardRefusesAForeignTargetAndBadCards(t *testing.T) {
	client, err := NewClient(ClientOptions{SecretKey: "sk_test_key"})
	if err != nil {
		t.Fatal(err)
	}
	card := PaymentCard{PAN: []byte("4111111111111111"), CVV: []byte("123"), ExpiryMonth: 3, ExpiryYear: 2030}
	if got, want := string(paymentCardBody(card)), `{"pan":"4111111111111111","cvv":"123","expiry_month":"03","expiry_year":"2030"}`; got != want {
		t.Fatalf("body = %s, want %s", got, want)
	}
	good := "https://cards.arcpay.space" + paymentCardPath
	for name, tc := range map[string]struct {
		url  string
		card PaymentCard
		code string
	}{
		"other host":  {"https://cards.example.com" + paymentCardPath, card, "invalid_card_entry_url"},
		"payout path": {"https://cards.arcpay.space" + disbursementPANPath, card, "invalid_card_entry_url"},
		"bad cvv":     {good, PaymentCard{PAN: card.PAN, CVV: []byte("1a3"), ExpiryMonth: 3, ExpiryYear: 2030}, "invalid_cvv"},
		"bad expiry":  {good, PaymentCard{PAN: card.PAN, CVV: card.CVV, ExpiryMonth: 13, ExpiryYear: 2030}, "invalid_expiry"},
	} {
		_, err := client.SubmitPaymentCard(context.Background(), PaymentCardEntryTicket{Ticket: "t", CardEntryURL: tc.url}, tc.card, RequestOptions{})
		apiErr, ok := err.(*Error)
		if !ok || apiErr.Code != tc.code {
			t.Errorf("%s: err = %v, want code %s", name, err, tc.code)
		}
	}
}
