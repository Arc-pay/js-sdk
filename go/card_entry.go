package arcpay

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
)

const (
	minPANDigits = 13
	maxPANDigits = 19
	// disbursementPANPath is the only card-entry path a payout card is sent to.
	disbursementPANPath = "/v1/card-entry/disbursement-pan"
	// maxCardEntryResponse bounds the answer of the card-entry host.
	maxCardEntryResponse = 64 << 10
)

var (
	safeErrorCodePattern = regexp.MustCompile(`^[a-z][a-z_]{0,63}$`)
	// apiHostPattern splits api.<domain> and <env>-api.<domain>.
	apiHostPattern = regexp.MustCompile(`^((?:[a-z0-9]+-)?)api\.(.+)$`)
)

type CreateCustomerDisbursementCardEntryTicketRequest struct {
	// CustomerReference is the recipient the card belongs to; the API generates an
	// anonymous one when it is empty.
	CustomerReference string `json:"customer_reference,omitempty"`
}

// CustomerDisbursementCardEntryTicket admits one recipient card to the card-entry host.
type CustomerDisbursementCardEntryTicket struct {
	// Ticket is a secret: do not log it.
	Ticket            string `json:"ticket"`
	CardEntryURL      string `json:"card_entry_url"`
	ExpiresAt         string `json:"expires_at"`
	CustomerReference string `json:"customer_reference"`
}

type TokenizeCustomerDisbursementCardResponse struct {
	CustomerReference string `json:"customer_reference,omitempty"`
	CardTokenID       string `json:"card_token_id"`
	CardMask          string `json:"card_mask"`
	CardScheme        string `json:"card_scheme"`
	CardBIN           string `json:"card_bin"`
}

// CreateCustomerDisbursementCardEntryTicket issues a ticket for the server PAN path;
// send the card with SubmitCustomerDisbursementCard. No card data passes through this
// call.
func (c *Client) CreateCustomerDisbursementCardEntryTicket(ctx context.Context, body CreateCustomerDisbursementCardEntryTicketRequest, opts RequestOptions) (CustomerDisbursementCardEntryTicket, error) {
	var out CustomerDisbursementCardEntryTicket
	err := c.send(ctx, http.MethodPost, "/customer-disbursements/card-entry-ticket", body, "", opts.Timeout, &out)
	return out, err
}

// SubmitCustomerDisbursementCard posts {"pan": ...} from your server to
// ticket.CardEntryURL, authenticated by the ticket only: no API key, no Origin.
//
// The URL host must be the card host of this client (see
// ClientOptions.CardEntryHosts) and the path the disbursement card-entry path, so a
// tampered ticket cannot redirect a card elsewhere.
//
// pan is 13 to 19 ASCII digits. The SDK does not keep or modify the slice; clear it
// after the call. The URL must be https, redirects are not followed and the request is
// never retried automatically. After a retryable error you may call again with the same
// ticket and card (it returns the same token); another card needs a new ticket. Errors
// carry no text from the transport or the response body.
func (c *Client) SubmitCustomerDisbursementCard(ctx context.Context, ticket CustomerDisbursementCardEntryTicket, pan []byte, opts RequestOptions) (TokenizeCustomerDisbursementCardResponse, error) {
	var out TokenizeCustomerDisbursementCardResponse
	target, err := c.cardEntryTarget(ticket.Ticket, ticket.CardEntryURL, disbursementPANPath)
	if err != nil {
		return out, err
	}
	if !validPAN(pan) {
		return out, invalidPAN()
	}
	// Digits need no JSON escaping, so the PAN is copied into one buffer only.
	const prefix, suffix = `{"pan":"`, `"}`
	payload := make([]byte, 0, len(prefix)+len(pan)+len(suffix))
	payload = append(append(append(payload, prefix...), pan...), suffix...)
	var answer TokenizeCustomerDisbursementCardResponse
	if err := c.postCard(ctx, ticket.Ticket, target, payload, opts, &answer); err != nil {
		return out, err
	}
	if answer.CardTokenID == "" {
		return out, unreadableCardEntryResponse()
	}
	return answer, nil
}

func invalidPAN() *Error {
	return &Error{Type: ValidationError, Code: "invalid_card_number", Message: "pan must be 13 to 19 digits", Param: "pan", Retryable: false}
}

func unreadableCardEntryResponse() *Error {
	return &Error{Type: APIError, Code: "invalid_response", Message: "Card-entry response could not be read", Retryable: false}
}

