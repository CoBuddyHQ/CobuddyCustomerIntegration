import { OTPWidget } from '@msg91comm/sendotp-react-native';
import * as authApi from '../services/api/auth.api';
jest.mock('../services/api/discovery.api', () => {
  const actual = jest.requireActual('../services/api/discovery.api');
  return {
    ...actual,
    syncRemoteConfigAndMasterData: jest.fn().mockResolvedValue(null),
  };
});
import { useAuthStore } from '../store/slices/authStore';
import { resetMsg91InitializationForTest } from '../services/auth/msg91Widget';

describe('Customer authStore MSG91 widget & QA bypass flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetMsg91InitializationForTest();
    useAuthStore.setState({
      user: null,
      token: null,
      isAuthenticated: false,
      otpChannel: null,
      msg91ReqId: null,
      error: null,
    } as any);
  });

  it('uses MSG91 OTPWidget for normal users and submits msg91AccessToken to backend', async () => {
    jest.spyOn(authApi, 'sendOtp').mockResolvedValue({
      message: 'MSG91 enabled',
      otpChannel: 'msg91_widget',
    });
    (OTPWidget.sendOTP as jest.Mock).mockResolvedValue({
      type: 'success',
      message: 'req-id-101',
    });
    (OTPWidget.verifyOTP as jest.Mock).mockResolvedValue({
      type: 'success',
      message: 'verified-access-jwt',
    });
    const verifySpy = jest.spyOn(authApi, 'verifyOtp').mockResolvedValue({
      accessToken: 'cust-access',
      refreshToken: 'cust-refresh',
      isNewCustomer: false,
      customer: {
        id: 'cust-1',
        phone: '+919999888877',
        accountStatus: 'active',
        kycStatus: 'unverified',
        isOnboardingComplete: true,
      },
    });

    const sendRes = await useAuthStore.getState().sendOtp('+919999888877');
    expect(sendRes.otpChannel).toBe('msg91_widget');
    expect(OTPWidget.initializeWidget).toHaveBeenCalledWith(
      '366c6e724b72333636313138',
      '599994TZMo9syla6q6b203797P1',
    );
    expect(OTPWidget.sendOTP).toHaveBeenCalledWith({ identifier: '919999888877' });

    await useAuthStore.getState().verifyOtp('+919999888877', '432198');
    expect(OTPWidget.verifyOTP).toHaveBeenCalledWith({ reqId: 'req-id-101', otp: '432198' });
    expect(verifySpy).toHaveBeenCalledWith({
      phone: '+919999888877',
      msg91AccessToken: 'verified-access-jwt',
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('keeps QA bypass numbers on 123456 without calling MSG91 OTPWidget', async () => {
    jest.spyOn(authApi, 'sendOtp').mockResolvedValue({
      message: 'QA test OTP prepared; no SMS was sent.',
      otpChannel: 'bypass',
    });
    const verifySpy = jest.spyOn(authApi, 'verifyOtp').mockResolvedValue({
      accessToken: 'qa-access',
      refreshToken: 'qa-refresh',
      isNewCustomer: false,
      customer: {
        id: 'cust-qa',
        phone: '+919876543210',
        accountStatus: 'active',
        kycStatus: 'verified',
        isOnboardingComplete: true,
      },
    });

    const sendRes = await useAuthStore.getState().sendOtp('+919876543210');
    expect(sendRes.otpChannel).toBe('bypass');
    expect(OTPWidget.sendOTP).not.toHaveBeenCalled();

    await useAuthStore.getState().verifyOtp('+919876543210', '123456');
    expect(OTPWidget.verifyOTP).not.toHaveBeenCalled();
    expect(verifySpy).toHaveBeenCalledWith({ phone: '+919876543210', otp: '123456' });
  });
});
