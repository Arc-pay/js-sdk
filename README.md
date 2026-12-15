# Arc Pay JavaScript SDK

Browser and server SDK for Arc Pay integrations.

## Install

```sh
npm install @thavguard/arc-pay
```

## Browser SDK

```ts
import { ArcPay } from "@thavguard/arc-pay/js";

const arcpay = await ArcPay.load("pk_test_...");
const elements = arcpay.elements();
```

`ArcPay.load()` takes the publishable key as the first argument. Sandbox/live is
inferred from the key prefix (`pk_test_` or `pk_live_`). Hosted Fields are served
from `https://sdk.arcpay.space` and tokenize against the Arc Pay public API
configured for that iframe app.

### Script tag builds

`dist/cdn/arcpay.global.js` is the full browser bundle (`window.ArcPay.ArcPay`, `confirmPayment`,
3DS actions, customer transfers). If a page only mounts Hosted Fields, load
`dist/cdn/arcpay.fields.global.js` instead: the same `ArcPay.ArcPay.load(...)` and
`ArcPay.ArcPayError`, about 38% smaller gzipped (7.5 KB instead of 12.1 KB). Bundler users
need neither: the package is side-effect free and tree-shakes.

## React Bindings

```ts
import { ArcPayProvider, useArcPay } from "@thavguard/arc-pay/react";
```

## Server SDK

```ts
import { createArcPayClient } from "@thavguard/arc-pay/server";

const client = createArcPayClient({
  secretKey: "sk_test_...",
  timeoutMs: 30_000,
  maxNetworkRetries: 1,
});
```

Amounts are integer minor units. Never pass card PAN or CVV to server APIs; use Hosted Fields for browser card entry.

Browser pages using Hosted Fields must allow frames from `https://sdk.arcpay.space`
and API connections to `https://api.arcpay.space`. If your Content Security
Policy also governs telemetry, allow connections to your configured Sentry ingest
host or disable browser telemetry at your application layer.

Card data never goes to the API host. When card data is posted straight from the
page (for example the customer-transfer session client), the page must also
allow the card-entry origin in `connect-src`. The host comes from the
`card_entry_url` in the ticket response: `https://cards.arcpay.space` in
production, `https://dev-cards.arcpay.space:30444` on dev and
`https://debug-cards.arcpay.space:30444` on debug. Hosted Fields keep card data
inside the `https://sdk.arcpay.space` iframe, so the merchant page needs only
the `frame-src` and API `connect-src` entries above.

Hosted Fields performs a browser settings check against Arc Pay API before
mounting fields. That check is internal to the SDK; merchants should configure
CSP for the public origins above, not call the settings endpoint directly.
Client-side validation can reject a card before any request with the local
codes `invalid_card_number`, `invalid_cvv`, `invalid_expiry` and `card_expired`
(expiry month already past); these are raised by the SDK, not returned by the API.
Tokenization is two requests from `https://sdk.arcpay.space`: a ticket request to the
public API (`POST /payments/{id}/card-entry-ticket`, no card data, with the
publishable key in `X-Api-Key` and the `X-Arc-Pay-API-Version` header), then the
card itself straight to the card-entry endpoint named in the ticket response
(`X-Card-Entry-Ticket` and `Content-Type` headers only). Card data never reaches
the public API host or the merchant page.

Hosted Fields formats buyer input inside the secure iframe: card numbers are
grouped with spaces and expiry dates are displayed as `MM/YY`. The tokenization
request strips those separators before sending PAN and expiry to Arc Pay, so
merchant code should not read, mirror, or reformat card details outside the
iframe.

### Hosted Fields appearance

Hosted Fields are secure iframe inputs. The merchant page owns layout and
container styling: labels, wrappers, spacing, borders, shadows, error text, and
the submit button should be regular merchant CSS. Arc Pay only styles the input
text inside each iframe through a typed, allowlisted `appearance` contract.

```ts
const elements = arcpay.elements({
  appearance: {
    variables: {
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: "16px",
      lineHeight: "24px",
      colorText: "#111827",
      colorPlaceholder: "#9ca3af",
      colorDanger: "#dc2626",
      caretColor: "#111827",
      border: "0",
      borderRadius: "6px",
      boxShadow: "none",
      height: "44px",
      padding: "10px 12px",
      outline: "none",
    },
    rules: {
      focus: { "font-weight": "600" },
      invalid: { color: "#dc2626" },
      complete: { color: "#047857" },
    },
  },
});

const card = elements.create("card", {
  placeholder: "1234 1234 1234 1234",
  appearance: {
    rules: {
      base: { "font-weight": "500" },
    },
  },
});

card.mount("#card");
```

For full merchant-owned layout control, use split Hosted Fields. Each field is a
separate secure iframe, so merchant CSS controls the outer grid, spacing,
labels, and wrappers independently:

```ts
const elements = arcpay.elements({ appearance });
const cardNumber = elements.create("cardNumber", {
  placeholder: "1234 1234 1234 1234",
});
const cardExpiry = elements.create("cardExpiry", { placeholder: "MM/YY" });
const cardCvv = elements.create("cardCvv", { placeholder: "CVV" });

cardNumber.mount("#card-number");
cardExpiry.mount("#card-expiry");
cardCvv.mount("#card-cvv");

const token = await elements.tokenize(paymentId, idempotencyKey);
```

The caller owns `idempotencyKey`: generate one key for each payment and
tokenization attempt, then pass that same key when replaying an unresolved
request. If the outcome is unknown (for example, a timeout), reconcile the
payment before deciding what to do next; a retryable error must replay with the
same key and must not silently start a fresh authorization. Generate a new key
only for an explicitly new payment attempt or a different `paymentId`.

Do not mix `card` with split fields in one `Elements` instance. In split mode,
PAN, expiry, and CVV are still kept inside Arc Pay iframes and synchronized only
over the Arc Pay same-origin channel for tokenization; merchant JavaScript
receives readiness, focus, validation, brand, and tokenization result events,
not raw card data. Split fields require browser `BroadcastChannel` support.
The channel is restricted to the Arc Pay iframe origin and the current top-level
site partition; merchant-provided MessagePorts are never used for field values.

#### Fonts and numerals

Hosted Fields run in their own origin with `font-src 'self'`, so `@font-face`
rules and font URLs from the merchant page cannot reach them. Fonts are
therefore served by Arc Pay: reference a bundled family by name in
`fontFamily` / `font-family` and add a fallback stack.

Bundled families: **Geologica** and **Inter** (Latin, Latin Extended, Cyrillic,
Cyrillic Extended; variable weight 100-900). Both have tabular numerals. Only
the subsets a field actually needs are downloaded, and the digit subset is
fetched before `ready` so numbers are not first painted in a fallback font.

```ts
const elements = arcpay.elements({
  appearance: {
    variables: {
      fontFamily: "Geologica, system-ui, sans-serif",
      fontWeight: "400",
      fontVariantNumeric: "tabular-nums", // fixed-width digits while typing
    },
    rules: {
      // any allowlisted property is also available per state
      focus: { "font-feature-settings": '"tnum" 1' },
    },
  },
});
```

`font-variant-numeric`, `font-feature-settings` and `color-scheme` are part of the allowlist
(`HostedFieldsStyleProperty`). The `arcpay` theme enables `tabular-nums` by
default; the default theme `"none"` leaves numerals untouched. Style values
that load resources (`url(...)`, `image-set(...)`, `@import`) or exceed 512
characters are dropped.

### Hosted Fields options

