import { validationError } from "../core/errors";
import type { HostedFieldsRuntimeOptions } from "./options";

export type FieldType = "card" | "cardNumber" | "cardExpiry" | "cardCvv";
export type SplitFieldType = Exclude<FieldType, "card">;

export interface HostedFieldIssue {
  code: string;
  message: string;
  severity: "error";
}

export interface HostedFieldHelp {
  code: string;
  message: string;
  brand?: string;
}

// Parent → iframe
export type ParentToIframe =
  | { type: "arcpay:hello"; origin: string; publishableKey: string; channelId: string }
  | {
      type: "arcpay:configure";
      field: FieldType;
      payload: StyleSubset;
      placeholder?: string;
      options?: HostedFieldsRuntimeOptions;
    }
  | { type: "arcpay:options"; options: HostedFieldsRuntimeOptions }
  | { type: "arcpay:style"; payload: StyleSubset }
  | { type: "arcpay:placeholder"; field: FieldType; placeholder: string }
  | { type: "arcpay:focus" }
  | { type: "arcpay:clear" }
  | { type: "arcpay:tokenize"; paymentId: string; idempotencyKey: string }
  /** Tokenizes a payout recipient PAN (cardNumber only) and attaches it to a card setup. */
  | { type: "arcpay:tokenize-recipient"; setupId: string };

// iframe → parent
export type IframeToParent =
  | { type: "arcpay:ready"; field: FieldType; channelId: string }
  | { type: "arcpay:configured"; field: FieldType; channelId: string }
  | {
      type: "arcpay:rejected";
      reason: string;
      code?: string;
      retryable?: boolean;
      field: FieldType;
      channelId: string;
    }
  | { type: "arcpay:focus"; field: FieldType; help: HostedFieldHelp | null; channelId: string }
  | { type: "arcpay:submit"; field: FieldType; channelId: string }
  | { type: "arcpay:escape"; field: FieldType; channelId: string }
  | { type: "arcpay:blur"; field: FieldType; issue: HostedFieldIssue | null; channelId: string }
  | {
      type: "arcpay:change";
      field: FieldType;
      channelId: string;
      isValid: boolean;
      isEmpty: boolean;
      isComplete: boolean;
      brand?: string;
      lastFour?: string;
      issue: HostedFieldIssue | null;
      help: HostedFieldHelp | null;
    }
  | {
      type: "arcpay:tokenize-result";
      field: FieldType;
      cardTokenId: string;
      cardMask: string;
      cardScheme: string;
      cardBin: string;
      expiresIn: number;
      expiresAt: string;
      channelId: string;
    }
  | {
      /** Card setup attach result. No BIN: payout recipient cards never expose it. */
      type: "arcpay:recipient-result";
      field: FieldType;
      channelId: string;
      setupId: string;
      cardTokenId: string;
      cardMask: string;
      cardScheme: string;
      /** End of the token storage period, from the attach response; omitted when none. */
      expiresAt?: string;
    }
  | {
      type: "arcpay:tokenize-error";
      field: FieldType;
      errorType: string;
      code?: string;
      message: string;
      channelId: string;
    };

export interface StyleSubset {
  base: Record<string, string>;
  invalid?: Record<string, string>;
  focus?: Record<string, string>;
  complete?: Record<string, string>;
  empty?: Record<string, string>;
  disabled?: Record<string, string>;
  hover?: Record<string, string>;
  autofill?: Record<string, string>;
}

type TokenizeErrorType = "validation_error" | "configuration_error" | "network_error" | "api_error";

