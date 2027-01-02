/** Payment status polling of the server client. */
import { normalizePollMs } from "./requests";
import { sleep } from "./transport";
import type {
  Payment,
  TerminalPaymentStatus,
  WaitForPaymentOptions,
  WaitForPaymentTerminalResult,
} from "./types";

const DEFAULT_POLL_INTERVAL_MS = 1500;
const DEFAULT_POLL_TIMEOUT_MS = 60_000;
const DEFAULT_TERMINAL_PAYMENT_STATUSES: readonly TerminalPaymentStatus[] = [
  "authorized",
  "captured",
  "settled",
  "voided",
  "expired",
  "refunded",
  "chargeback",
  "declined",
  "failed",
];

/** Reads the payment until it is terminal or the poll timeout passes. */
export const pollPayment = async (
  getPayment: () => Promise<Payment>,
  opts: WaitForPaymentOptions,
): Promise<WaitForPaymentTerminalResult> => {
  const intervalMs = normalizePollMs(opts.intervalMs, DEFAULT_POLL_INTERVAL_MS);
  const timeoutMs = normalizePollMs(opts.timeoutMs, DEFAULT_POLL_TIMEOUT_MS);
  const terminalStatuses = new Set(opts.terminalStatuses ?? DEFAULT_TERMINAL_PAYMENT_STATUSES);
  const startedAt = Date.now();
  let attempts = 0;

  for (;;) {
    const payment = await getPayment();
    attempts += 1;
    const elapsedMs = Date.now() - startedAt;
    if (terminalStatuses.has(payment.status as TerminalPaymentStatus)) {
      return {
        status: "terminal",
        payment,
        payment_status: payment.status as TerminalPaymentStatus,
        attempts,
        elapsed_ms: elapsedMs,
      };
    }
    if (elapsedMs >= timeoutMs) {
      return {
        status: "non_terminal",
        payment,
        payment_status: payment.status,
        attempts,
        elapsed_ms: elapsedMs,
        reason: "timeout",
      };
    }
    await sleep(intervalMs, opts.signal);
  }
};
