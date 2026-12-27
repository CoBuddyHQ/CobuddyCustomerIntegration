/**
 * CoBuddy Customer — Dedicated Customer API Client
 *
 * Exclusively communicates with the Customer Backend.
 * Base URL is resolved from USE_AZURE_CUSTOMER_API flag via ENV.customer.resolvedBaseUrl.
 *
 * Responsibilities:
 * - Attach Customer Bearer JWT from TokenStorage
 * - Handle 401: Refresh token rotation against Customer Backend /auth/refresh
 * - Automatically unwrap NestJS { success: true, data: T } response envelopes
 * - Strict error propagation: NEVER silently falls back to alternative backend
 */

import axios, {
  AxiosInstance,
  AxiosRequestConfig,
  InternalAxiosRequestConfig,
  AxiosResponse,
  AxiosError,
} from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ENV } from '../../config/env';

export const CUSTOMER_BASE_URL: string = ENV.customer.resolvedBaseUrl;

export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'cb_access_token',
  REFRESH_TOKEN: 'cb_refresh_token',
  USER: 'cb_user',
} as const;

let _cachedAccessToken: string | null | undefined = undefined;

export const TokenStorage = {
  async getAccessToken(): Promise<string | null> {
    if (_cachedAccessToken !== undefined) return _cachedAccessToken;
    const stored = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    _cachedAccessToken = stored;
    return stored;
  },
  async getRefreshToken(): Promise<string | null> {
    return AsyncStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
  },
  async setTokens(access: string, refresh: string): Promise<void> {
    _cachedAccessToken = access;
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, access),
      AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refresh),
    ]);
  },
  async setUser(user: object): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
  },
  async getUser<T = unknown>(): Promise<T | null> {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.USER);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  async clearAll(): Promise<void> {
    _cachedAccessToken = null;
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN),
      AsyncStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN),
      AsyncStorage.removeItem(STORAGE_KEYS.USER),
    ]);
  },
};

type LogoutListener = () => void;
let _logoutListener: LogoutListener | null = null;
export const setLogoutListener = (fn: LogoutListener) => {
  _logoutListener = fn;
};

export const customerApiClient: AxiosInstance = axios.create({
  baseURL: CUSTOMER_BASE_URL,
  timeout: ENV.requestTimeoutMs || 30000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

customerApiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await TokenStorage.getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const isFormData =
      config.data instanceof FormData ||
      (config.data && typeof config.data === 'object' && Array.isArray((config.data as any)._parts)) ||
      (config.headers && (
        config.headers['Content-Type'] === 'multipart/form-data' ||
        (config.headers as any)['content-type'] === 'multipart/form-data' ||
        String(config.headers['Content-Type'] || '').startsWith('multipart/form-data')
      ));

    if (isFormData) {
      // React Native XHR must inject its own multipart boundary; bare Content-Type breaks file uploads on Android.
      if (config.headers) {
        if (typeof (config.headers as any).delete === 'function') {
          (config.headers as any).delete('Content-Type');
          (config.headers as any).delete('content-type');
        }
        delete (config.headers as any)['Content-Type'];
        delete (config.headers as any)['content-type'];
      }
      config.transformRequest = [(data) => data];
    }
    if (ENV.enableLogging && typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log(`[Customer API] ${config.method?.toUpperCase()} request`);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const isAuthCredentialEndpoint = (url?: string): boolean => {
  if (!url) return false;
  return (
    url.includes('/auth/send-otp') ||
    url.includes('/auth/verify-otp') ||
    url.includes('/auth/resend-otp') ||
    url.includes('/auth/refresh')
  );
};

let _isRefreshing = false;
type RefreshWaiter = {
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
};
let _refreshQueue: RefreshWaiter[] = [];

const processRefreshQueue = (newToken?: string, error?: unknown) => {
  const queued = _refreshQueue;
  _refreshQueue = [];
  queued.forEach((waiter) => {
    if (error !== undefined) waiter.reject(error);
    else if (newToken) waiter.resolve(newToken);
    else waiter.reject(new Error('Token refresh did not return an access token.'));
  });
};

let _lastServerOffsetMs = 0;

/**
 * Update server-vs-device clock offset (serverMs - deviceNowMs) from an HTTP
 * Date header so countdown timers stay accurate even on devices with skewed clocks.
 */
export function updateServerOffsetFromDateHeader(
  dateHeader?: string | null,
  deviceNowMs: number = Date.now(),
): number | null {
  if (!dateHeader || typeof dateHeader !== 'string') return null;
  const serverMs = Date.parse(dateHeader);
  if (!Number.isFinite(serverMs) || !Number.isFinite(deviceNowMs)) return null;
  _lastServerOffsetMs = serverMs - deviceNowMs;
  return _lastServerOffsetMs;
}

export function getLastServerOffsetMs(): number {
  return _lastServerOffsetMs;
}

export function resetLastServerOffsetMs(): void {
  _lastServerOffsetMs = 0;
}

customerApiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    const rawDateHeader =
      response.headers?.date ??
      response.headers?.Date ??
      (typeof (response.headers as any)?.get === 'function'
        ? (response.headers as any).get('date')
        : undefined);
    if (typeof rawDateHeader === 'string') {
      updateServerOffsetFromDateHeader(rawDateHeader);
    }
    if (ENV.enableLogging && typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log(`[Customer API] response ${response.status}`);
    }
    if (
      response.data &&
      typeof response.data === 'object' &&
      'success' in response.data &&
      'data' in response.data
    ) {
      response.data = response.data.data;
    }
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthCredentialEndpoint(originalRequest.url)) {
      if (_isRefreshing) {
        return new Promise((resolve, reject) => {
          _refreshQueue.push({
            resolve: (token: string) => {
              if (originalRequest.headers) {
                (originalRequest.headers as Record<string, string>).Authorization = `Bearer ${token}`;
              }
              resolve(customerApiClient(originalRequest));
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      _isRefreshing = true;

      try {
        const refreshToken = await TokenStorage.getRefreshToken();
        if (!refreshToken) throw new Error('No refresh token');

        const { data } = await axios.post(`${CUSTOMER_BASE_URL}/auth/refresh`, { refreshToken });
        const payload = data && typeof data === 'object' && 'data' in data ? data.data : data;
        const { accessToken, refreshToken: newRefresh } = payload;

        await TokenStorage.setTokens(accessToken, newRefresh);
        processRefreshQueue(accessToken);

        if (originalRequest.headers) {
          (originalRequest.headers as Record<string, string>).Authorization = `Bearer ${accessToken}`;
        }
        return customerApiClient(originalRequest);
      } catch (refreshError) {
        processRefreshQueue(undefined, refreshError);
        await TokenStorage.clearAll();
        _logoutListener?.();
        return Promise.reject(error);
      } finally {
        _isRefreshing = false;
      }
    }

    const errData = error.response?.data as any;
    if (errData && Array.isArray(errData.message)) {
      errData.message = errData.message.map((m: unknown) => String(m)).join('\n');
    } else if (errData && errData.message != null && typeof errData.message !== 'string') {
      errData.message = String(errData.message);
    }

    if (ENV.enableLogging && typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn(`[Customer API] request failed with status ${error.response?.status ?? 'network'}`);
    }

    return Promise.reject(error);
  }
);

export default customerApiClient;
