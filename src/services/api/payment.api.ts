/**
 * CoBuddy Customer — Payment API Service
 * Maps to backend: src/modules/payment/payment.controller.ts
 * (Razorpay integration)
 */

import apiClient from './apiClient';

export interface RazorpayOrder {
  orderId: string;
  amount: number;
  currency: string;
  keyId?: string;
  description?: string;
  receipt?: string;
  reused?: boolean;
  isTestMode?: boolean;
  mode?: 'test' | 'live';
  testModeLabel?: string | null;
  checkoutPath?: string;
}

export interface LatestBookingOrderResponse {
  bookingId: string;
  bookingStatus: string;
  paymentStatus: string;
  paymentMode?: 'test' | 'live' | string | null;
  totalAmount: number;
  providerPending?: boolean;
  order: {
    orderId: string;
    paymentId?: string | null;
    bookingId?: string | null;
    status: string;
    amount: number;
    currency: string;
    isTestMode?: boolean;
    paymentMethod?: string | null;
    failureReason?: string | null;
    createdAt?: string;
    updatedAt?: string;
  } | null;
}

export const resolveCheckoutUrl = (checkoutPath?: string | null): string | null => {
  if (!checkoutPath || typeof checkoutPath !== 'string') return null;
  if (/^https?:\/\//i.test(checkoutPath)) return checkoutPath;
  const base = String(apiClient.defaults?.baseURL || '').replace(/\/+$/, '');
  if (!base) return null;
  const rel = checkoutPath.startsWith('/') ? checkoutPath : `/${checkoutPath}`;
  if (rel.startsWith('/api/v1/') && base.endsWith('/api/v1')) {
    return `${base.slice(0, -'/api/v1'.length)}${rel}`;
  }
  return `${base}${rel}`;
};

export interface PaymentVerificationData {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface WalletTopupOrder extends RazorpayOrder {
  description?: string;
}

export interface WalletTopupVerificationData {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

/**
 * Strictly whitelist only the three Razorpay proof fields required by VerifyPaymentDto.
 * Prevents accidental leakage of bookingId, amount, or extra keys causing HTTP 400.
 */
export function sanitizeRazorpayProof(
  data: PaymentVerificationData,
): PaymentVerificationData {
  const razorpay_order_id = String(data?.razorpay_order_id || '').trim();
  const razorpay_payment_id = String(data?.razorpay_payment_id || '').trim();
  const razorpay_signature = String(data?.razorpay_signature || '').trim();
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    throw new Error('Incomplete Razorpay verification proof. Check payment status before retrying.');
  }
  return {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  };
}

// ─── Create booking payment order ─────────────────────────────────────────────
export const createBookingOrder = async (bookingId: string): Promise<RazorpayOrder> => {
  const res = await apiClient.post<RazorpayOrder>('/payments/create-order', { bookingId });
  return res.data;
};

// ─── Direct confirm booking payment ──────────────────────────────────────────
export const confirmBookingPayment = async (bookingId: string): Promise<{ success: boolean; message: string; bookingStatus: string }> => {
  const res = await apiClient.post<{ success: boolean; message: string; bookingStatus: string }>('/payments/confirm-booking', { bookingId });
  return res.data;
};

// ─── Verify booking payment ────────────────────────────────────────────────────
export const verifyBookingPayment = async (
  data: PaymentVerificationData,
): Promise<{ message: string; success?: boolean; bookingStatus?: string; paymentId?: string }> => {
  const res = await apiClient.post<{ message: string; success?: boolean; bookingStatus?: string; paymentId?: string }>(
    '/payments/verify',
    sanitizeRazorpayProof(data),
  );
  return res.data;
};

// ─── Get order status ─────────────────────────────────────────────────────────
export const getOrderStatus = async (
  orderId: string,
): Promise<{ status: string; orderId: string; paymentId?: string | null; bookingId?: string | null; amount?: number; providerPending?: boolean }> => {
  const res = await apiClient.get<{ status: string; orderId: string; paymentId?: string | null; bookingId?: string | null; amount?: number; providerPending?: boolean }>(
    `/payments/order/${orderId}`,
  );
  return res.data;
};

// ─── Get latest order for booking (checkout drop/network recovery) ────────────
export const getLatestBookingOrder = async (bookingId: string): Promise<LatestBookingOrderResponse> => {
  const res = await apiClient.get<LatestBookingOrderResponse>(`/payments/booking/${bookingId}/latest-order`);
  return res.data;
};

export const markOrderFailed = async (
  orderId: string,
  reason?: string,
): Promise<{ orderId: string; status: string; failureReason?: string }> => {
  const res = await apiClient.post<{ orderId: string; status: string; failureReason?: string }>(
    `/payments/order/${orderId}/mark-failed`,
    reason ? { reason } : undefined,
  );
  return res.data;
};

// ─── Create wallet top-up order ───────────────────────────────────────────────
export const createWalletTopupOrder = async (amount: number, description?: string): Promise<WalletTopupOrder> => {
  const res = await apiClient.post<WalletTopupOrder>('/payments/add-money/create-order', { amount, description });
  return res.data;
};

// ─── Verify wallet top-up payment ─────────────────────────────────────────────
export const verifyWalletTopup = async (data: WalletTopupVerificationData): Promise<{ message: string; balance?: number }> => {
  const res = await apiClient.post<{ message: string; balance?: number }>(
    '/payments/add-money/verify',
    sanitizeRazorpayProof(data),
  );
  return res.data;
};

// ─── Create gratuity tip order (Razorpay Checkout) ────────────────────────────
export const createTipOrder = async (
  sessionId: string,
  amount: number,
): Promise<RazorpayOrder & { sessionId: string }> => {
  const res = await apiClient.post<RazorpayOrder & { sessionId: string }>('/payments/tip/create-order', {
    sessionId,
    amount,
  });
  return res.data;
};

// ─── Verify gratuity tip payment ──────────────────────────────────────────────
export const verifyTipPayment = async (
  data: PaymentVerificationData,
): Promise<{ message: string; amount: number; paymentId: string; isTestMode: boolean; duplicate: boolean }> => {
  const res = await apiClient.post('/payments/tip/verify', sanitizeRazorpayProof(data));
  return res.data;
};

// ─── Verify session extension payment ─────────────────────────────────────────
export const verifyExtensionPayment = async (
  data: PaymentVerificationData,
): Promise<{
  message: string;
  extensionId: string;
  paymentId: string;
  orderId: string;
  amount: number;
  isTestMode?: boolean;
  duplicate?: boolean;
}> => {
  const res = await apiClient.post('/payments/extension/verify', sanitizeRazorpayProof(data));
  return res.data;
};
