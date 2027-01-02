package apispec

import (
	"encoding/json"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"

	arcpay "github.com/Arc-pay/js-sdk/go"
)

// direction says how the SDK uses a type: it sends requests and reads responses.
type direction int

const (
	sends direction = iota
	reads
)

// contract pairs a hand-written SDK type with the generated type of the same
// body. drift lists the JSON paths (dot separated) where the two are known to
// disagree; each entry must still disagree, so a fix fails the test until the
// entry is removed.
type contract struct {
	name  string
	sdk   any
	spec  any
	dir   direction
	drift []string
}

func contracts() []contract {
	return []contract{
		// Payments
		{name: "POST /payments", sdk: arcpay.CreatePaymentRequest{}, spec: CreatePaymentRequest{}, dir: sends},
		{name: "payment", sdk: arcpay.Payment{}, spec: Payment{}, dir: reads},
		{name: "GET /payments", sdk: arcpay.PaymentList{}, spec: PaymentList{}, dir: reads},
		{name: "POST /cards/setup", sdk: arcpay.CreateCardSetupRequest{}, spec: CreateCardSetupRequest{}, dir: sends},
		{name: "capture", sdk: arcpay.CaptureRequest{}, spec: CaptureRequest{}, dir: sends},
		{name: "cancel", sdk: arcpay.CancelPaymentRequest{}, spec: CancelPaymentRequest{}, dir: sends},
		{name: "void", sdk: arcpay.VoidRequest{}, spec: VoidRequest{}, dir: sends},
		{name: "refund request", sdk: arcpay.CreateRefundRequest{}, spec: CreateRefundRequest{}, dir: sends},
		{name: "refund", sdk: arcpay.Refund{}, spec: Refund{}, dir: reads},
		{name: "execute card", sdk: arcpay.CardExecutePaymentRequest{}, spec: ExecutePaymentRequest{}, dir: sends},
		{name: "execute bank card route", sdk: arcpay.BankCardRouteExecutePaymentRequest{}, spec: ExecutePaymentRequest{}, dir: sends},
		// Fields the spec no longer declares and the API accepts or omits; the
		// SDK drops them in its own change.
		{name: "execute wallet", sdk: arcpay.WalletExecutePaymentRequest{}, spec: ExecutePaymentRequest{}, dir: sends, drift: []string{"wallet_interaction.phone"}},
		{name: "execute wallet token", sdk: arcpay.WalletTokenExecutePaymentRequest{}, spec: ExecutePaymentRequest{}, dir: sends},
		{name: "execute response", sdk: arcpay.ExecutePaymentResponse{}, spec: ExecutePaymentResponse{}, dir: reads},
		{name: "complete 3DS method", sdk: arcpay.CompleteThreeDSMethodRequest{}, spec: Complete3dsMethodRequest{}, dir: sends},
		{name: "saved card charge", sdk: arcpay.ChargeSavedCardRequest{}, spec: ChargeSavedCardRequest{}, dir: sends},

		// Payment methods
		{
			name: "available method", sdk: arcpay.AvailablePaymentMethod{}, spec: AvailablePaymentMethod{}, dir: reads,
			drift: []string{"max_amount", "min_amount", "sandbox_requirements"},
		},
		{name: "methods summary", sdk: arcpay.PaymentMethodsSummary{}, spec: PaymentMethodsSummary{}, dir: reads},

		// Links and checkout sessions
		// Known drift: LinkPaymentMethod is shared by requests and the Link
		// response, so a request can carry display_name, which only the response
		// defines. It is omitempty: callers that leave it empty send a valid body.
		{
			name: "link request", sdk: arcpay.CreateLinkRequest{}, spec: CreateLinkRequest{}, dir: sends,
			drift: []string{"payment_methods[].display_name"},
		},
		{name: "link", sdk: arcpay.Link{}, spec: Link{}, dir: reads},
		{
			name: "checkout request", sdk: arcpay.CreateCheckoutSessionRequest{}, spec: CreateCheckoutSessionRequest{}, dir: sends,
			drift: []string{"payment_methods[].display_name"},
		},
		{name: "checkout session", sdk: arcpay.CheckoutSession{}, spec: CheckoutSession{}, dir: reads},
		{name: "checkout details", sdk: arcpay.CheckoutSessionDetails{}, spec: CheckoutSessionDetails{}, dir: reads},

		// Subscriptions
		{name: "subscription request", sdk: arcpay.CreateSubscriptionRequest{}, spec: CreateSubscriptionRequest{}, dir: sends},
		{name: "subscription", sdk: arcpay.Subscription{}, spec: Subscription{}, dir: reads},
		{name: "subscription list", sdk: arcpay.SubscriptionList{}, spec: SubscriptionList{}, dir: reads},
		{name: "cancel subscription", sdk: arcpay.CancelSubscriptionRequest{}, spec: CancelSubscriptionRequest{}, dir: sends},
		{name: "pause subscription", sdk: arcpay.PauseSubscriptionRequest{}, spec: PauseSubscriptionRequest{}, dir: sends},
		{name: "billing hold request", sdk: arcpay.CreateBillingHoldRequest{}, spec: CreateBillingHoldRequest{}, dir: sends},
		{name: "bind billing hold", sdk: arcpay.BindBillingHoldPaymentRequest{}, spec: BindBillingHoldPaymentRequest{}, dir: sends},
		{name: "pay subscription", sdk: arcpay.PaySubscriptionRequest{}, spec: PaySubscriptionRequest{}, dir: sends},
		{name: "update subscription", sdk: arcpay.UpdateSubscriptionTermsRequest{}, spec: UpdateSubscriptionRequest{}, dir: sends},
		{name: "billing cycle", sdk: arcpay.BillingCycle{}, spec: BillingCycle{}, dir: reads},
		{name: "billing cycles", sdk: arcpay.BillingCycleList{}, spec: BillingCycleList{}, dir: reads},

		// Saved cards
		{name: "saved cards", sdk: arcpay.SavedCardList{}, spec: SavedCardList{}, dir: reads},

		// Customer transfers
		{
			name: "transfer session request", sdk: arcpay.CreateCustomerTransferSessionRequest{}, spec: CreateCustomerTransferSessionRequest{}, dir: sends,
			drift: []string{"payer.payer_account", "payer.payer_inn"},
		},
		{name: "transfer session", sdk: arcpay.CustomerTransferSession{}, spec: CustomerTransferSession{}, dir: reads},
		{name: "disbursement request", sdk: arcpay.CreateCustomerDisbursementRequest{}, spec: CreateCustomerDisbursementRequest{}, dir: sends},
		{name: "SBP disbursement request", sdk: arcpay.CreateCustomerSbpDisbursementRequest{}, spec: CreateCustomerSbpDisbursementRequest{}, dir: sends},
		{name: "SBP banks", sdk: arcpay.CustomerSbpBankList{}, spec: CustomerSbpBankList{}, dir: reads},
		{name: "cancel disbursement", sdk: arcpay.CancelCustomerDisbursementRequest{}, spec: CancelCustomerDisbursementRequest{}, dir: sends},
		{name: "disbursement", sdk: arcpay.CustomerDisbursement{}, spec: CustomerDisbursement{}, dir: reads},
		{name: "disbursements", sdk: arcpay.CustomerDisbursementList{}, spec: CustomerDisbursementList{}, dir: reads},
		{name: "transfer cards", sdk: arcpay.CustomerTransferCardList{}, spec: CustomerTransferCardList{}, dir: reads},
		{name: "transfer card setup request", sdk: arcpay.CreateCustomerTransferCardSetupRequest{}, spec: CreateCustomerTransferCardSetupRequest{}, dir: sends},
		{name: "transfer card setup", sdk: arcpay.CustomerTransferCardSetup{}, spec: CustomerTransferCardSetup{}, dir: reads},
		{name: "card entry ticket request", sdk: arcpay.CreateCustomerDisbursementCardEntryTicketRequest{}, spec: IssueCustomerDisbursementCardEntryTicketRequest{}, dir: sends},
		{name: "card entry ticket", sdk: arcpay.CustomerDisbursementCardEntryTicket{}, spec: CustomerDisbursementCardEntryTicket{}, dir: reads},
	}
}