// cardEntryTarget accepts only the given path on a card host of this client, so a
// tampered ticket cannot redirect a card elsewhere.
func (c *Client) cardEntryTarget(ticket, cardEntryURL, path string) (*url.URL, error) {
	if err := requireNonBlank(ticket, "ticket"); err != nil {
		return nil, err
	}
	target, parseErr := url.Parse(cardEntryURL)
	if parseErr != nil || target.Scheme != "https" || target.Host == "" || target.User != nil {
		return nil, &Error{Type: ValidationError, Code: "invalid_card_entry_url", Message: "card_entry_url must be an absolute https URL", Param: "card_entry_url", Retryable: false}
	}
	if target.Path != path || target.RawQuery != "" || !slices.Contains(c.cardEntryHosts, strings.ToLower(target.Hostname())) {
		return nil, &Error{Type: ValidationError, Code: "invalid_card_entry_url", Message: "card_entry_url is not an allowed card-entry host; list a brand card host in ClientOptions.CardEntryHosts", Param: "card_entry_url", Retryable: false}
	}
	return target, nil
}

// postCard sends one card body, authenticated by the ticket only, and wipes it.
func (c *Client) postCard(ctx context.Context, ticket string, target *url.URL, payload []byte, opts RequestOptions, out any) error {
	body := &wipingBody{data: payload}
	timeout, timeoutErr := c.requestTimeout(opts.Timeout)
	if timeoutErr != nil {
		_ = body.Close()
		return timeoutErr
	}
	attemptCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(attemptCtx, http.MethodPost, target.String(), body)
	if err != nil {
		_ = body.Close()
		return &Error{Type: ValidationError, Code: "invalid_request", Message: "Card-entry request could not be built", Retryable: false}
	}
	// GetBody stays nil: the body cannot be replayed.
	req.ContentLength = int64(len(payload))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "ArcPay-Go/"+goSDKVersion)
	req.Header.Set("X-Card-Entry-Ticket", ticket)

	httpClient := *c.httpClient
	httpClient.Jar = nil
	httpClient.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := httpClient.Do(req)
	if err != nil {
		if attemptCtx.Err() == context.DeadlineExceeded && ctx.Err() == nil {
			return &Error{Type: APIError, Code: "request_timeout", Message: "Card-entry request timed out", Retryable: true}
		}
		return &Error{Type: NetworkError, Message: "Card-entry request failed", Retryable: ctx.Err() == nil}
	}
	defer res.Body.Close()
	answer := io.LimitReader(res.Body, maxCardEntryResponse)
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return cardEntryError(res, answer)
	}
	if decodeErr := json.NewDecoder(answer).Decode(out); decodeErr != nil {
		return unreadableCardEntryResponse()
	}
	return nil
}

// cardEntryError keeps only the error type and a well-formed code of the response.
func cardEntryError(res *http.Response, body io.Reader) *Error {
	var envelope errorEnvelope
	// A non-JSON body (for example 413) leaves the envelope empty; the status decides.
	if err := json.NewDecoder(body).Decode(&envelope); err != nil {
		envelope = errorEnvelope{}
	}
	errType := publicErrorType(envelope.Error.Type, res.StatusCode)
	if res.StatusCode == http.StatusTooManyRequests {
		errType = RateLimitError
	}
	code := envelope.Error.Code
	if !safeErrorCodePattern.MatchString(code) {
		code = ""
	}
	return &Error{
		Type:              errType,
		Code:              code,
		Message:           fmt.Sprintf("Card-entry request failed with status %d", res.StatusCode),
		RequestID:         res.Header.Get("X-Request-ID"),
		Retryable:         isRetryableError(errType, res.StatusCode, code),
		RetryAfterSeconds: retryAfterSeconds(res.Header.Get("Retry-After")),
	}
}

// cardEntryHosts lists the host names a card may be sent to.
func cardEntryHosts(override []string, apiBase string) []string {
	if len(override) > 0 {
		hosts := make([]string, 0, len(override))
		for _, host := range override {
			hosts = append(hosts, strings.ToLower(strings.TrimSpace(host)))
		}
		return hosts
	}
	base, err := url.Parse(apiBase)
	if err != nil {
		return nil
	}
	match := apiHostPattern.FindStringSubmatch(strings.ToLower(base.Hostname()))
	if match == nil {
		return nil
	}
	return []string{match[1] + "cards." + match[2]}
}

func validPAN(pan []byte) bool {
	if len(pan) < minPANDigits || len(pan) > maxPANDigits {
		return false
	}
	for _, digit := range pan {
		if digit < '0' || digit > '9' {
			return false
		}
	}
	return true
}

// wipingBody zeroes the request body when the transport closes it. The transport may
// do that on another goroutine after Do returns, hence the lock.
type wipingBody struct {
	mu     sync.Mutex
	data   []byte
	offset int
	closed bool
}

func (b *wipingBody) Read(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.closed {
		return 0, http.ErrBodyReadAfterClose
	}
	if b.offset >= len(b.data) {
		return 0, io.EOF
	}
	n := copy(p, b.data[b.offset:])
	b.offset += n
	return n, nil
}

func (b *wipingBody) Close() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	clear(b.data)
	b.closed = true
	return nil
}
