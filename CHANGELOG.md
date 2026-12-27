# Changelog

## 0.4.0 (not yet published)

- **Required for subscriptions:** the TypeScript and Go subscription methods call
  `/v1/subscriptions`. `/v1/subscriptions-v2`, used by 0.3.2 and earlier, is
  removed from the API, so subscription calls of those releases stop working.
- `payment_mode` is removed from the TypeScript and Go request types.
