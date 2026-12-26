import { describe, expect, it } from "vitest";
import { parseIncoming } from "../../src/elements/postmessage";

const ORIGIN = "https://sdk.arcpay.space";
const routing = { field: "card", channelId: "channel-1" };
const accepts = (data: unknown): boolean =>
  parseIncoming(new MessageEvent("message", { data, origin: ORIGIN }), ORIGIN) !== null;

interface Case {
  type: string;
  required: Record<string, unknown>;
  optional?: Record<string, unknown>;
}

const issue = { code: "c", message: "m", severity: "error" };
const CASES: Case[] = [
  { type: "hello", required: { origin: "o", publishableKey: "k", channelId: "c" } },
  {
    type: "configure",
    required: { field: "card", payload: { base: {} } },
    optional: { placeholder: "p", options: {} },
  },
  { type: "options", required: { options: {} } },
  { type: "style", required: { payload: { base: {}, hover: {} } } },
  { type: "placeholder", required: { field: "card", placeholder: "p" } },
  { type: "ready", required: routing },
  { type: "configured", required: routing },
  { type: "submit", required: routing },
  { type: "escape", required: routing },
  { type: "tokenize", required: { paymentId: "p", idempotencyKey: "i" } },
  { type: "tokenize-recipient", required: { setupId: "s" } },
  {
    type: "recipient-result",
    required: { ...routing, setupId: "s", cardTokenId: "t", cardMask: "m", cardScheme: "v" },
    optional: { expiresAt: "2026-01-01" },
  },
  {
    type: "rejected",
    required: { ...routing, reason: "r" },
    optional: { code: "c", retryable: true },
  },
  { type: "blur", required: { ...routing, issue } },
  {
    type: "change",
    required: {
      ...routing,
      isValid: true,
      isEmpty: false,
      isComplete: true,
      issue,
      help: { code: "c", message: "m" },
    },
    optional: { brand: "visa", lastFour: "4242" },
  },
  {
    type: "tokenize-result",
    required: {
      ...routing,
      cardTokenId: "t",
      cardMask: "m",
      cardScheme: "v",
      cardBin: "4",
      expiresIn: 1,
      expiresAt: "e",
    },
  },
  {
    type: "tokenize-error",
    required: { ...routing, errorType: "api_error", message: "m" },
    optional: { code: "c" },
  },
];

describe.each(CASES)("arcpay:$type validation", ({ type, required, optional = {} }) => {
  const valid = { type: `arcpay:${type}`, ...required, ...optional };

  it("accepts the message with and without its optional keys", () => {
    expect(accepts(valid)).toBe(true);
    expect(accepts({ type: `arcpay:${type}`, ...required })).toBe(true);
  });

  it("refuses a missing or wrongly typed required key", () => {
    for (const key of Object.keys(required)) {
      const without = Object.fromEntries(Object.entries(valid).filter(([name]) => name !== key));
      expect(accepts(without), `without ${key}`).toBe(false);
      expect(accepts({ ...valid, [key]: Symbol.for("x").description }), `string ${key}`).toBe(
        typeof required[key] === "string" && !["field", "errorType"].includes(key),
      );
      expect(accepts({ ...valid, [key]: undefined }), `undefined ${key}`).toBe(false);
    }
  });

  it("refuses a wrongly typed optional key", () => {
    for (const key of Object.keys(optional)) {
      expect(accepts({ ...valid, [key]: 7 }), key).toBe(false);
    }
  });
});

describe("arcpay:focus and clear", () => {
  it("accepts a bare focus or clear and requires complete routing for an iframe focus", () => {
    expect(accepts({ type: "arcpay:focus" })).toBe(true);
    expect(accepts({ type: "arcpay:clear" })).toBe(true);
    expect(accepts({ type: "arcpay:focus", ...routing, help: null })).toBe(true);
    expect(accepts({ type: "arcpay:focus", ...routing })).toBe(false);
    expect(accepts({ type: "arcpay:focus", help: null })).toBe(false);
    expect(accepts({ type: "arcpay:focus", ...routing, help: { code: 1 } })).toBe(false);
    expect(accepts({ type: "arcpay:focus", field: "card", help: null })).toBe(false);
  });

  it("keeps present-but-undefined configure keys as they were", () => {
    const base = { type: "arcpay:configure", field: "card", payload: { base: {} } };
    expect(accepts({ ...base, placeholder: undefined })).toBe(false);
    expect(accepts({ ...base, options: undefined })).toBe(true);
  });
});
