import { vi } from "vitest";

export type FetchCall = (url: string, init: RequestInit) => Promise<Response>;

export const createFetchMock = () => vi.fn<FetchCall>();

/** The JSON body the SDK sent with a request. */
export const requestBody = (init: RequestInit): unknown => {
  if (typeof init.body !== "string") throw new Error("request body is not a string");
  return JSON.parse(init.body);
};