const ARCPAY_TYPE_PREFIX = "arcpay:";
const FIELDS: readonly FieldType[] = ["card", "cardNumber", "cardExpiry", "cardCvv"];
const TOKENIZE_ERROR_TYPES: readonly TokenizeErrorType[] = [
  "validation_error",
  "configuration_error",
  "network_error",
  "api_error",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringRecord = (value: unknown): value is Record<string, string> =>
  isRecord(value) && Object.values(value).every((entry) => typeof entry === "string");

const isStyleSubset = (value: unknown): value is StyleSubset => {
  if (!isRecord(value)) return false;
  return (
    isStringRecord(value.base) &&
    (value.invalid === undefined || isStringRecord(value.invalid)) &&
    (value.focus === undefined || isStringRecord(value.focus)) &&
    (value.complete === undefined || isStringRecord(value.complete)) &&
    (value.empty === undefined || isStringRecord(value.empty)) &&
    (value.disabled === undefined || isStringRecord(value.disabled)) &&
    (value.hover === undefined || isStringRecord(value.hover)) &&
    (value.autofill === undefined || isStringRecord(value.autofill))
  );
};

const isField = (value: unknown): value is FieldType =>
  typeof value === "string" && FIELDS.includes(value as FieldType);

const isTokenizeErrorType = (value: unknown): value is TokenizeErrorType =>
  typeof value === "string" && TOKENIZE_ERROR_TYPES.includes(value as TokenizeErrorType);

const hasRequiredRouting = (data: Record<string, unknown>): boolean =>
  "channelId" in data &&
  "field" in data &&
  typeof data.channelId === "string" &&
  isField(data.field);

const isHostedFieldIssue = (value: unknown): value is HostedFieldIssue =>
  isRecord(value) &&
  typeof value.code === "string" &&
  typeof value.message === "string" &&
  value.severity === "error";

const isHostedFieldHelp = (value: unknown): value is HostedFieldHelp =>
  isRecord(value) &&
  typeof value.code === "string" &&
  typeof value.message === "string" &&
  (value.brand === undefined || typeof value.brand === "string");

const isArcpayMessage = (data: unknown): data is { type: string } =>
  typeof data === "object" &&
  data !== null &&
  "type" in data &&
  typeof data.type === "string" &&
  data.type.startsWith(ARCPAY_TYPE_PREFIX);

type MessageData = Record<string, unknown>;

/** Every key is present on the message and holds a value of the given primitive type. */
const hasTyped = (
  data: MessageData,
  type: "string" | "boolean",
  keys: readonly string[],
): boolean => keys.every((key) => key in data && typeof data[key] === type);

const hasStrings = (data: MessageData, ...keys: string[]): boolean =>
  hasTyped(data, "string", keys);

/** The key is absent, `undefined` or of the given primitive type. */
const isOptional = (data: MessageData, key: string, type: "string" | "boolean"): boolean =>
  !(key in data) || data[key] === undefined || typeof data[key] === type;

const isHello = (data: MessageData): boolean =>
  hasStrings(data, "origin", "publishableKey", "channelId");

const isConfigure = (data: MessageData): boolean =>
  "field" in data &&
  "payload" in data &&
  isField(data.field) &&
  isStyleSubset(data.payload) &&
  (!("placeholder" in data) || typeof data.placeholder === "string") &&
  (!("options" in data) || data.options === undefined || isRecord(data.options));

const isPlaceholder = (data: MessageData): boolean =>
  "field" in data && isField(data.field) && hasStrings(data, "placeholder");

// The parent sends a bare `focus`; the iframe's one carries its field and help.
const isFocus = (data: MessageData): boolean => {
  if (!("field" in data) && !("help" in data)) return true;
  return (
    "field" in data &&
    "help" in data &&
    isField(data.field) &&
    hasRequiredRouting(data) &&
    (data.help === null || isHostedFieldHelp(data.help))
  );
};

const isRecipientResult = (data: MessageData): boolean =>
  hasStrings(data, "setupId", "cardTokenId", "cardMask", "cardScheme") &&
  isOptional(data, "expiresAt", "string") &&
  hasRequiredRouting(data);

const isRejected = (data: MessageData): boolean =>
  hasStrings(data, "reason") &&
  hasRequiredRouting(data) &&
  isOptional(data, "code", "string") &&
  isOptional(data, "retryable", "boolean");

const isBlur = (data: MessageData): boolean =>
  "field" in data &&
  "issue" in data &&
  isField(data.field) &&
  hasRequiredRouting(data) &&
  (data.issue === null || isHostedFieldIssue(data.issue));

const isChange = (data: MessageData): boolean =>
  "issue" in data &&
  "help" in data &&
  hasRequiredRouting(data) &&
  hasTyped(data, "boolean", ["isValid", "isEmpty", "isComplete"]) &&
  isOptional(data, "brand", "string") &&
  isOptional(data, "lastFour", "string") &&
  (data.issue === null || isHostedFieldIssue(data.issue)) &&
  (data.help === null || isHostedFieldHelp(data.help));

const isTokenizeResult = (data: MessageData): boolean =>
  hasStrings(data, "cardTokenId", "cardMask", "cardScheme", "cardBin", "expiresAt") &&
  "expiresIn" in data &&
  typeof data.expiresIn === "number" &&
  Number.isFinite(data.expiresIn) &&
  hasRequiredRouting(data);

const isTokenizeError = (data: MessageData): boolean =>
  "errorType" in data &&
  isTokenizeErrorType(data.errorType) &&
  hasRequiredRouting(data) &&
  isOptional(data, "code", "string") &&
  hasStrings(data, "message");

// Keys carry the `arcpay:` prefix, so a message type never reaches an Object.prototype member.
const MESSAGE_VALIDATORS: Record<string, (data: MessageData) => boolean> = {
  "arcpay:hello": isHello,
  "arcpay:configure": isConfigure,
  "arcpay:options": (data) => "options" in data && isRecord(data.options),
  "arcpay:style": (data) => "payload" in data && isStyleSubset(data.payload),
  "arcpay:placeholder": isPlaceholder,
  "arcpay:focus": isFocus,
  "arcpay:clear": () => true,
  "arcpay:ready": hasRequiredRouting,
  "arcpay:configured": hasRequiredRouting,
  "arcpay:submit": hasRequiredRouting,
  "arcpay:escape": hasRequiredRouting,
  "arcpay:tokenize": (data) => hasStrings(data, "paymentId", "idempotencyKey"),
  "arcpay:tokenize-recipient": (data) =>
    "setupId" in data && typeof data.setupId === "string" && data.setupId.length > 0,
  "arcpay:recipient-result": isRecipientResult,
  "arcpay:rejected": isRejected,
  "arcpay:blur": isBlur,
  "arcpay:change": isChange,
  "arcpay:tokenize-result": isTokenizeResult,
  "arcpay:tokenize-error": isTokenizeError,
};

const isKnownArcpayMessage = (data: unknown): data is ParentToIframe | IframeToParent => {
  if (!isArcpayMessage(data)) return false;
  return MESSAGE_VALIDATORS[data.type]?.(data) ?? false;
};

export const postToIframe = (
  iframe: HTMLIFrameElement,
  message: ParentToIframe,
  targetOrigin: string,
  transfer?: Transferable[],
): void => {
  if (targetOrigin === "*") {
    throw validationError("wildcard_origin_forbidden", "postToIframe: targetOrigin cannot be '*'");
  }
  if (!iframe.contentWindow) {
    throw validationError(
      "iframe_not_loaded",
      "postToIframe: iframe.contentWindow is null (iframe not mounted)",
    );
  }
  if (transfer && transfer.length > 0) {
    iframe.contentWindow.postMessage(message, targetOrigin, transfer);
    return;
  }
  iframe.contentWindow.postMessage(message, targetOrigin);
};

export const postToParent = (message: IframeToParent, targetOrigin: string): void => {
  if (targetOrigin === "*") {
    throw validationError("wildcard_origin_forbidden", "postToParent: targetOrigin cannot be '*'");
  }
  window.parent.postMessage(message, targetOrigin);
};

/** Callers dispatch on `type`; message types they do not handle are ignored. */
export const parseIncoming = (
  event: MessageEvent,
  expectedOrigin: string,
): IframeToParent | null => {
  if (event.origin !== expectedOrigin) return null;
  if (!isKnownArcpayMessage(event.data)) return null;
  return event.data as IframeToParent;
};
