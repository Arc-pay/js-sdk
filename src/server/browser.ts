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

export class ArcPayClient {
  constructor(options: ArcPayClientOptions) {
    void options;
    throw browserServerSDKError();
  }
}

export const createArcPayClient = (options: ArcPayClientOptions): ArcPayClient =>
  new ArcPayClient(options);

export type {
  Currency,
  KnownCurrency,
  KnownPaymentMethod,
  PaymentMethod,
  CaptureMode,
  PaymentFlowMode,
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
  CreatePaymentRequest,
  CreateCardSetupRequest,
  CancelPaymentRequest,
  CaptureRequest,
  PaymentCancellation,
  PaymentCancellationReason,
  VoidRequest,
  CreateRefundRequest,
  Refund,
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
  CardExecutePaymentRequest,
  WalletExecutePaymentRequest,
  ExecutePaymentRequest,
  ExecutePaymentResponse,
  PaymentNextAction,
  ChargeSavedCardRequest,
  CompleteThreeDSMethodRequest,
  WaitForPaymentOptions,
  WaitForPaymentTerminalResult,
  AvailablePaymentMethod,
  MethodCapabilities,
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
  ListPaymentsQuery,
  ListAvailablePaymentMethodsQuery,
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
