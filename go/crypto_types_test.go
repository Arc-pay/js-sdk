package arcpay

import (
	"encoding/json"
	"testing"
)

func TestPaymentCryptoFieldsDecodeAndEncode(t *testing.T) {
	var p Payment
	body := `{"id":"pay_1","amount":150000,"currency":"RUB","payment_method":"crypto","status":"pending",
	"payer_asset":{"code":"USDT","network":"tron","payer_amount":"18.48","rate":"0.01232"},
	"pending_action":{"type":"crypto_transfer","crypto_transfer":{"address":"T123","tag":"7","expires_at":"2026-12-10T10:00:00Z"}}}`
	if err := json.Unmarshal([]byte(body), &p); err != nil {
		t.Fatal(err)
	}
	if p.PayerAsset == nil || p.PayerAsset.Code != "USDT" || p.PayerAsset.PayerAmount != "18.48" || p.PayerAsset.Rate != "0.01232" {
		t.Fatalf("payer_asset: %+v", p.PayerAsset)
	}
	if p.PendingAction == nil || p.PendingAction.CryptoTransfer == nil || p.PendingAction.CryptoTransfer.Address != "T123" {
		t.Fatalf("pending_action: %+v", p.PendingAction)
	}

	req := CreatePaymentRequest{PayerAsset: &PayerAssetRequest{Code: "USDT", Network: "tron"}}
	out, err := json.Marshal(req)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(out, &m); err != nil {
		t.Fatal(err)
	}
	pa, ok := m["payer_asset"].(map[string]any)
	if !ok || pa["code"] != "USDT" || pa["network"] != "tron" {
		t.Fatalf("request payer_asset: %s", out)
	}
	out, _ = json.Marshal(CreatePaymentRequest{})
	if _, present := func() (any, bool) {
		var mm map[string]any
		_ = json.Unmarshal(out, &mm)
		v, ok := mm["payer_asset"]
		return v, ok
	}(); present {
		t.Fatalf("payer_asset must be omitted: %s", out)
	}
}