Every option below is optional, can be set for all fields in
`arcpay.elements({...})` and overridden per field in `elements.create(field, {...})`,
and can be changed later with `element.update({...})`. Invalid values throw an
`ArcPayError` (`invalid_hosted_fields_option`) before anything is mounted.

| Option | Default | Effect |
| --- | --- | --- |
| `locale` | `"auto"` | `"ru"`, `"en"`, `"kk"`, `"uz"`, `"az"`, `"ky"`, `"tg"`, `"hy"`, `"ka"`, `"tr"`, `"es"`, `"pt"`, `"de"`, `"fr"`, `"zh"`, `"ar"` (right to left; card inputs stay left to right). Region tags such as `pt-BR` are accepted. `"auto"` follows the browser language for default texts, errors and help. |
| `texts.placeholders` / `texts.labels` | localized | Per input: `cardNumber`, `cardExpiry`, `cardCvv`. |
| `texts.errors` | localized | `issue.message` and the screen-reader error by issue code (`HOSTED_FIELD_ISSUE_CODES`). |
| `layout` | `10px / 74px / 64px` | Composite `card` only: `gap`, `expiryWidth`, `cvvWidth` (`0` or px, rem, em, %). |
| `minHeight` | `"44px"` | Minimum iframe height. |
| `mountTimeoutMs` | `10000` | Wait for the iframe handshake before `loaderror` (`iframe_ready_timeout`); 3000-120000. Raise it for slow networks. |
| `disabled`, `readOnly` | `false` | Standard input states; style them with `rules.disabled`. |
| `autofocus` | `false` | Focus the field once it is ready. |
| `autoAdvance` | `false` | Move to the next field once one is complete and valid (composite and split). |
| `showBrandIcon` | `false` | Neutral brand badge inside the number input (Visa, Mastercard, Mir, Amex, Maestro, UnionPay, JCB, Discover, Diners). |
| `maskCvv` | `true` | `false` shows the security code as digits. |
| `expiryYearFormat` | `"YY"` | `"YYYY"` displays and accepts `MM/YYYY`. |

```ts
const elements = arcpay.elements({
  locale: "ru",
  showBrandIcon: true,
  autoAdvance: true,
  texts: { errors: { card_number_invalid: "Проверьте номер карты" } },
});
const card = elements.create("card", { layout: { gap: "8px", cvvWidth: "5rem" } });
card.on("submit", () => pay()); // Enter pressed inside a field; no card data
card.update({ disabled: true });
```

Appearance gains `rules.disabled`, `rules.hover` and `rules.autofill` (browser
autofill no longer paints its own background over your style) and
`theme: "arcpay-dark"`. `issue.message` and `help.message` follow `locale`; use
`issue.code` for logic.

New element events: `loading` (mounted, waiting for the handshake), `submit` and
`escape` (Enter/Escape inside a field). The factory emits `tokenizing`,
`tokenized` and `tokenizeerror` through `elements.on(...)`, and
`elements.tokenize(paymentId, idempotencyKey, { timeoutMs })` accepts
5000-120000 ms (default 30000).

Behaviour that now applies to everyone: a lone month digit 2-9 becomes `0X/`,
Backspace can delete past the `/` and spaces, the security code length follows
the brand (Amex 4, other known brands 3; split mode checks it at `tokenize()`),
Amex numbers must be 15 digits, expiry years more than 20 years ahead are
rejected (`card_expiry_too_far`), and a `placeholder` given to a split
`cardExpiry` / `cardCvv` element is now honored.

#### Dark and tinted checkouts

The secure iframe never paints a background of its own: `html` and `body` inside it
are transparent, and only the input takes colors from `appearance`. For a dark
checkout use `theme: "arcpay-dark"` (or set `colorText`, `colorPlaceholder` and
`colorBackground` yourself) and declare the same scheme on your page
(`html { color-scheme: dark }`) or pass `"color-scheme": "dark"` in `rules.base`:
when the embedding page and the iframe disagree about the color scheme, browsers
paint an opaque backdrop behind the iframe.

#### Container height

Every field iframe is `height: 100%` of its mount container (never below `minHeight`).
Give the container a definite height, for example
`<div id="card-number" style="height: 46px"></div>`. A container with automatic height, or
with only `min-height`, makes the browser use the default iframe height of 150px, so the
field looks several times too tall.

#### Narrow containers and local development

The composite `card` element shrinks its expiry and code columns below 340px so a
16-digit number stays readable; explicit `layout` values are never overridden. For
very small widths the split fields (separate iframes) give you full control.

Hosted Fields are served with a strict `frame-ancestors` policy per merchant
origin, and the edge refuses `http://localhost` and `http://127.0.0.1` as parent
origins in every environment. Develop against an `https://` origin (for example a
local TLS proxy or a staging host) and add it to the allowed origins of the test
merchant.

`appearance.theme` defaults to `"none"` so Arc Pay branding is not imposed on
merchant checkout pages. `theme: "arcpay"` is available for demos and quick
starts. Supported iframe properties are limited to input-level text, color,
caret, placeholder, opacity, background, border, outline, shadow, padding,
height, and box sizing. This supports flat, bordered, and underline-only fields
without cropping the iframe or breaking text centering. Container CSS such as
margin, position, transform, z-index, and background images is intentionally
dropped. The exported `HostedFieldsStyleProperty` and `HostedFieldsStyleBlock`
types expose the same allowlist to TypeScript integrations. Use element `change`
events (`isEmpty`, `isComplete`, `isValid`, `brand`, `lastFour`) to style your
own wrappers.

`@thavguard/arc-pay/server` intentionally does not expose `tokenizeCard()`.
Tokenization belongs to Hosted Fields. Direct browser calls with a publishable
key are only for explicitly approved raw-card forms; those forms handle
cardholder data in the merchant environment and require the applicable PCI DSS
controls before live traffic. Keep `sk_*` keys on your backend for payment
creation, execution, capture, void, refund, saved-card charges, payment links,
and checkout sessions.

`cancelPayment(paymentId, { reason }, { idempotencyKey })` cancels a payment
that has not been captured. Read `cancellation.state` from the result: while it
is `pending` the payer may still be charged, and an unpaid bank order can stay
open for hours. Create another payment for the same order only when
`new_attempt_allowed` is `true`. A captured payment is rejected with
`payment_already_captured`; use `createRefund`.

`getCheckoutSession(sessionId)` reads a hosted checkout session of the API key's tenant
and environment (`GET /checkout/sessions/{id}`, permission `links.read`): the amount, return
URLs, `external_id` and `metadata` you sent, the session `status`, the latest `payment_id` and
`payment_status`, every payment in `payments`, and `created_at` / `expires_at`. A session lives
6 hours; an unknown, expired or foreign id is `404`.

A session and a payment are not one-to-one: a session has up to 5 payments, one per attempt, and
webhooks carry `checkout_session_id` and `checkout_attempt`. A declined payment does not end your
order while the session is still `pending`. `completed` means a payment succeeded; `failed` means
the session ended without one. Confirm money with `getPayment` and webhooks.

`createPayment` may return `warnings` (`PaymentWarning[]`): the payment is created
anyway. `callback_url_not_approved` means the host of `callback_url` is not an
approved webhook destination, so its webhooks are not delivered until you add the
host in the portal (Settings, Domains). Ignore unknown warning codes.

Mutating server-client methods require an explicit `{ idempotencyKey }`:
`createPayment`, `createCardSetup`, `executePayment`, `capturePayment`, `voidPayment`,
`cancelPayment`,
`createRefund`, `chargeSavedCard`, `completeThreeDSMethod`, `createLink`,
`cancelLink`, `createCheckoutSession`, `createSubscription`, and
`retrySubscriptionBilling`. Missing idempotency raises
`ArcPayError` with `code="missing_idempotency_key"` before any HTTP request is
sent.

