/**
 * CoBuddy Customer — Booking-Only Credits & Payment API Service
 * Maps to backend: src/modules/wallet/wallet.controller.ts
 */

import apiClient from './apiClient';

export type CreditBucket = 'paid' | 'promo' | 'test';

export interface WalletBalance {
  balance: number;
  paidCredits?: number;
  promoCredits?: number;
  testCredits?: number;
  creditsOnly?: boolean;
  withdrawalsEnabled?: boolean;
  addMoneyMode?: 'test' | 'live' | 'disabled';
  creditRefundMode?: 'live' | 'demo' | 'disabled';
  currency: string;
  totalSpent?: number;
  totalAdded?: number;
  pendingAmount?: number;
  pendingRefund?: number;
  pendingRefunds?: number;
  escrowHeld?: number;
  kycStatus?: string;
  kycLimit?: number | null;
}

export interface Transaction {
  id: string;
  type: 'credit' | 'debit' | 'refund' | string;
  category?: string;
  label?: string;
  description?: string;
  amount: number;
  positive?: boolean;
  status: 'Successful' | 'Pending' | 'Failed' | 'Refunded' | string;
  date?: string;
  createdAt?: string;
  time?: string;
  refId?: string;
  referenceId?: string;
  creditBucket?: CreditBucket | null;
  isTestMode?: boolean;
  paymentSource?: string;
  companion?: string;
  duration?: string;
  breakdown?: Array<{ label: string; value: string }>;
  icon?: string;
}

export interface TransactionsResponse {
  data: Transaction[];
  transactions?: Transaction[];
  total: number;
  page: number;
  limit: number;
}

export interface PaymentMethod {
  id: string;
  type: string;
  title: string;
  sub: string;
  icon: string;
  maskedNumber?: string;
  isVerified?: boolean;
  isDefault?: boolean;
}

export interface PayBookingWithCreditsResult {
  success: boolean;
  bookingId: string;
  bucket: CreditBucket;
  amountPaid: number;
  isTestMode: boolean;
  balance: number;
  transaction: Transaction;
}

// ─── Get CoBuddy Credits balance ──────────────────────────────────────────────
export const getWalletBalance = async (): Promise<WalletBalance> => {
  const res = await apiClient.get<WalletBalance>('/wallet/balance');
  const data = res.data;
  if (data && typeof data === 'object') {
    return {
      ...data,
      paidCredits: Number(data.paidCredits ?? 0),
      promoCredits: Number(data.promoCredits ?? 0),
      testCredits: Number(data.testCredits ?? 0),
      creditsOnly: data.creditsOnly ?? true,
      withdrawalsEnabled: false,
      pendingRefund: data.pendingRefund ?? data.pendingRefunds ?? 0,
    };
  }
  return data;
};

// ─── Pay an accepted booking using isolated CoBuddy Credits ───────────────────
export const payBookingWithCredits = async (
  bookingId: string,
  bucket?: CreditBucket,
): Promise<PayBookingWithCreditsResult> => {
  const res = await apiClient.post<PayBookingWithCreditsResult>('/wallet/pay-booking', {
    bookingId,
    ...(bucket ? { bucket } : {}),
  });
  return res.data;
};

// ─── Get transactions ─────────────────────────────────────────────────────────
export const getTransactions = async (page = 1, limit = 20): Promise<TransactionsResponse> => {
  const res = await apiClient.get<any>('/wallet/transactions', { params: { page, limit } });
  const raw = res.data;
  const list: Transaction[] = Array.isArray(raw)
    ? raw
    : (raw?.transactions || raw?.data || []);
  const total = raw?.pagination?.total ?? raw?.total ?? list.length;
  const currPage = raw?.pagination?.page ?? raw?.page ?? page;
  const currLimit = raw?.pagination?.limit ?? raw?.limit ?? limit;

  return {
    data: list,
    transactions: list,
    total,
    page: currPage,
    limit: currLimit,
  };
};

// ─── Get single transaction ────────────────────────────────────────────────────
export const getTransaction = async (id: string): Promise<Transaction> => {
  const res = await apiClient.get<Transaction>(`/wallet/transactions/${id}`);
  return res.data;
};

// ─── Get payment methods (booking payment instruments only) ───────────────────
export const getPaymentMethods = async (): Promise<PaymentMethod[]> => {
  const res = await apiClient.get<PaymentMethod[]>('/wallet/payment-methods');
  return res.data;
};

// ─── Add payment method ───────────────────────────────────────────────────────
export const addPaymentMethod = async (data: Partial<PaymentMethod>): Promise<PaymentMethod> => {
  const res = await apiClient.post<PaymentMethod>('/wallet/payment-methods', data);
  return res.data;
};

// ─── Delete payment method ────────────────────────────────────────────────────
export const deletePaymentMethod = async (id: string): Promise<{ message: string }> => {
  const res = await apiClient.delete<{ message: string }>(`/wallet/payment-methods/${id}`);
  return res.data;
};

// ─── Set default payment method ───────────────────────────────────────────────
export const setDefaultPaymentMethod = async (id: string): Promise<PaymentMethod> => {
  const res = await apiClient.patch<PaymentMethod>(`/wallet/payment-methods/${id}/default`);
  return res.data;
};
