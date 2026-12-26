import { describe, expect, it } from "vitest";
import {
  buildThreeDSAutoSubmitHtml,
  buildThreeDSBrowserForm,
  buildThreeDSBrowserStep,
  buildThreeDSMethodCompletion,
  collectBrowserInfo,
  getThreeDSAction,
  isThreeDSChallengeAction,
  isThreeDSMethodAction,
  mountThreeDSBrowserForm,
  runThreeDSBrowserFlow,
} from "../../src/three-ds";
import type { PaymentNextAction } from "../../src/server";

describe("3DS next action helpers", () => {
  it("returns null when no browser action is required", () => {
    expect(getThreeDSAction(undefined)).toBeNull();
  });

  it("builds a standardized 3DS Method form", () => {
    const action: PaymentNextAction = {
      type: "three_ds_method",
      three_ds: {
        version: "2",
        phase: "method",
        three_ds_server_trans_id: "trans-id",
        completion_endpoint: "/v1/payments/pay_1/complete-3ds-method",
        submit: {
          method: "POST",
          url: "https://method.bank.example",
          target: "hidden_iframe",
          fields: [{ name: "threeDSMethodData", value: "method-data" }],
        },
      },
    };

    expect(getThreeDSAction(action)).toBe(action);
    expect(buildThreeDSBrowserForm(action)).toEqual({
      action: "https://method.bank.example",
      method: "POST",
      target: "hidden_iframe",
      fields: [{ name: "threeDSMethodData", value: "method-data" }],
    });
    expect(buildThreeDSBrowserStep(action)).toEqual({
      kind: "method",
      protocolVersion: "2",
      completionEndpoint: "/v1/payments/pay_1/complete-3ds-method",
      threeDSServerTransId: "trans-id",
      form: {
        action: "https://method.bank.example",
        method: "POST",
        target: "hidden_iframe",
        fields: [{ name: "threeDSMethodData", value: "method-data" }],
      },
    });
    expect(buildThreeDSMethodCompletion(action, "N")).toEqual({
      completion_indicator: "N",
      three_ds_server_trans_id: "trans-id",
    });
  });

  it("builds a standardized ACS challenge form", () => {
    const action: PaymentNextAction = {
      type: "three_ds_challenge",
      three_ds: {
        version: "1",
        phase: "challenge",
        submit: {
          method: "POST",
          url: "https://acs.bank.example",
          target: "browser",
          fields: [
            { name: "PaReq", value: "pa-req" },
            { name: "MD", value: "md" },
            { name: "TermUrl", value: "https://api.arcpay.space/v1/3ds-callback" },
          ],
        },
      },
    };

    expect(buildThreeDSBrowserForm(action)).toEqual({
      action: "https://acs.bank.example",
      method: "POST",
      target: "browser",
      fields: [
        { name: "PaReq", value: "pa-req" },
        { name: "MD", value: "md" },
        { name: "TermUrl", value: "https://api.arcpay.space/v1/3ds-callback" },
      ],
    });
  });

  it("mounts a hidden iframe for 3DS Method and removes it", () => {
    const action: PaymentNextAction = {
      type: "three_ds_method",
      three_ds: {
        version: "2",
        phase: "method",
        three_ds_server_trans_id: "trans-id",
        completion_endpoint: "/v1/payments/pay_1/complete-3ds-method",
        submit: {
          method: "POST",
          url: "https://method.bank.example",
          target: "hidden_iframe",
          fields: [{ name: "threeDSMethodData", value: "method-data" }],
        },
      },
    };
    const submitted: string[] = [];

    const mounted = mountThreeDSBrowserForm(action, {
      submitter: (form) => submitted.push(form.target),
    });
    mounted.submit();

    expect(submitted[0]).toMatch(/^arcpay-three-ds-method-/);
    expect(mounted.iframe?.name).toBe(submitted[0]);
    expect(document.querySelectorAll("form")).toHaveLength(1);
    expect(document.querySelectorAll("iframe")).toHaveLength(1);

    mounted.remove();
    expect(document.querySelectorAll("form")).toHaveLength(0);
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
  });
});

describe("3DS form helpers", () => {
  const methodAction: PaymentNextAction = {
    type: "three_ds_method",
    three_ds: {
      version: "2",
      phase: "method",
      three_ds_server_trans_id: "trans-1",
      completion_endpoint: "/v1/payments/pay-1/complete-3ds-method",
      submit: {
        method: "POST",
        url: "https://acs.example/method",
        target: "hidden_iframe",
        fields: [{ name: "threeDSMethodData", value: "abc&<>" }],
      },
    },
  };

  const challengeAction: PaymentNextAction = {
    type: "three_ds_challenge",
    three_ds: {
      version: "1",
      phase: "challenge",
      submit: {
        method: "POST",
        url: "https://acs.example/challenge",
        target: "browser",
        fields: [{ name: "PaReq", value: "pareq" }],
      },
    },
  };

  it("classifies method and challenge actions", () => {
    expect(isThreeDSMethodAction(methodAction)).toBe(true);
    expect(isThreeDSChallengeAction(methodAction)).toBe(false);
    expect(isThreeDSMethodAction(challengeAction)).toBe(false);
    expect(isThreeDSChallengeAction(challengeAction)).toBe(true);
  });

  it("builds escaped auto-submit HTML", () => {
    const html = buildThreeDSAutoSubmitHtml(methodAction, { scriptNonce: 'nonce"&<>' });
    expect(html).toContain('target="arcpay-three-ds-method"');
    expect(html).toContain('name="threeDSMethodData"');
    expect(html).toContain('value="abc&amp;&lt;&gt;"');
    expect(html).toContain('nonce="nonce&quot;&amp;&lt;&gt;"');
    expect(html).toContain("document.forms[0].submit()");
  });

  it("submits direct challenge actions without a method completion callback", async () => {
    const submitted: string[] = [];

    const result = await runThreeDSBrowserFlow(challengeAction, {
      submitter: (form) => submitted.push(form.action),
    });

    expect(result.status).toBe("challenge_submitted");
    expect(submitted).toEqual(["https://acs.example/challenge"]);
    if (result.status === "challenge_submitted") {
      result.mounted.remove();
    }
  });

  it("rejects non-HTTPS 3DS form actions", () => {
    expect(() =>
      mountThreeDSBrowserForm({
        ...challengeAction,
        three_ds: {
          ...challengeAction.three_ds,
          submit: { ...challengeAction.three_ds.submit, url: "http://acs.example/challenge" },
        },
      }),
    ).toThrow("HTTPS");
  });

  it("collects normalized browser info", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
    Object.defineProperty(window.screen, "width", { configurable: true, value: 1440 });
    Object.defineProperty(window.screen, "height", { configurable: true, value: 900 });
    Object.defineProperty(window.screen, "colorDepth", { configurable: true, value: 30 });
    Object.defineProperty(window.navigator, "language", { configurable: true, value: "ru-RU" });
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "test-agent",
    });

    expect(collectBrowserInfo("text/html")).toMatchObject({
      accept_header: "text/html",
      language: "ru-RU",
      screen_width: 1440,
      screen_height: 900,
      color_depth: 24,
      java_enabled: false,
      user_agent: "test-agent",
      window_size: "05",
    });
  });
});