The server client sends `User-Agent: ArcPay-JS/<version>` and retries transient
network/API failures only when the request is safe to retry: `GET` requests or
mutating requests with an explicit idempotency key. Arc Pay `timeout` responses
are not retried automatically because they mean the payment is pending
confirmation; keep the same order waiting, poll `GET /payments/{id}`, and rely
on webhooks or reconciliation. Configure `timeoutMs`, `maxNetworkRetries`, and
`retryDelayMs` on the client when your backend needs stricter operational
limits.

H2H card payments require HTTPS `success_url` and `fail_url` on
`createPayment`. Arc Pay stores those URLs on the payment and redirects the
buyer back to the stored merchant URL after ACS authentication. Treat the browser
return as navigation only; confirm the final status through webhooks or
`GET /payments/{id}`.

H2H card execution returns a standardized `next_action` when the buyer must do
something in the browser. The shape is bank-agnostic: integrations branch only
on `next_action.type`, `next_action.three_ds.phase`, and Arc Pay payment
statuses. Do not branch on Sber, PSB, Alfa, Tinkoff, or any other adapter field.

`browser_info` is optional on the wire: every field may be omitted and Arc Pay
fills defaults and normalizes the values server-side (see the H2H guide).
`collectBrowserInfo()` still gathers the real browser values, which gives the
issuer the best frictionless decision.

Run `executePayment` only on your backend with a secret key. For the browser
handoff, prefer `confirmPayment()`: it collects `browser_info`, calls your
backend execute proxy, runs 3DS Method/challenge actions, optionally waits for a
terminal payment, and returns a clear result union:

- `terminal` — Arc Pay reached `authorized`, `captured`, `declined`, `failed`,
  or another terminal status.
- `requires_action` — the buyer is on the issuer ACS page and the result will
  arrive through webhook/status polling.
- `non_terminal` — no more browser action is available, but the payment is still
  pending or polling timed out.

```ts
import { confirmPayment, newIdempotencyKey } from "@thavguard/arc-pay/js";

const result = await confirmPayment({
  paymentId,
  cardTokenId,
  // Optional but recommended: set this from the Accept header your backend saw
  // when it rendered the checkout page. Browser JS cannot read that header.
  browserAcceptHeader: initialBrowserAcceptHeader,
  async executePayment(request) {
    const response = await fetch(`/api/payments/${paymentId}/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": newIdempotencyKey(),
      },
      body: JSON.stringify(request),
    });
    if (!response.ok) throw new Error("Payment execution failed");
    return response.json();
  },
  async completeThreeDSMethod(completion) {
    // Forward completion unchanged. It includes browser_info for banks that
    // require browser data during 3DS Method finalization.
    const response = await fetch(`/api/payments/${paymentId}/complete-3ds-method`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": newIdempotencyKey(),
      },
      body: JSON.stringify(completion),
    });
    if (!response.ok) throw new Error("3DS Method completion failed");
    return response.json();
  },
  waitForPaymentTerminal: ({ paymentId, signal }) =>
    fetch(`/api/payments/${paymentId}/wait-terminal`, { signal }).then((response) => {
      if (!response.ok) throw new Error("Payment status wait failed");
      return response.json().then((result) => result.payment);
    }),
});

if (result.status === "terminal") {
  // Show success/failure from result.paymentStatus.
}
```

Do not branch on bank-specific 3DS fields. Arc Pay normalizes 3DS 1.x and 2.x
into `next_action.three_ds.submit`.

Your backend can implement `/api/payments/:id/wait-terminal` with
`client.waitForPaymentTerminalResult(paymentId)`. The result includes the last
payment status, poll attempts, and elapsed time, so test harnesses can report
`pending_3ds` or `pending` as a clear non-terminal result instead of hiding it as
an opaque timeout. The older `waitForPaymentTerminal(paymentId)` convenience
method still returns only the terminal payment and throws on timeout.

The browser helper automates the merchant-owned handoff, but the issuer ACS page
still belongs to the bank after the challenge form is submitted. Webhooks remain
the authoritative production signal for order fulfillment.

For saved cards and subscriptions, create a setup intent with
`createCardSetup()`, tokenize through Hosted Fields, execute the setup payment,
complete any returned 3DS browser step, and wait for a terminal payment that
contains `card_token_id`. Later merchant-initiated charges use
`chargeSavedCard()`.

## Subscriptions and stored cards

```ts
const subscription = await client.createSubscription(
  {
    customer_id: "customer-1",
    amount: 100000,
    currency: "RUB",
    billing_interval_type: "month",
    billing_interval_count: 1,
    payment_method: "bank_card",
    card_token_id: savedCardTokenId,
    external_id: "plan-42",
    retry_schedule: [2, 3],
  },
  { idempotencyKey },
);

// Find it again by your own reference. The reference is not unique.
const { subscriptions } = await client.listSubscriptions({ external_id: "plan-42" });

// Cancel at the end of the paid period, or change your mind before it ends.
await client.cancelSubscription(subscription.id, { cancel_at_period_end: true });
await client.uncancelSubscription(subscription.id);
```

Persist the create key with your order: it never creates a second subscription,
and reusing it with other parameters answers `409`. A direct subscription without
a trial is not charged for its first period. `items` and `trial_items` carry
receipt data only when `link_id` is omitted.

Also available: `getSubscription`, `pauseSubscription`, `resumeSubscription`,
`retrySubscriptionBilling` and `listSubscriptionBillingCycles`. A manual retry
charges the customer, so reuse its key after a network failure or an unknown
outcome. `cancelSubscription`, `uncancelSubscription`, `pauseSubscription` and
`resumeSubscription` take no idempotency key and are not retried automatically;
after a failure, read the subscription before calling again. Webhook delivery
order is not guaranteed: apply a webhook or a read only when its `version` is
greater than the one you stored.

`listSavedCards({ customer_id })` and
`deleteSavedCard(cardTokenId, { customer_id })` manage cards saved for payments.
Deletion also revokes a payout token; pass the `customer_reference` it was
tokenized with as `customer_id`.

## SBP QR with the server SDK

SBP is a wallet/APM H2H flow. Keep the secret key on your backend, create the
payment, then execute it with `wallet_interaction`. Render the returned
`wallet_action` exactly as provided by Arc Pay.

```ts
import { createArcPayClient, newIdempotencyKey } from "@thavguard/arc-pay/server";

const client = createArcPayClient({ secretKey: process.env.ARCPAY_SECRET_KEY! });

const payment = await client.createPayment(
  {
    amount: 10000,
    currency: "RUB",
    payment_method: "sbp",
    external_id: "order-123",
    capture_mode: "one_stage",
    return_url: "https://merchant.example/return",
    callback_url: "https://merchant.example/webhooks/arc-pay",
  },
  { idempotencyKey: newIdempotencyKey() },
);

const execution = await client.executePayment(
  payment.id,
  {
    payment_method: "sbp",
    wallet_interaction: {
      provider: "sbp",
      surface: "merchant_web",
      action: "qr",
      back_url: "https://merchant.example/return",
    },
  },
  { idempotencyKey: newIdempotencyKey() },
);

