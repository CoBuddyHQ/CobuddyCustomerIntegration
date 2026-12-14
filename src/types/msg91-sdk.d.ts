export interface Msg91WidgetResponse {
  type?: string;
  status?: string;
  message?: string;
  error?: string;
  invisibleVerified?: boolean;
  'access-token'?: string;
  accessToken?: string;
  code?: number | string;
}

export class OTPWidget {
  static initializeWidget(widgetId: string, tokenAuth: string): Promise<void>;
  static sendOTP(body: { identifier: string; reqId?: string }): Promise<Msg91WidgetResponse>;
  static verifyOTP(body: { reqId: string; otp: string }): Promise<Msg91WidgetResponse>;
  static retryOTP(body: { reqId: string; retryChannel?: number }): Promise<Msg91WidgetResponse>;
}
