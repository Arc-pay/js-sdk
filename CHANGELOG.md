# Changelog

## 0.4.2

0.4.0 and 0.4.1 were tagged for Go only and never published to npm; 0.4.2 carries their
changes and updates the development dependencies js-yaml and minimatch.

- **Security, breaking for branded card hosts:** the browser
  `createCustomerTransferSessionClient().tokenizeCard` sends a card only to
  `cards.arcpay.space`, `dev-cards.arcpay.space` or `debug-cards.arcpay.space`
  (before: any https host except the API's) and does not follow redirects. On
  your own branded domains pass your card host:
  `createCustomerTransferSessionClient(sessionId, apiBase, { cardEntryHosts: ["cards.example.com"] })`.
  The list replaces the Arc Pay hosts, as in `submitWalletToken`. Take it from
  your configuration, never from a ticket. Without it the call fails with
  `invalid_card_entry_url` and no card data is sent. Hosted Fields are not affected.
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
