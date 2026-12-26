import { API_VERSION, parseErrorResponse, parseSuccessResponse } from "../core/client";
import { ArcPayError } from "../core/errors";

/** Wallet that produced the token, as card-entry names it. */
export type WalletTokenProvider = "apple_pay" | "google_pay";

/** Body of `POST /card-entry/wallet-token`. */
export interface WalletTokenRequest {
  provider: WalletTokenProvider;
  /**
   * The token exactly as the wallet returned it: `paymentData` of Apple Pay, or
   * `paymentMethodData.tokenizationData.token` of Google Pay (object or its JSON string).
   * Up to 16 KiB in total.
   */
  token: Record<string, unknown> | string;
}

/** Answer of card-entry. Pass `wallet_token_id` to `executePayment()` on your server. */
export interface WalletTokenResponse {
  wallet_token_id: string;
  card_mask: string;
  card_scheme: string;
  card_bin: string;
  expires_in: number;
  expires_at: string;
}

/**
 * Ticket from `POST /payments/{id}/card-entry-ticket` (or the HPP session one) of a payment
 * with method `apple_pay` or `google_pay`. `ticket` is a secret: do not log it.
 */
export interface WalletCardEntryTicket {
  ticket: string;
  card_entry_url: string;
  expires_at?: string;
  payment_id?: string;
}

export interface SubmitWalletTokenOptions {
  signal?: AbortSignal;
  /** Request timeout in milliseconds. Default 15000. */
  timeoutMs?: number;
  /** Card-entry host names to accept instead of the Arc Pay ones (own White Label host). */
  cardEntryHosts?: readonly string[];
}

const WALLET_TOKEN_PATH = "/v1/card-entry/wallet-token";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 16 * 1024;
const DEFAULT_CARD_ENTRY_HOSTS = [
  "cards.arcpay.space",
  "dev-cards.arcpay.space",
  "debug-cards.arcpay.space",
] as const;

const invalidEndpoint = (): ArcPayError =>
  new ArcPayError({
    type: "api_error",
    code: "invalid_card_entry_url",
    message: "Invalid card entry endpoint",
    retryable: false,
  });

const invalidRequest = (message: string, param?: string): ArcPayError =>
  new ArcPayError({
    type: "validation_error",
    code: "invalid_request",
    message,
    param,
    retryable: false,
  });

const isTicket = (v: unknown): v is WalletCardEntryTicket =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as WalletCardEntryTicket).ticket === "string" &&
  (v as WalletCardEntryTicket).ticket.length > 0 &&
  typeof (v as WalletCardEntryTicket).card_entry_url === "string";

// Runtime checks: JavaScript callers are not held to the parameter types.
const isWalletProvider = (v: unknown): boolean => v === "apple_pay" || v === "google_pay";

const isToken = (v: unknown): boolean =>
  typeof v === "string" ? v !== "" : typeof v === "object" && v !== null;

const isResponse = (v: unknown): v is WalletTokenResponse =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as WalletTokenResponse).wallet_token_id === "string" &&
  (v as WalletTokenResponse).wallet_token_id.length > 0;

const checkEndpoint = (cardEntryUrl: string, hosts: readonly string[]): URL => {
  let url: URL;
  try {
    url = new URL(cardEntryUrl);
  } catch {
    throw invalidEndpoint();
  }
  const allowed = hosts.map((h) => h.toLowerCase());
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== WALLET_TOKEN_PATH ||
    !allowed.includes(url.hostname.toLowerCase())
  ) {
    throw invalidEndpoint();
  }
  return url;
};

// Wallet errors keep one stable type per code, whatever the answer carried; none is retried as is.
const WALLET_ERROR_TYPES: Record<string, ArcPayError["type"]> = {
  wallet_token_invalid: "validation_error",
  wallet_token_expired: "state_error",
  ticket_already_used: "state_error",
  wallet_not_configured: "api_error",
};

const typeWalletError = (e: ArcPayError): ArcPayError => {
  const type = e.code ? WALLET_ERROR_TYPES[e.code] : undefined;
  if (!type) return e;
  return new ArcPayError({
    type,
    code: e.code,
    message: e.message,
    param: e.param,
    requestId: e.requestId,
    retryable: false,
  });
};

const withTimeout = (signal: AbortSignal | undefined, timeoutMs: number): AbortSignal => {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
};

/**
 * Sends the encrypted Apple Pay / Google Pay token to the card-entry host named by the ticket and
 * returns the opaque `wallet_token_id` for `executePayment()`. Browser only: the ticket is bound to
 * the page origin. The token never goes to the API host; the URL must be the https wallet-token
 * endpoint of an allowed card-entry host. The token is not logged or kept. Ticket and token are
 * single-use: after `wallet_token_expired` or `ticket_already_used` ask for a new ticket and a new
 * wallet authorization. Without merchant wallet keys the answer is `wallet_not_configured`.
 */
export const submitWalletToken = async (
  ticket: WalletCardEntryTicket,
  provider: WalletTokenProvider,
  token: WalletTokenRequest["token"],
  opts: SubmitWalletTokenOptions = {},
): Promise<WalletTokenResponse> => {
  if (!isTicket(ticket)) {
    throw new ArcPayError({
      type: "api_error",
      code: "invalid_card_entry_ticket",
      message: "Invalid card entry ticket response",
      retryable: false,
    });
  }
  if (!isWalletProvider(provider)) {
    throw invalidRequest("provider must be apple_pay or google_pay", "provider");
  }
  if (!isToken(token)) {
    throw invalidRequest("token is required", "token");
  }
  const url = checkEndpoint(ticket.card_entry_url, opts.cardEntryHosts ?? DEFAULT_CARD_ENTRY_HOSTS);
  const body = JSON.stringify({ provider, token } satisfies WalletTokenRequest);
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
    throw invalidRequest("wallet token is larger than 16 KiB", "token");
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Arc-Pay-API-Version": API_VERSION,
        "X-Card-Entry-Ticket": ticket.ticket,
      },
      body,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: withTimeout(opts.signal, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    // The transport message is not forwarded: it could echo the request.
    throw new ArcPayError({
      type: timedOut ? "api_error" : "network_error",
      code: timedOut ? "timeout" : undefined,
      message: timedOut ? "Wallet token request timed out" : "Network request failed",
      retryable: !timedOut,
    });
  }
  if (!res.ok) throw typeWalletError(await parseErrorResponse(res));
  const out = await parseSuccessResponse<unknown>(res);
  if (!isResponse(out)) {
    throw new ArcPayError({
      type: "api_error",
      code: "invalid_response",
      message: "Wallet token response could not be read",
      retryable: false,
    });
  }
  return out;
};