if (execution.wallet_action?.action === "qr") {
  // Show execution.wallet_action.qr_url or qr_image_base64 in your checkout UI.
}
```

`currency` is any ISO 4217 alphabetic code, and `amount` is an integer in that
currency's minor unit: `1234` is 12.34 RUB, 1234 JPY (no minor unit) or 1.234
KWD. Which currencies a payment method processes is merchant configuration.

For browser checkouts, use `confirmWalletPayment()` to call your backend execute
proxy and receive a browser-friendly `walletAction` object. The helper keeps
the public API request in snake_case and normalizes the returned action to
camelCase for UI code.

```ts
import { confirmWalletPayment, newIdempotencyKey } from "@thavguard/arc-pay/js";

const result = await confirmWalletPayment({
  paymentId,
  paymentMethod: "sbp",
  walletInteraction: {
    provider: "sbp",
    surface: "merchant_web",
    action: "qr",
    back_url: "https://merchant.example/return",
  },
  async executePayment(request) {
    const response = await fetch(`/api/payments/${paymentId}/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": newIdempotencyKey(),
      },
      body: JSON.stringify(request),
    });
    if (!response.ok) throw new Error("SBP execution failed");
    return response.json();
  },
});

if (result.status === "wallet_action" && result.walletAction.action === "qr") {
  // Render result.walletAction.qrUrl or result.walletAction.qrImageBase64.
  // For SBP, result.walletAction.hostedUrl (when present) is our payment page
  // with a bank list: offer it as a link or as a second QR for a phone camera.
}
```

Do not construct NSPK payloads or bank-specific merchant identifiers yourself.
If `status` is `failed`, use `decline_code` and `decline_message` for the buyer
or support flow; for example `sbp_merchant_not_found` means the terminal is not
configured for SBP at the acquiring bank.

## Provider methods: discovery, card and wallet execution

`PaymentMethod` is an open string: `KnownPaymentMethod` lists the nine built-in codes for autocomplete, and provider methods such as `pix` or `airtel_gh` are accepted too. New codes can appear without an API version change, so tolerate unknown values in responses and webhooks, and send only a method returned by `listAvailablePaymentMethods()`. Show a method by its `display_name`.

Ask discovery for the payer's country and currency, then execute the method in
the shape of its class. `supported_countries` and `any_country` say which payer
countries a method serves; `payer_input` lists the fields to collect for a
method the payer approves on their own device. `supported_currencies` lists the
currencies a method can be paid in right now (empty for an inactive method), so
show a method for a currency only when it is in that list. `amount_limits` gives
the minimum, maximum and step per currency in minor units (for example
`{ currency: "EUR", min_amount: 50 }` is 0.50 EUR); an amount outside them is
refused with `payment_not_routable` when the payment is created.

```ts
const methods = await client.listAvailablePaymentMethods({
  environment: "sandbox",
  currency: "EUR",
  payer_country: "AZ",
});
```

To choose the payment currency first, read the summary: the currencies the shop
can accept, the payer countries and methods per currency, and
`minor_unit_exponent` (`amount = price * 10 ** exponent`; GHS 2, XOF 0). Arc Pay
does not convert currencies. A filter that matches nothing answers `200` with an
`empty` block naming the reason.

```ts
const summary = await client.getPaymentMethodsSummary({ environment: "sandbox" });
const sellable = summary.currencies.map((c) => c.currency);
```

| Discovery shows | Execute with | Answer |
| --- | --- | --- |
| `card_entry` (`capabilities.interaction: "card_entry"`) | Hosted Fields `card_token_id` plus the buyer fields; no `wallet_interaction` | `captured`, `declined` or `pending` with `redirect_url` (3-D Secure) |
| `payer_input` (`interaction: "payer_input"`) | `wallet_interaction.action: "phone_push"` plus `payment_method_data` | `pending` with a `wallet_action` (`phone_push`, or `bank_transfer` with `params`) |
| `interaction: "redirect"` | `wallet_interaction.action: "redirect"` | `pending` with `redirect_url` (same address as `wallet_action.url`) |

Whatever the class, the execute response also carries `payment_method` (the code
you executed), and `getPayment()` returns `pending_action` while the payer step is
open: `{ type: "redirect", redirect_url }`, `{ type: "phone_push", hint }` or the
wallet action name. Use it to recover the payer step when the execute response was
lost; executing again with a new idempotency key answers `409 invalid_state`.
`redirect_url` is a secret payer link: hand it to the payer only and never log it.

### Provider card routes of `bank_card` (Hosted Fields)

Card payments use only `bank_card`; provider card routes are routes of `bank_card`, not separate methods. When `listAvailablePaymentMethods()` returns a `card_entry` for `bank_card` (for example EUR, payer country `AZ`), tokenize the card with Hosted Fields, then call `executePayment()` with `card_token_id` and the buyer fields listed in `card_entry.required_buyer_fields` (`customer_name`, `customer_phone`, `billing`; `customer_email` goes on the payment). Never send `wallet_interaction`. The result is `captured`, `declined` or `pending` with `redirect_url` for 3-D Secure. In the browser, `confirmPayment()` can run it for you: pass `cardTokenId` and the buyer fields (`customerName`, `customerPhone`, `billing`, `payerCountry`; each is sent only when set), and `followRedirect: true` to send the browser to `redirect_url` (see [Provider pages with confirmPayment](#provider-pages-with-confirmpayment)). Missing token: `missing_card_token_id`; missing buyer field: `payment_missing_buyer_field`. Read `capabilities` first: a provider card route usually reports `refund: "none"` and `two_stage: "none"`.

1. Backend: `createPayment` with `payment_method: "bank_card"`, `currency: "EUR"`, `payer_country: "AZ"`, `customer_email`, `capture_mode: "one_stage"` and `success_url` / `fail_url` (the route needs a return address).
2. Browser: mount Hosted Fields with the publishable key from an allowed origin and call `elements.tokenize(paymentId, idempotencyKey)`. The ticket request is made for you (publishable key plus the page `Origin`); the card goes only to the card-entry host.
3. Backend: `executePayment` with the token and buyer data; send the buyer's browser to `redirect_url` when the answer is `pending`.

```ts
// 1. Backend
const payment = await client.createPayment(
  {
    amount: 100, // 1.00 EUR; the minimum of this route is 0.50 EUR
    currency: "EUR",
    payment_method: "bank_card",
    payer_country: "AZ",
    customer_email: "buyer@example.com",
    external_id: "order-124",
    capture_mode: "one_stage",
    success_url: "https://merchant.example/success",
    fail_url: "https://merchant.example/fail",
  },
  { idempotencyKey: newIdempotencyKey() },
);

// 2. Browser: const { cardTokenId } = await elements.tokenize(payment.id, idempotencyKey);

// 3. Backend
const result = await client.executePayment(
  payment.id,
  {
    payment_method: "bank_card",
    card_token_id: cardTokenId,
    customer_name: "Aysel Mammadova",
    customer_phone: "+994501234567",
    billing: { line1: "Nizami 10", city: "Baku", post_code: "AZ1000", country: "AZ" },
  },
  { idempotencyKey: newIdempotencyKey() },
);
if (result.status === "pending" && result.redirect_url) {
  // Send the buyer's browser there; read the payment status afterwards.
}
```

### Methods the payer completes on their phone (mobile money)

When `listAvailablePaymentMethods()` returns `payer_input` for a method, collect those fields on your page and send them in `wallet_interaction.payment_method_data` with `action: "phone_push"`. Most methods need only `phone_number`; some also need `customer_code` (a code the payer generates on their phone, see the field `label`). The response is `pending` with a `phone_push` `wallet_action` and no URL: ask the payer to approve the payment on their phone, then wait for the webhook (or poll `getPayment()`); a payment can stay `pending` for a few minutes.

```ts
const method = (await client.listAvailablePaymentMethods({ environment: "sandbox", currency: "GHS" })).find((m) => m.method === "airtel_gh");
// method.payer_input?.fields -> [{ name: "phone_number", type: "phone", required: true, ... }]
const result = await client.executePayment(paymentId, {
  payment_method: "airtel_gh",
  wallet_interaction: {
    provider: "airtel_gh",
    surface: "merchant_web",
    action: "phone_push",
    payment_method_data: { phone_number: phone }, // E.164, for example +233000000000
  },
}, { idempotencyKey });
```

A bank-transfer method that takes `payer_input` answers `pending` with `wallet_action.action: "bank_transfer"`. Show the values in `wallet_action.params` (for example `account_name`, `account_number`, `bank_name`, `amount`, `currency`, `expires_value` / `expires_unit`) exactly as returned: the keys are provider hints, not a stable schema, so render what is present. `WalletAction.action` is an open string for this reason.

The values are personal data: do not log them. Arc Pay checks them against the method's rules and does not echo them back (`payment_method_input_invalid`).

Wallet and APM methods (`sbp`, `airtel_gh`, ...) keep `wallet_interaction`
(`WalletExecutePaymentRequest`). `payer_country` is optional on `createPayment`
and `executePayment`; an execute value replaces the payment's own.

### Route capabilities

Each method from `listAvailablePaymentMethods()` may carry `capabilities`
(`MethodCapabilities`): `refund`, `partial_refund`, `two_stage`,
`partial_capture`, `save_card` and `saved_card_charge` are `"all"`, `"some"` or
`"none"` over the routes that match your `currency` and `payer_country`
filters; `interaction` (`card_entry`, `redirect`, `payer_input`,
`instructions`, `qr_code`, `app_redirect`, `wallet_token`), `three_ds` (`embedded`, `redirect`) and
`return_url_policy` (`required`, `optional`, `unsupported`) describe the payer
step. Every field is optional: absent means unknown, not `none`. The unions
are open, so treat an unknown future value as absent. `some` for `two_stage`
and `save_card` means routing picks a supporting route when the request asks
for it; for refunds and captures it depends on the route that served the
payment. Capabilities are a hint; the request is still validated.

```ts
const card = methods.find((m) => m.method === "bank_card");
const canTwoStage = card?.capabilities?.two_stage !== "none";
```

A request that needs a capability no route has is refused early, before
anything is charged, reserved or sent:

| Error | Meaning | Fix |
| --- | --- | --- |
| `payment_not_routable`, cause `two_stage_not_supported` | no route takes `capture_mode: "two_stage"` | create the payment with `capture_mode: "one_stage"` |
| `payment_not_routable`, cause `payer_country_required` | the `bank_card` route is a local provider route and the payment has no payer country | send `payer_country` (ISO alpha-2) on `createPayment` or `executePayment` |
| `payment_not_routable`, cause `card_entry_not_supported` | `card_token_id` was sent but the available routes are redirect-only | execute without `card_token_id` (provider page), or use another method |
| `refund_not_supported` | the route that served the payment cannot refund | refund outside the API with the provider |
| `partial_refund_not_supported` (409) | the route refunds only in full | refund the full refundable amount |
| `partial_capture_not_supported` (409) | the route captures only the full authorized amount | capture the full authorized amount, or void |

### bank_card routes: card entry vs provider page

One `bank_card` entry can be served by different routes: card entry (Hosted Fields
card token) or a provider-hosted page (no card data, `redirect_url`). Read the
discovery of the payment's own `currency` and `payer_country`:

```ts
const methods = await client.listAvailablePaymentMethods({
  environment: "live",
  currency: "EUR",
  payer_country: "AZ",
});
const caps = methods.find((m) => m.method === "bank_card")?.capabilities;
```

- `interactions` lists every interaction of the routes that match the filters
  (`card_entry`, `redirect`, ...); `interaction` is set only when they all agree.
  Without filters it can list both. Narrowing by `currency` and `payer_country`
  gives the single route the payment will use (`payer_fields` turns from `some`
  into `all` or `none`). Open unions: ignore unknown values.
- `payer_fields` (`all`, `some`, `none`) and `required_payer_fields`
  (`customer_email`, `customer_name`, `customer_phone`, `billing.line1`,
  `billing.city`, `billing.post_code`, `billing.country`) say which buyer fields
  a route needs. With `some` send them anyway: routes that do not need them ignore
  them. `customer_email` goes on `createPayment`; the others on `executePayment`.
  A missing field on a route that needs it is `payment_missing_buyer_field`,
  refused before anything is reserved.
- `card_entry`: tokenize with Hosted Fields and send `card_token_id`.
- `redirect`: send no `card_token_id` and no card data. The answer is
  `status: "pending"` with `redirect_url`; send the buyer's browser there exactly
  as returned. The final state comes by webhook and `getPayment()`.

```ts
// Provider page: no token. BankCardRouteExecutePaymentRequest has an optional card_token_id.
const result = await client.executePayment(
  paymentId,
  { payment_method: "bank_card", customer_name, customer_phone, billing },
  { idempotencyKey },
);
if (result.status === "pending" && result.redirect_url) redirectBuyer(result.redirect_url);
```

### Provider pages with confirmPayment

`confirmPayment()` handles both `bank_card` provider routes in the browser: a
card-entry route (`cardTokenId` and buyer fields) and a provider-page route
(leave `cardTokenId` out). Following the page is
opt-in:

```ts
const result = await confirmPayment({
  paymentId,
  paymentMethod: "bank_card", // default; may be omitted
  cardTokenId, // omit for a provider-page bank_card route
  customerName,
  customerPhone,
  billing,
  followRedirect: true,
  executePayment, // your backend execute proxy, as above
});
// The browser is now leaving for result.redirectedTo; the outcome comes by webhook.
```

- Without `followRedirect` nothing changes: a `pending` answer with `redirect_url`
  is a `non_terminal` result and `response.redirect_url` is yours to handle.
- With `followRedirect: true`, a `pending` answer with `redirect_url` and no 3DS
  `next_action` sends the browser there with `window.location.assign` (or your
  `navigate(url)`, for example a router) and returns `non_terminal`
  (`awaiting_webhook`) with `redirectedTo`, without polling. A 3DS `next_action`
  still runs first; other statuses never navigate. No popup is opened.
- Only an absolute `https:` URL is followed; any other value (`http:`,
  `javascript:`, relative) throws before navigation.
- `redirectedTo` is the secret payer link: do not log it. The return to your
  `success_url` is not proof of payment: read the status.

`handleNextAction()` accepts the same `followRedirect` and `navigate` options for
a response you executed yourself.

`BankCardRouteExecutePaymentRequest` (Go: `BankCardRouteExecutePaymentRequest`)
is accepted by `executePayment()` next to `ExecutePaymentRequest`; the exported
`ExecutePaymentRequest` union is unchanged, so code that narrows it on
`card_token_id` keeps compiling. A tokenless request on a route that needs card
entry is refused with `missing_card_token_id`; a token on a redirect-only route
with `payment_not_routable`, cause `card_entry_not_supported`. A route that needs a
payer country refuses a payment without one with cause `payer_country_required`.

### Apple Pay / Google Pay

`apple_pay` and `google_pay` are one public method each (the old `applepay` / `googlepay` codes are
retired and refused with 422). With a wallet token the payment runs on the `wallet_token` route; without
one it asks for a provider payment page (`status: "pending"` + `redirect_url`) and is refused with
`400 wallet_token_required` when the merchant has no such route. Never `card_token_id` or
`wallet_interaction`. The wallet-token flow:

1. **Ticket (server).** Create the payment with `payment_method: "apple_pay"` or `"google_pay"` and ask
   for a card-entry ticket (`POST /payments/{id}/card-entry-ticket`, or the hosted-session one). The
   answer carries `ticket` and a `card_entry_url` that points to `/v1/card-entry/wallet-token`.
2. **Wallet token (browser).** The payer authorizes in Apple Pay or Google Pay on your page. Pass the
   token exactly as the wallet returned it to `submitWalletToken`; it goes only to the card-entry host:

   ```ts
   import { submitWalletToken } from "@thavguard/arc-pay";

   // applePayToken: event.payment.token (paymentData); Google Pay: paymentMethodData.tokenizationData.token
   const { wallet_token_id } = await submitWalletToken(ticket, "apple_pay", applePayToken);
   // provider is "apple_pay" or "google_pay"; the answer also has card_mask, card_scheme, card_bin, expires_at
   ```

   `submitWalletToken` refuses any `card_entry_url` that is not the https wallet-token endpoint of an
   Arc Pay card-entry host (`cardEntryHosts` option for your own host), sends no API key, uses
   `no-store`, a timeout (default 15 s) and never logs or keeps the token.
3. **Execute (server).** Send only the opaque id:

   ```ts
   await client.executePayment(
     paymentId,
     { payment_method: "apple_pay", wallet_token_id },
     { idempotencyKey },
   );
   ```

   `wallet_token_id` is optional for these two methods (omit it for the provider payment page; a malformed one is refused) and refused for all others; `card_token_id` and
   `wallet_interaction` are refused for them. In Go use `WalletTokenExecutePaymentRequest`; the browser
   call is not part of the Go SDK (a wallet token is never sent from a server), only the
   `CardEntryWalletTokenRequest` / `CardEntryWalletTokenResponse` types and error codes are.

The token is single-use and lives a few minutes (`expires_in`). Errors: `wallet_token_invalid` (400),
`wallet_token_expired` and `ticket_already_used` (409; get a new ticket and a new authorization),
`wallet_not_configured` (503). Keys and certificates (Apple merchant identity and domain
verification, Google Pay merchant id and decryption key) are configured by the merchant for their
own account; without them these methods answer `wallet_not_configured` and are not offered.
`ExecutePaymentRequest` now includes `WalletTokenExecutePaymentRequest`, so a `switch` over the union
should handle `wallet_token_id` next to `card_token_id`.

### Payment mode and bank pages

There are no payment modes: `payment_mode` is not part of the API. Do not send it in
execute, payment link or checkout session requests. Older SDK releases (0.3.x and
earlier) still send `payment_mode: "h2h"`; the API accepts and ignores it, so those
integrations keep working until they upgrade. Responses no longer carry it.

Arc Pay does not offer a bank-hosted card page as a choice. Take card payments
with the direct (H2H) API, Hosted Fields or the Arc Pay hosted payment page. A
provider-page `bank_card` route (above) is decided by routing, not by the request.

An execute response or payment may carry the read-only `bank_page_url`: a page of
the bank for the still unpaid order, present only when the bank returned one (for
example some SBP and SberPay orders). It is informational, never present for
direct card payments and never a 3-D Secure page; do not replace `wallet_action`,
`redirect_url` or `next_action` with it.

### Error codes for payment methods

Branch on `code`, never on the message. Every one is an `ArcPayError` from the server client.

| HTTP | `code` | When | Fix |
| --- | --- | --- | --- |
| 422 | `payment_method_not_available` | the method is unknown or not enabled for this key environment (also on checkout sessions) | send a method from `listAvailablePaymentMethods()` |
| 422 | `payment_method_currency_not_supported` | checkout session: the method does not support the currency | use a currency from `supported_currencies` |
| 422 | `invalid_request` (`currency_not_allowed` in the message) | `createPayment`: the currency is not allowed for the method | same |
| 422 | `payment_not_routable` | no route serves the payer country, the amount is outside `amount_limits`, or a capability is missing (see causes above) | change the request; nothing was charged |
| 422 | `payment_method_input_invalid` | `payment_method_data` is missing, malformed or has an unknown field | follow `payer_input`; the message names the field, not its value |
| 400 | `missing_card_token_id` | card execute without `card_token_id` | tokenize with Hosted Fields first |
| 400 | `payment_missing_buyer_field` | a buyer field the method needs is missing | send `customer_name`, `customer_phone`, `billing` (and `customer_email` at create) |
| 422 | `reserved_metadata_key` | a `metadata` key starts with `arcpay_` | rename the key |
| 409 | `idempotency_conflict` | the `Idempotency-Key` was used with a different request | use a new key for a new request, the same key only to replay |
| 409 | `invalid_state` | the payment is already being executed | read `getPayment()` and its `pending_action` |
| 409 | `refund_not_supported` | the method cannot be refunded through the API | refund outside the API with the provider |
| 409 | `payment_void_not_supported` | the payment is not an authorized card hold | for a pending payment use `cancelPayment` |
| 409 | `partial_refund_not_supported`, `partial_capture_not_supported`, `payment_already_captured` | see above | |
| 400 | `wallet_token_invalid` | Apple Pay / Google Pay: the token cannot be verified or decrypted | authorize again in the wallet; do not retry the same token |
| 409 | `wallet_token_expired` | the wallet token expired or was already used (also `ticket_already_used` for a ticket used with another token) | request a new ticket and a new wallet authorization |
| 503 | `wallet_not_configured` | the merchant has no wallet keys for this provider | configure Apple Pay / Google Pay for the merchant; not retryable |

### Go: payout card entry host

`SubmitCustomerDisbursementCard` sends a card only to the card host of the client's
API base (`api.<domain>` gives `cards.<domain>`). With a custom API base, set
`ClientOptions.CardEntryHosts`.

### Upgrading to 0.2.0: type changes and payment list filters

Other TypeScript type changes: `Refund.status` is `succeeded` (never `completed`,
which the API does not return), `ExecutePaymentResponse.status` includes `timeout`,
and every `FiscalItem` field is optional.

### Upgrading to 0.2.1: payment mode removal

`payment_mode` is optional in `CardExecutePaymentRequest`,
`BankCardRouteExecutePaymentRequest`, `WalletExecutePaymentRequest` and in the
`payment_methods` of payment link and checkout session requests; existing code
that sends it keeps working. `executePayment()` still refuses any value other
than `h2h` with `invalid_payment_mode`. `PaymentFlowMode` (Go: `H2H`,
`Redirect`) is deprecated. `Payment` and `ExecutePaymentResponse` gain
`bank_page_url` (Go: `BankPageURL`).

### Direct SBP transfer to a phone number

`listCustomerSbpBanks` (Go: `ListCustomerSbpBanks`) returns the banks the SBP payout
route of your account can pay to; pass the `member_id` of the chosen bank as
`recipient_bank_member_id` to `createCustomerSbpDisbursement` (Go:
`CreateCustomerSbpDisbursement`), together with `amount` in kopecks, `currency: "RUB"`
and `recipient_phone` in E.164 form. An `Idempotency-Key` is required.

```ts
const { banks } = await client.listCustomerSbpBanks();
const transfer = await client.createCustomerSbpDisbursement(
  { amount: 10_000, currency: "RUB", recipient_bank_member_id: banks[0].member_id, recipient_phone: "+79011234567" },
  { idempotencyKey },
);
```

`recipient_pam` is optional. A payout route whose provider asks you to confirm the
recipient before paying (4pmts) answers a transfer sent without it with status
`failed`, nothing paid, and returns the recipient name mask as `recipient_pam` of the
transfer: show it to the payer and, once confirmed, create a new transfer with that
value as `recipient_pam`. Other providers ignore it.

### Upgrading to 0.3.0: tokenize removal and payment warnings

**BREAKING.** `POST /v1/customer-disbursements/tokenize` no longer exists in the
API. The SDK drops `tokenizeCustomerDisbursementCard` and
`TokenizeCustomerDisbursementCardRequest` (TypeScript) and
`Client.TokenizeCustomerDisbursementCard` and
`TokenizeCustomerDisbursementCardRequest` (Go). Use the two-step flow: call
`createCustomerDisbursementCardEntryTicket` (Go:
`CreateCustomerDisbursementCardEntryTicket`), then POST `{ pan }` from your
server to the returned `card_entry_url` with the ticket in the
`X-Card-Entry-Ticket` header (Go: `SubmitCustomerDisbursementCard`). The
response (`TokenizeCustomerDisbursementCardResponse`) is unchanged.

`createPayment` (Go: `CreatePayment`) may return `warnings` (`PaymentWarning[]`),
for example `callback_url_not_approved`.

### Upgrading from 0.1.61: payment list filters

**Breaking TypeScript and Go type change.** `listPayments` sent filter names the
API does not accept. `ListPaymentsQuery` now matches `GET /payments`, with one
value per filter:

| Before | Now |
| --- | --- |
| `statuses` | `status` |
| `payment_methods` | `payment_method` |
| `bank_codes` | `bank_code` |
| `payment_flow_ids` | `payment_flow_id` |
| `currencies` | `currency` |
| `amount_min_inclusive` | `amount_min` (requires `currency`) |
| `amount_max_inclusive` | `amount_max` (requires `currency`) |
| `bank_terminal_ids`, `payment_ids`, `bank_payment_ids` | removed; `search` takes a payment id, `external_id` or checkout session id |

In Go the fields are `Status`, `PaymentMethod`, `BankCode`, `PaymentFlowID`,
`Currency`, `AmountMin` and `AmountMax`. To filter by several values, make one
request per value.

`CreateLinkRequest.items` fields are now optional and `vat_rate` is any integer
percent; `trial_items` is available on links. `CreatePaymentRequest` gains
`split_execution_mode`, `split_template_id` and `split_rules`.

### Upgrading to 0.4.0: payment_mode removed

**BREAKING (types).** `payment_mode` is gone from the public API, so the SDK drops it:
the `PaymentFlowMode` type (Go: `PaymentFlowMode`, `H2H`, `Redirect`) and every
`payment_mode` / `PaymentMode` field, in requests (`CardExecutePaymentRequest`,
`BankCardRouteExecutePaymentRequest`, `WalletExecutePaymentRequest`, the `payment_methods`
entries of link and checkout session requests) and in responses (`Payment`,
`ExecutePaymentResponse`, `AvailablePaymentMethod`, `PaymentMethodsSummaryMethod`, checkout
session methods). The client no longer fills `h2h` into requests and no longer refuses other
values locally (`invalid_payment_mode` is not returned by the SDK or the API); `confirmPayment()`
and `confirmWalletPayment()` stop sending it. Remove the field and the type import from your code;
the API still accepts and ignores `payment_mode` from older clients, so an integration that
has not upgraded yet does not break; it is only a type error in your code after the upgrade.

### Upgrading to 0.1.61

`CardExecutePaymentRequest` (`payment_method: "bank_card"`) carries
`card_token_id`, `customer_name`, `customer_phone` and `billing` for provider
card routes of `bank_card`; provider card routes are not separate methods. As the
wallet request keeps an open `PaymentMethod`,
neither `'card_token_id' in request` nor `payment_method === "bank_card"`
narrows an `ExecutePaymentRequest` to the card shape any more. Branch on
`wallet_interaction` instead:

```ts
function describe(request: ExecutePaymentRequest) {
  return request.wallet_interaction
    ? request.wallet_interaction.action // WalletExecutePaymentRequest
    : request.card_token_id; // CardExecutePaymentRequest
}
```

Discovery (`listAvailablePaymentMethods()`) gains the `payer_country` filter
and the `any_country`, `payer_input`, `card_entry` and `amount_limits` fields
on each method; `min_amount` and `max_amount` are deprecated in favour of
`amount_limits`. Payments gain an optional `payer_country` and
`pending_action`; the execute response gains `payment_method`, and
`wallet_action.action` is an open string (a bank-transfer method answers
`bank_transfer`).

The server client accepts an optional `apiBase` only for local or isolated test
environments. Production integrations should use the default
`https://api.arcpay.space/v1`; sandbox/live is selected by the key prefix.

### Upgrading: link amounts and fiscal items

`CreateLink` (TypeScript and Go) accepts `amount: 0` where the API does: the
buyer enters the amount of a `one_time` or `reusable` link, and an `invoice`
link takes it from `items`. A `recurring` link and an `invoice` link without
items need a positive amount.

Every field of a fiscal item is optional, `unit_price` may be zero, and
`vat_rate` is an open string. In TypeScript, code that reads `FiscalItem` fields
must handle `undefined`. In Go, zero-valued fiscal item fields are no longer
sent.

## Go Server SDK

The Go server SDK lives in `go/` and exposes the same server-side REST contract:
secret-key authentication, required idempotency for mutating calls, typed
errors, request timeouts, transient retries, and payment polling helpers.

```sh
go get github.com/Arc-pay/js-sdk/go
```

```go
package checkout

import (
  "context"
  "time"

  arcpay "github.com/Arc-pay/js-sdk/go"
)

func createPayment(ctx context.Context) (*arcpay.Payment, error) {
  client, err := arcpay.NewClient(arcpay.ClientOptions{
    SecretKey:         "sk_test_...",
    Timeout:           30 * time.Second,
    MaxNetworkRetries: arcpay.RetryCount(1),
  })
  if err != nil {
    return nil, err
  }

  payment, err := client.CreatePayment(ctx, arcpay.CreatePaymentRequest{
    Amount:        10000,
    Currency:      arcpay.RUB,
    PaymentMethod: arcpay.BankCard,
    ExternalID:    "order-1",
    CaptureMode:   arcpay.OneStage,
    SuccessURL:    "https://merchant.example/success",
    FailURL:       "https://merchant.example/fail",
  }, arcpay.IdempotencyOptions{
    IdempotencyKey: "018f2f6a-4f53-7b9b-8f7b-2f0d9f6f2a31",
  })
  if err != nil {
    return nil, err
  }
  return &payment, nil
}
```

All Go SDK methods accept `context.Context` as the first argument. Use request
contexts from your HTTP handlers so cancellations and deadlines propagate
through outbound Arc Pay calls. `WaitForPaymentTerminalResult` returns
diagnostics (`Attempts`, `Elapsed`, and last `PaymentStatus`) instead of hiding
non-terminal states behind an opaque timeout.
Leave `MaxNetworkRetries` unset to use the SDK default, or pass
`arcpay.RetryCount(0)` to disable transient network retries explicitly.

### Go operations

The Go client covers the same server operations as the TypeScript server client.

| Area | Methods |
| --- | --- |
| Payments | `ListPayments`, `CreatePayment`, `GetPayment`, `WaitForPaymentTerminal`, `WaitForPaymentTerminalResult`, `ExecutePayment`, `CompleteThreeDSMethod`, `CapturePayment`, `VoidPayment`, `CancelPayment`, `CreateRefund`, `ChargeSavedCard` |
| Discovery, links, checkout | `ListAvailablePaymentMethods`, `GetPaymentMethodsSummary`, `CreateLink`, `GetLink`, `CancelLink`, `CreateCheckoutSession` |
| Saved cards | `CreateCardSetup`, `ListSavedCards`, `DeleteSavedCard` |
| Subscriptions | `CreateSubscription`, `GetSubscription`, `ListSubscriptions`, `CancelSubscription`, `UncancelSubscription`, `PauseSubscription`, `ResumeSubscription`, `RetrySubscriptionBilling`, `CreateBillingHold`, `BindBillingHoldPayment`, `ReleaseBillingHold`, `PaySubscription`, `UpdateSubscriptionTerms`, `CancelPendingSubscriptionUpdate`, `ListSubscriptionBillingCycles` |
| Customer transfers | `CreateCustomerTransferSession`, `CreateCustomerDisbursement`, `CreateCustomerSbpDisbursement`, `ListCustomerSbpBanks`, `GetCustomerDisbursement`, `ListCustomerDisbursements`, `RefreshCustomerDisbursement`, `CancelCustomerDisbursement` |
| Payout recipient cards | `CreateCustomerDisbursementCardEntryTicket`, `SubmitCustomerDisbursementCard`, `ListCustomerTransferCards`, `GetCustomerTransferCard`, `CreateCustomerTransferCardSetup`, `GetCustomerTransferCardSetup` |

Methods that take `IdempotencyOptions` require a UUID key and are retried on
transient errors. `CancelSubscription`, `UncancelSubscription`,
`PauseSubscription`, `ResumeSubscription`, `DeleteSavedCard`,
`RefreshCustomerDisbursement`, the card-entry ticket and the card calls take
`RequestOptions` and are never retried. `CancelPayment` waits at least 60
seconds unless `Timeout` is set.

### Payout recipient card from a Go server

This path puts the PAN on your server and requires the matching PCI DSS controls.

```go
ticket, err := client.CreateCustomerDisbursementCardEntryTicket(ctx,
  arcpay.CreateCustomerDisbursementCardEntryTicketRequest{CustomerReference: "expert-42"},
  arcpay.RequestOptions{})
if err != nil {
  return err
}
defer clear(pan) // pan is a []byte of 13-19 digits; never log it
card, err := client.SubmitCustomerDisbursementCard(ctx, ticket, pan, arcpay.RequestOptions{})
```

`SubmitCustomerDisbursementCard` posts `{pan}` to `card_entry_url` with the
`X-Card-Entry-Ticket` header only: no API key and no `Origin`. It requires https,
does not follow redirects and does not retry; after a retryable error, repeat it
with the same ticket and the same card.

## License

MIT.

## Customer transfers

On the merchant backend, call `createCustomerTransferSession` with a secret key
and a UUID idempotency key (versions 1–8 accepted; UUIDv7 recommended). Supply only bank-required payer fields in `payer`;
PSB uses `payer_account`. The recipient never receives the merchant payer profile.
Recipient contact and identity data can be bound at session creation when the
selected bank requires it; these fields are optional and are never returned to
the hosted recipient page as raw values:

```ts
await client.createCustomerTransferSession(
  {
    amount: 1000,
    currency: "RUB",
    external_reference: "order-123",
    description: "Payout for order 123",
    recipient_email: "recipient@example.test",
    recipient_profile: { first_name: "Ada", last_name: "Lovelace" },
    sender_profile: { first_name: "Merchant" },
  },
  { idempotencyKey },
);
```

Omit fields that are not available; the hosted form asks only for recipient
fields not already bound by the merchant.

`purpose_code` is optional for sessions and direct transfers; it is not used by
pricing, routing or banks, and the session response may return it as an empty
string. `description` is the bank payment purpose text (PSB B2C: 1-150
characters).
The server SDK also exposes `listCustomerDisbursements`, `getCustomerDisbursement`
and `refreshCustomerDisbursement`, including reconciliation and retry diagnostics.

Stored payout recipient cards are read with
`listCustomerTransferCards({ customer_reference })` and
`getCustomerTransferCard(cardTokenId, { customer_reference })`. Always pass
`customer_reference` when tokenizing a recipient card: cards without it are never
listed. `expires_at` is the end of the token storage period, not the card expiry.
The error code `card_token_unavailable` means the token was revoked or erased:
tokenize the card again.

### Payout recipient card from a merchant page

To save a recipient card in your own UI without the PAN touching your servers or
page script, create a card setup on the backend and finish it with Hosted
Fields. The card number is entered inside the Elements iframe and sent only to
the Arc Pay card-entry host; your page receives the token id and the mask.

```ts
// Backend (secret key). allowed_origin must be registered for your account.
const setup = await client.createCustomerTransferCardSetup(
  { customer_reference: "expert-42", allowed_origin: "https://app.example.com" },
  { idempotencyKey },
);
// Give setup.card_setup_id only to the authenticated recipient's page.
```

```ts
// Merchant page (publishable key), served from allowed_origin.
const elements = arcpay.elements();
const cardNumber = elements.create("cardNumber");
cardNumber.mount("#recipient-card");
cardNumber.on("ready", () => (button.disabled = false));

const result = await elements.tokenizeRecipientCard(cardSetupId);
// { setupId, cardTokenId, cardMask, cardScheme, expiresAt? }
```

- Only the `cardNumber` Element is used: no expiry or CVC. Creating `card`,
  `cardExpiry` or `cardCvv` on the same `Elements` instance fails with
  `mixed_hosted_fields_mode`.
- A setup lives 30 minutes and completes once. Calling the method again after a
  network break is safe: the same card yields the same token, and attaching the
  same token again returns the same result.
- Do not pay out to `cardTokenId` from the browser alone. Confirm it on the
  backend with the `customer_transfer_card_setup.completed` webhook or
  `getCustomerTransferCardSetup(card_setup_id)` (status `completed`, `card`).
- Errors arrive as `ArcPayError` with the API code, for example
  `card_setup_expired`, `card_setup_completed`, `origin_not_allowed`,
  `card_token_unavailable` or `rate_limited`; `tokenize_timeout` when the iframe
  does not answer.
- Your CSP needs only `frame-src` for the Elements origin.

For the server PAN path, `createCustomerDisbursementCardEntryTicket({
customer_reference })` returns `{ticket, card_entry_url, expires_at,
customer_reference}`: POST `{pan}` to `card_entry_url` from your backend with the
`X-Card-Entry-Ticket` header.

Use the returned hosted URL, or import `createCustomerTransferSessionClient`
from the browser SDK for the recipient journey. `tokenizeCard` accepts PAN plus
optional recipient/sender metadata; payout tokenization does not accept expiry
or CVV. The PAN is sent only to the card-entry endpoint returned with a ticket
(pages using it must allow that host in `connect-src`, see the CSP notes
above); the API receives just the token id and the metadata. The card-entry host
only accepts platform origins: the Arc Pay hosted page, the SDK iframe or
Elements, and White Label hosts attested by the HPP ticket. Hosted Fields work
from a merchant page because the card is entered inside the SDK iframe. The
session client's `tokenizeCard` posts from the page itself, so it works only on
a platform-origin page (the hosted session URL) and not from a merchant-owned
origin; from a merchant origin, redirect the recipient to the hosted URL for
card entry. The other session client calls go to the API host only. The session client supports retrieval, optional OTP, card or SBP
attachment and submission. Bank capabilities determine available rails. The
provided PSB B2C document supports CARD_OCT; other PSB rails require their bank
contracts. Choose the deployment API URL separately from the key's sandbox/live
business mode. An unknown outcome must be reconciled before a new attempt.
