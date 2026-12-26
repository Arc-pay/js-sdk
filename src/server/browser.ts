import { ArcPayError } from "../core/errors";
import type { ArcPayClientOptions } from "./client";

const browserServerSDKError = (): ArcPayError =>
  new ArcPayError({
    type: "configuration_error",
    code: "server_sdk_browser_runtime",
    message:
      "@thavguard/arc-pay/server cannot be used in browser bundles. Keep sk_* secret keys on your backend.",
    retryable: false,
  });

const refuseBrowserRuntime = (): never => {
  throw browserServerSDKError();
};

export class ArcPayClient {
  /** Initialized during construction, so `new ArcPayClient()` always throws. */
  readonly unavailable: never = refuseBrowserRuntime();

  constructor(_options: ArcPayClientOptions) {}
}

export const createArcPayClient = (options: ArcPayClientOptions): ArcPayClient =>
  new ArcPayClient(options);

export type {
  Currency,
  KnownCurrency,
  KnownPaymentMethod,
  PaymentMethod,
  CaptureMode,
  Locale,
  PaymentStatus,
  PaymentOperationType,
  PaymentOperationStatus,
  PaymentOperationSummary,
  PaymentPreparationError,
  TerminalPaymentStatus,
  Payment,
  PaymentList,
  FiscalVatRate,
  FiscalItem,
  SplitExecutionMode,
  SplitRule,
  CreatePaymentRequest,
  CreateCardSetupRequest,
  CancelPaymentRequest,
  CaptureRequest,
  PaymentCancellation,
  PaymentCancellationReason,
  VoidRequest,
  CreateRefundRequest,
  Refund,
  WalletActionType,
  WalletInteractionAction,
  WalletInteractionSurface,
  WalletInteraction,
  CardEntry,
  CardEntryBuyerField,
  PayerInput,
  PayerInputField,
  WalletAction,
  CardBrowserInfo,
  CardBillingAddress,
  BankCardRouteExecutePaymentRequest,
  CardExecutePaymentRequest,
  WalletExecutePaymentRequest,
  WalletTokenExecutePaymentRequest,
  WalletTokenPaymentMethod,
  ExecutePaymentRequest,
  ExecutePaymentResponse,
  PaymentNextAction,
  ChargeSavedCardRequest,
  CompleteThreeDSMethodRequest,
  WaitForPaymentOptions,
  WaitForPaymentTerminalResult,
  AvailablePaymentMethod,
  MethodCapabilities,
  PayerFieldName,
  CapabilitySupport,
  MethodInteraction,
  MethodThreeDS,
  ReturnUrlPolicy,
  AmountLimit,
  PaymentPendingAction,
  CreateLinkRequest,
  Link,
  CreateCheckoutSessionRequest,
  CheckoutSession,
  CheckoutSessionDetails,
  CheckoutSessionStatus,
  ListPaymentsQuery,
  ListAvailablePaymentMethodsQuery,
  PaymentMethodsSummary,
  PaymentMethodsSummaryCurrency,
  PaymentMethodsSummaryEmptyReason,
  PaymentMethodsSummaryMethod,
  BillingCycle,
  BillingCycleList,
  BillingIntervalType,
  CancelSubscriptionRequest,
  CreateSubscriptionRequest,
  ListBillingCyclesQuery,
  ListSubscriptionsQuery,
  PauseSubscriptionRequest,
  SavedCard,
  SavedCardList,
  SavedCardsQuery,
  Subscription,
  SubscriptionList,
  SubscriptionPaymentMethod,
  ReceiptItem,
  SubscriptionReceiptItem,
  SubscriptionStatus,
  BindBillingHoldPaymentRequest,
  BillingHold,
  CreateBillingHoldRequest,
  PaySubscriptionRequest,
  PendingSubscriptionUpdate,
  SubscriptionUpdateChange,
  SubscriptionUpdatedEventData,
  UpdateSubscriptionTermsRequest,
} from "./types";
export type { ArcPayClientOptions, IdempotencyOptions, RequestOptions } from "./client";
