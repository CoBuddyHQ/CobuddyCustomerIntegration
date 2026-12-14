import { OTPWidget } from '@msg91comm/sendotp-react-native';

export const MSG91_WIDGET_ID = '366c6e724b72333636313138';
export const MSG91_TOKEN_AUTH = '599994TZMo9syla6q6b203797P1';
export const MSG91_RETRY_SMS_CHANNEL = 11;

let widgetInitialized = false;

export function ensureMsg91Initialized(): void {
  if (widgetInitialized) return;
  OTPWidget.initializeWidget(MSG91_WIDGET_ID, MSG91_TOKEN_AUTH);
  widgetInitialized = true;
}

export function resetMsg91InitializationForTest(): void {
  widgetInitialized = false;
}

export function toMsg91Identifier(phoneWithCode: string): string {
  return String(phoneWithCode || '').replace(/\D/g, '');
}

function isSuccessResponse(res: any): boolean {
  const status = String(res?.type || res?.status || '').toLowerCase().trim();
  return status === 'success';
}

function extractMsg91ErrorMessage(res: any, fallback: string): string {
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  if (msg) return msg;
  const err = typeof res?.error === 'string' ? res.error.trim() : '';
  return err || fallback;
}

export type Msg91SendOutcome =
  | { status: 'sent'; reqId: string }
  | { status: 'verified'; accessToken: string };

export async function sendMsg91Otp(phoneWithCode: string): Promise<Msg91SendOutcome> {
  ensureMsg91Initialized();
  const identifier = toMsg91Identifier(phoneWithCode);
  if (identifier.length < 10) {
    throw new Error('Enter a valid mobile number with country code.');
  }

  const response = await OTPWidget.sendOTP({ identifier });
  if (!isSuccessResponse(response)) {
    throw new Error(
      extractMsg91ErrorMessage(response, 'Unable to send OTP via SMS. Please try again.'),
    );
  }

  const directToken = response?.['access-token'] || response?.accessToken;
  if (response?.invisibleVerified === true || directToken) {
    return {
      status: 'verified',
      accessToken: String(directToken || response?.message || ''),
    };
  }

  const reqId = typeof response?.message === 'string' ? response.message.trim() : '';
  if (!reqId) {
    throw new Error('OTP provider did not return a verification request ID.');
  }

  return { status: 'sent', reqId };
}

export async function retryMsg91Otp(
  reqId: string | null | undefined,
  phoneWithCode: string,
): Promise<Msg91SendOutcome> {
  ensureMsg91Initialized();
  if (reqId && reqId.trim()) {
    const response = await OTPWidget.retryOTP({
      reqId: reqId.trim(),
      retryChannel: MSG91_RETRY_SMS_CHANNEL,
    });
    if (isSuccessResponse(response)) {
      const nextReqId =
        typeof response?.message === 'string' && response.message.trim()
          ? response.message.trim()
          : reqId.trim();
      return { status: 'sent', reqId: nextReqId };
    }
    const errText = extractMsg91ErrorMessage(response, '');
    if (!/expire|invalid req|not found/i.test(errText)) {
      throw new Error(errText || 'Unable to resend OTP. Please try again.');
    }
  }
  return sendMsg91Otp(phoneWithCode);
}

export async function verifyMsg91Otp(reqId: string | null | undefined, otp: string): Promise<string> {
  ensureMsg91Initialized();
  const cleanReqId = (reqId || '').trim();
  const cleanOtp = (otp || '').trim();
  if (!cleanReqId) {
    const expiredErr = new Error('OTP session has expired. Please tap Resend OTP.');
    (expiredErr as any).isExpired = true;
    throw expiredErr;
  }
  if (!/^\d{4,8}$/.test(cleanOtp)) {
    throw new Error('Enter the valid verification code.');
  }

  const response = await OTPWidget.verifyOTP({
    reqId: cleanReqId,
    otp: cleanOtp,
  });

  if (!isSuccessResponse(response)) {
    const msg = extractMsg91ErrorMessage(
      response,
      'Invalid or expired OTP. Please try again.',
    );
    const err = new Error(msg);
    if (/expire/i.test(msg)) {
      (err as any).isExpired = true;
    }
    throw err;
  }

  const accessToken = String(response?.['access-token'] || response?.accessToken || response?.message || '').trim();
  if (!accessToken) {
    throw new Error('OTP verified, but provider did not return an access token.');
  }
  return accessToken;
}
