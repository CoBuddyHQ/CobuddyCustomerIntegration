/**
 * CoBuddy Customer — Centralized Production Error Handler
 *
 * Normalizes HTTP status codes, network failures, timeouts, and business error payloads
 * into safe, localized, user-friendly messages.
 * NEVER exposes internal stack traces, Prisma errors, SQL errors, or JWT secrets to users.
 */

import { Alert } from 'react-native';
import axios from 'axios';

export interface NormalizedError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
  isNetworkError: boolean;
  isTimeout: boolean;
  isAuthError: boolean;
  isRetryable: boolean;
  rawDetails?: unknown;
}

export interface ExtractedErrorDetails extends NormalizedError {
  displayText: string;
}

function getResponseRequestId(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const headers = (error.response?.headers || {}) as Record<string, any>;
  const data = error.response?.data as Record<string, any> | undefined;
  const headerId =
    headers['x-request-id'] ||
    headers['X-Request-Id'] ||
    headers['x-correlation-id'] ||
    headers['X-Correlation-Id'];
  const raw = headerId || data?.requestId;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

export function normalizeError(error: unknown): NormalizedError {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status || 0;
    const data = error.response?.data as any;
    const requestId = getResponseRequestId(error);

    // Check for offline / network timeout
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      return {
        statusCode: 408,
        code: 'TIMEOUT',
        message: 'The server is taking too long to respond. Please check your connection and try again.',
        requestId,
        isNetworkError: true,
        isTimeout: true,
        isAuthError: false,
        isRetryable: true,
      };
    }

    if (!error.response || error.message === 'Network Error' || error.code === 'ERR_NETWORK') {
      return {
        statusCode: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to connect to the CoBuddy server. Please check your internet connection and try again.',
        requestId,
        isNetworkError: true,
        isTimeout: false,
        isAuthError: false,
        isRetryable: true,
      };
    }

    // Extract message from backend payload if safe
    let backendMsg = '';
    if (data) {
      if (typeof data.message === 'string') {
        backendMsg = data.message;
      } else if (Array.isArray(data.message) && data.message.length > 0) {
        backendMsg = data.message[0];
      } else if (typeof data.error === 'string') {
        backendMsg = data.error;
      }
    }

    // Sanitize backend messages to ensure no internal details leak
    const isSensitive =
      /internal server error/i.test(backendMsg) ||
      backendMsg.includes('Prisma') ||
      backendMsg.includes('SELECT') ||
      backendMsg.includes('INSERT') ||
      backendMsg.includes('UPDATE') ||
      backendMsg.includes('FOREIGN KEY') ||
      backendMsg.includes('UNIQUE constraint') ||
      backendMsg.includes('jwt') ||
      backendMsg.includes('secret') ||
      backendMsg.includes('stack') ||
      backendMsg.includes('at ');

    if (isSensitive) {
      backendMsg = '';
    }

    switch (status) {
      case 400:
        return {
          statusCode: 400,
          code: data?.code || 'BAD_REQUEST',
          message: backendMsg || 'Please check the information you entered and try again.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: true,
        };
      case 401:
        return {
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Your session has expired. Please log in again.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: true,
          isRetryable: false,
        };
      case 403:
        return {
          statusCode: 403,
          code: 'FORBIDDEN',
          message: backendMsg || "You don't have permission to perform this action.",
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: false,
        };
      case 404:
        return {
          statusCode: 404,
          code: 'NOT_FOUND',
          message: backendMsg || 'The requested resource could not be found.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: false,
        };
      case 409:
        return {
          statusCode: 409,
          code: 'CONFLICT',
          message: backendMsg || 'This action conflicts with the current status. Please refresh and try again.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: true,
        };
      case 422:
        return {
          statusCode: 422,
          code: 'UNPROCESSABLE_ENTITY',
          message: backendMsg || 'Please verify the submitted details.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: true,
        };
      case 429:
        return {
          statusCode: 429,
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many attempts. Please wait a moment and try again.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: true,
        };
      case 500:
      case 502:
      case 503:
      case 504:
        return {
          statusCode: status,
          code: 'SERVER_ERROR',
          message:
            status === 503 && backendMsg
              ? backendMsg
              : 'Something went wrong on our end. Please try again in a few moments.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: true,
        };
      default:
        return {
          statusCode: status,
          code: data?.code || 'UNKNOWN_ERROR',
          message: backendMsg || 'An unexpected error occurred. Please try again.',
          requestId,
          isNetworkError: false,
          isTimeout: false,
          isAuthError: false,
          isRetryable: true,
        };
    }
  }

  if (error instanceof Error) {
    return {
      statusCode: 0,
      code: 'CLIENT_ERROR',
      message: error.message || 'An unexpected error occurred.',
      isNetworkError: false,
      isTimeout: false,
      isAuthError: false,
      isRetryable: true,
    };
  }

  return {
    statusCode: 0,
    code: 'UNKNOWN_ERROR',
    message: 'An unexpected error occurred. Please try again.',
    isNetworkError: false,
    isTimeout: false,
    isAuthError: false,
    isRetryable: true,
  };
}

export function extractErrorMessage(error: unknown): string {
  return normalizeError(error).message;
}

export function extractErrorDetails(error: unknown): ExtractedErrorDetails {
  const normalized = normalizeError(error);
  const metaParts: string[] = [];
  if (normalized.statusCode > 0) metaParts.push(`HTTP ${normalized.statusCode}`);
  if (normalized.requestId) metaParts.push(`Ref ${normalized.requestId}`);
  const displayText =
    metaParts.length > 0
      ? `${normalized.message} (${metaParts.join(' · ')})`
      : normalized.message;
  return {
    ...normalized,
    displayText,
  };
}

export interface ShowErrorOptions {
  title?: string;
  onRetry?: () => void;
  onCancel?: () => void;
}

export function showApiError(error: unknown, options?: ShowErrorOptions) {
  const normalized = normalizeError(error);
  const title = options?.title || (normalized.isNetworkError ? 'Connection Issue' : 'Error');

  const buttons: any[] = [];

  if (options?.onRetry && normalized.isRetryable) {
    buttons.push({
      text: 'Cancel',
      style: 'cancel',
      onPress: options.onCancel,
    });
    buttons.push({
      text: 'Try Again',
      onPress: options.onRetry,
    });
  } else {
    buttons.push({
      text: 'OK',
      onPress: options?.onCancel,
    });
  }

  Alert.alert(title, normalized.message, buttons, { cancelable: true });
}
