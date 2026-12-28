# Changelog

## 0.4.0 (not yet published)

- **Required for subscriptions:** the TypeScript and Go subscription methods call
  `/v1/subscriptions`. `/v1/subscriptions-v2`, used by 0.3.2 and earlier, is
  removed from the API, so subscription calls of those releases stop working.
- Go: `CreatePaymentCardEntryTicket` and `SubmitPaymentCard` send a card from
  your server, for merchants in PCI DSS scope that Arc Pay has enabled;
  `CardBrowserInfo.IPAddress` reports the payer's address.
- Disbursement types gain `decline_code`, `replaced_by_disbursement_id` and
  `bank_backref`; transfer requests and responses gain `external_id`.
  `external_reference` still works and is deprecated.
- Payment link types gain `callback_url`; `webhook_url` is deprecated. Link
  creation `description` is deprecated: the API refuses a non-blank value.
- The `expired` subscription status is deprecated: the API never returns it.
- Go: `ExternalReference` of a transfer session request is omitted when empty.
- `payment_mode` is removed from the TypeScript and Go request types.
