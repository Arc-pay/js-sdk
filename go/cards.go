package arcpay

import (
	"context"
	"net/http"
	"net/url"
	"strings"
)

type SavedCard struct {
	CardTokenID string `json:"card_token_id"`
	CardMask    string `json:"card_mask"`
	CardScheme  string `json:"card_scheme"`
	ExpiryMonth int    `json:"expiry_month,omitempty"`
	ExpiryYear  int    `json:"expiry_year,omitempty"`
	BankCode    string `json:"bank_code"`
	// IsActive is false for a card that stays listed but can no longer be charged.
	IsActive   bool   `json:"is_active"`
	CreatedAt  string `json:"created_at"`
	LastUsedAt string `json:"last_used_at,omitempty"`
}

type SavedCardList struct {
	Cards []SavedCard `json:"cards"`
}

type SavedCardsQuery struct {
	// CustomerID is the customer the card was saved for.
	CustomerID string
}

func (c *Client) ListSavedCards(ctx context.Context, query SavedCardsQuery, opts RequestOptions) (SavedCardList, error) {
	var out SavedCardList
	if err := requireNonBlank(query.CustomerID, "customer_id"); err != nil {
		return out, err
	}
	path := appendQuery("/cards", url.Values{"customer_id": {query.CustomerID}})
	err := c.request(ctx, http.MethodGet, path, nil, "", opts.Timeout, &out)
	return out, err
}

// DeleteSavedCard revokes a saved-card or payout token bound to this customer.
// It is not retried.
func (c *Client) DeleteSavedCard(ctx context.Context, cardTokenID string, query SavedCardsQuery, opts RequestOptions) error {
	if err := requireNonBlank(query.CustomerID, "customer_id"); err != nil {
		return err
	}
	path := appendQuery("/cards/"+url.PathEscape(cardTokenID), url.Values{"customer_id": {query.CustomerID}})
	return c.send(ctx, http.MethodDelete, path, nil, "", opts.Timeout, nil)
}

// requireNonBlank stops a request that would lose its owner or filter.
func requireNonBlank(value, param string) error {
	if strings.TrimSpace(value) == "" {
		return &Error{Type: ValidationError, Code: "invalid_request", Message: param + " must not be blank", Param: param, Retryable: false}
	}
	return nil
}

func appendQuery(path string, values url.Values) string {
	if encoded := values.Encode(); encoded != "" {
		return path + "?" + encoded
	}
	return path
}
