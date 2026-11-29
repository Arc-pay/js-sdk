const BANNER_ATTR = "data-arcpay-sandbox-banner";

export const showSandboxBanner = (): void => {
  if (typeof document === "undefined") return;
  if (document.querySelector(`[${BANNER_ATTR}]`)) return;

  const bar = document.createElement("div");
  bar.setAttribute(BANNER_ATTR, "");
  bar.style.cssText =
    "position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#ffd166;color:#222;font:13px/1.4 system-ui,sans-serif;padding:6px 12px;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px #0001";

  const dismiss = document.createElement("button");
  dismiss.setAttribute("data-arcpay-banner-dismiss", "");
  dismiss.textContent = "×";
  dismiss.setAttribute("aria-label", "Dismiss test mode banner");
  dismiss.style.cssText =
    "margin-left:12px;background:none;border:0;font-size:18px;cursor:pointer;color:inherit";
  dismiss.onclick = () => bar.remove();

  bar.append("ARC PAY TEST MODE — payments are simulated", dismiss);
  document.body.append(bar);
};