// TestSDKTypesMatchSpec fails when a hand-written SDK type names a JSON field
// the public spec does not define, gives a field another JSON kind, or (for a
// request) lacks a field the spec requires.
func TestSDKTypesMatchSpec(t *testing.T) {
	for _, c := range contracts() {
		t.Run(c.name, func(t *testing.T) {
			var problems []string
			compare(reflect.TypeOf(c.sdk), reflect.TypeOf(c.spec), c.dir, "", &problems)
			for _, d := range c.drift {
				i := slices.IndexFunc(problems, func(p string) bool { return strings.HasPrefix(p, d+": ") })
				if i < 0 {
					t.Errorf("drift %q is fixed: remove it from the contract", d)
					continue
				}
				problems = slices.Delete(problems, i, i+1)
			}
			for _, p := range problems {
				t.Error(p)
			}
		})
	}
}

type field struct {
	typ      reflect.Type
	optional bool // omitempty or a pointer
}

// jsonFields lists the JSON object fields of a struct, following embedded
// structs the way encoding/json does. Types with their own MarshalJSON are
// compared by the struct they marshal (see marshalView).
func jsonFields(t reflect.Type) map[string]field {
	out := map[string]field{}
	for f := range t.Fields() {
		if !f.IsExported() && !f.Anonymous {
			continue
		}
		tag := f.Tag.Get("json")
		if tag == "-" {
			continue
		}
		name, opts, _ := strings.Cut(tag, ",")
		if f.Anonymous && name == "" {
			inner := f.Type
			if inner.Kind() == reflect.Pointer {
				inner = inner.Elem()
			}
			if inner.Kind() == reflect.Struct {
				maps.Copy(out, jsonFields(inner))
				continue
			}
		}
		if name == "" {
			name = f.Name
		}
		out[name] = field{
			typ:      f.Type,
			optional: strings.Contains(opts, "omitempty") || strings.Contains(opts, "omitzero") || f.Type.Kind() == reflect.Pointer,
		}
	}
	return out
}

