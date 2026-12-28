package arcpay

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
)

// paymentCardPath is the only card-entry path a payment card is sent to from a server.
const paymentCardPath = "/v1/card-entry/server-payment"

// PaymentCardEntryTicket admits one card of one payment to the card-entry host.
type PaymentCardEntryTicket struct {
	// Ticket is a secret: do not log it.
	Ticket       string `json:"ticket"`
	CardEntryURL string `json:"card_entry_url"`
	ExpiresAt    string `json:"expires_at"`
}

// PaymentCard is the card your server collected. Only for merchants in PCI DSS
// scope that Arc Pay has enabled; everyone else uses Hosted Fields. Clear the
// slices after the call.
type PaymentCard struct {
	PAN []byte
	CVV []byte
	// ExpiryMonth is 1 to 12, ExpiryYear has four digits.
	ExpiryMonth int
	ExpiryYear  int
}

// PaymentCardToken is what Execute takes instead of the card.
type PaymentCardToken struct {
	CardTokenID string `json:"card_token_id"`
	CardMask    string `json:"card_mask"`
	CardScheme  string `json:"card_scheme"`
	CardBIN     string `json:"card_bin"`
}

// CreatePaymentCardEntryTicket issues a ticket to send the card of a payment from
// your server with SubmitPaymentCard. It needs a secret key; no card data passes
// through this call.
func (c *Client) CreatePaymentCardEntryTicket(ctx context.Context, paymentID string, opts RequestOptions) (PaymentCardEntryTicket, error) {
	var out PaymentCardEntryTicket
	if err := requireNonBlank(paymentID, "payment_id"); err != nil {
		return out, err
	}
	err := c.send(ctx, http.MethodPost, "/payments/"+url.PathEscape(paymentID)+"/card-entry-ticket", struct{}{}, "", opts.Timeout, &out)
	return out, err
}

// SubmitPaymentCard posts the card from your server to ticket.CardEntryURL,
// authenticated by the ticket only: no API key, no Origin. The URL must be the
// server payment path on a card host of this client, redirects are not followed
// and the request is never retried automatically. After a retryable error call
// again with the same ticket and card; another card needs a new ticket.
func (c *Client) SubmitPaymentCard(ctx context.Context, ticket PaymentCardEntryTicket, card PaymentCard, opts RequestOptions) (PaymentCardToken, error) {
	var none PaymentCardToken
	target, err := c.cardEntryTarget(ticket.Ticket, ticket.CardEntryURL, paymentCardPath)
	if err != nil {
		return none, err
	}
	if !validPAN(card.PAN) {
		return none, invalidPAN()
	}
	if len(card.CVV) < 3 || len(card.CVV) > 4 || !asciiDigits(card.CVV) {
		return none, &Error{Type: ValidationError, Code: "invalid_cvv", Message: "cvv must be 3 or 4 digits", Param: "cvv", Retryable: false}
	}
	if card.ExpiryMonth < 1 || card.ExpiryMonth > 12 || card.ExpiryYear < 2000 || card.ExpiryYear > 9999 {
		return none, &Error{Type: ValidationError, Code: "invalid_expiry", Message: "expiry must be a month 1 to 12 and a four digit year", Param: "expiry_month", Retryable: false}
	}
	var answer PaymentCardToken
	if err := c.postCard(ctx, ticket.Ticket, target, paymentCardBody(card), opts, &answer); err != nil {
		return none, err
	}
	if answer.CardTokenID == "" {
		return none, unreadableCardEntryResponse()
	}
	return answer, nil
}

// paymentCardBody builds the body in one buffer the transport wipes. Digits need
// no JSON escaping.
func paymentCardBody(card PaymentCard) []byte {
	body := make([]byte, 0, 96)
	body = append(append(body, `{"pan":"`...), card.PAN...)
	body = append(append(body, `","cvv":"`...), card.CVV...)
	body = fmt.Appendf(body, `","expiry_month":"%02d","expiry_year":"%04d"}`, card.ExpiryMonth, card.ExpiryYear)
	return body
}

func asciiDigits(value []byte) bool {
	for _, digit := range value {
		if digit < '0' || digit > '9' {
			return false
		}
	}
	return true
}
