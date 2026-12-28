import { ArcPayError } from "./errors";

/** Card-entry host names of Arc Pay; `cardEntryHosts` replaces them. */
export const DEFAULT_CARD_ENTRY_HOSTS: readonly string[] = [
  "cards.arcpay.space",
  "dev-cards.arcpay.space",
  "debug-cards.arcpay.space",
];

export const invalidCardEntryUrl = (): ArcPayError =>
  new ArcPayError({
    type: "api_error",
    code: "invalid_card_entry_url",
    message: "Invalid card entry endpoint",
    retryable: false,
  });

/**
 * The only place that decides where card data may go: an https URL without credentials, query or
 * fragment on an allowed card-entry host. `hosts` comes from the integrator, never from a ticket.
 */
export const parseCardEntryUrl = (
  value: string,
  hosts: readonly string[] = DEFAULT_CARD_ENTRY_HOSTS,
): URL => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalidCardEntryUrl();
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !hosts.some((host) => host.toLowerCase() === url.hostname)
  ) {
    throw invalidCardEntryUrl();
  }
  return url;
};