// marshalView returns the extra fields a custom MarshalJSON adds; the SDK
// keeps the one such case (BankCardRouteExecutePaymentRequest) small.
func marshalView(t reflect.Type) map[string]field {
	fields := jsonFields(t)
	if t == reflect.TypeFor[arcpay.BankCardRouteExecutePaymentRequest]() {
		fields["payment_method"] = field{typ: reflect.TypeFor[arcpay.PaymentMethod]()}
	}
	return fields
}

var rawMessage = reflect.TypeFor[json.RawMessage]()

// kind is the JSON kind a Go type encodes to.
func kind(t reflect.Type) string {
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	switch {
	case t == rawMessage, t.Kind() == reflect.Interface:
		return "any"
	case isUnion(t):
		return "any"
	}
	switch t.Kind() {
	case reflect.String:
		return "string"
	case reflect.Bool:
		return "boolean"
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return "integer"
	case reflect.Float32, reflect.Float64:
		return "number"
	case reflect.Slice, reflect.Array:
		return "array"
	case reflect.Map, reflect.Struct:
		return "object"
	default:
		return t.Kind().String()
	}
}

// isUnion reports an oapi-codegen oneOf/anyOf type: a struct around an
// unexported json.RawMessage. Its shape is checked by the variant contracts.
func isUnion(t reflect.Type) bool {
	if t.Kind() != reflect.Struct {
		return false
	}
	f, ok := t.FieldByName("union")
	return ok && f.Type == rawMessage
}

func elem(t reflect.Type) reflect.Type {
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	return t
}

func compare(sdk, spec reflect.Type, dir direction, path string, problems *[]string) {
	sdk, spec = elem(sdk), elem(spec)
	sdkKind, specKind := kind(sdk), kind(spec)
	if sdkKind == "any" || specKind == "any" {
		return
	}
	if sdkKind != specKind && (sdkKind != "integer" || specKind != "number") {
		*problems = append(*problems, path+": SDK "+sdkKind+", spec "+specKind)
		return
	}
	switch sdk.Kind() {
	case reflect.Slice, reflect.Array, reflect.Map:
		// A spec object with properties and additionalProperties is a struct;
		// an SDK map cannot be checked field by field against it.
		if spec.Kind() == reflect.Slice || spec.Kind() == reflect.Array || spec.Kind() == reflect.Map {
			compare(sdk.Elem(), spec.Elem(), dir, path+"[]", problems)
		}
		return
	case reflect.Struct:
	default:
		return
	}
	if spec.Kind() != reflect.Struct {
		// A spec free-form object (map) accepts any SDK struct.
		return
	}
	sdkFields, specFields := marshalView(sdk), jsonFields(spec)
	for name, f := range sdkFields {
		child := join(path, name)
		s, ok := specFields[name]
		if !ok {
			*problems = append(*problems, child+": SDK field not in spec")
			continue
		}
		compare(f.typ, s.typ, dir, child, problems)
	}
	if dir != sends {
		return
	}
	for name, s := range specFields {
		if s.optional {
			continue
		}
		if _, ok := sdkFields[name]; !ok {
			*problems = append(*problems, join(path, name)+": spec requires a field the SDK cannot send")
		}
	}
}

func join(path, name string) string {
	if path == "" {
		return name
	}
	return path + "." + name
}
