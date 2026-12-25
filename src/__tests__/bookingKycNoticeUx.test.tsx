import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { BookingSummaryScreen } from '../screens/booking/BookingSummaryScreen';
import { bookingApi } from '../services/api';

const mockNavigate = jest.fn();
let mockKycStatus: string = 'unverified';
const mockRefreshKycStatus = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
  useNavigation: () => ({ navigate: mockNavigate, canGoBack: () => true, goBack: jest.fn() }),
  useRoute: () => ({
    params: {
      companionId: 'comp-1',
      companionName: 'Test Companion',
      activity: { id: 'act-1', defaultTitle: 'Coffee', icon: 'coffee' },
      venue: { id: 'venue-1', name: 'Test Cafe', address: 'MG Road', city: 'Indore' },
      date: '2026-12-25',
      time: '11:00 AM',
      duration: 2,
    },
  }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_k: string, fallback?: string) => fallback ?? _k }),
}));
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('../hooks/useSmartNavigation', () => ({ useSmartNavigation: () => ({ smartGoBack: jest.fn() }) }));
jest.mock('../services/flowTracker', () => ({ FlowTracker: { saveActiveScreen: jest.fn() } }));
jest.mock('../store/slices/bookingStore', () => ({
  useBookingStore: () => ({ draftBooking: null }),
}));
jest.mock('../store/slices/authStore', () => {
  const hook: any = () => ({ kycStatus: mockKycStatus, user: { id: 'cust-1' } });
  hook.getState = () => ({
    kycStatus: mockKycStatus,
    user: { id: 'cust-1' },
    refreshKycStatus: mockRefreshKycStatus,
  });
  return { useAuthStore: hook };
});
jest.mock('../services/api', () => ({
  bookingApi: {
    getBookingPriceQuote: jest.fn(),
    createBooking: jest.fn(),
  },
}));

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function getAllText(tree: renderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map((node) => {
      const c = node.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    })
    .join('\n');
}

function makeAxios403(requestId: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const err = new AxiosError('Request failed with status code 403', 'ERR_BAD_REQUEST', config, null, {
    status: 403,
    statusText: 'Forbidden',
    headers: { 'x-request-id': requestId },
    config,
    data: {
      code: 'KYC_REQUIRED',
      message: 'Complete KYC verification before booking a companion.',
    },
  });
  expect(axios.isAxiosError(err)).toBe(true);
  return err;
}

describe('BookingSummaryScreen KYC notice UX', () => {
  let tree: renderer.ReactTestRenderer | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    mockKycStatus = 'unverified';
    mockRefreshKycStatus.mockImplementation(async () => ({
      ok: true,
      status: mockKycStatus === 'approved' ? 'verified' : mockKycStatus,
    }));
    jest.mocked(bookingApi.getBookingPriceQuote).mockResolvedValue({
      baseRate: 500,
      durationHours: 2,
      baseTotal: 1000,
      platformFee: 100,
      taxAmount: 198,
      totalAmount: 1298,
    } as any);
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('shows one clean dark-gold KYC card and replaces Send Request when unverified', async () => {
    await act(async () => {
      tree = renderer.create(<BookingSummaryScreen />);
      await flush();
    });

    const text = getAllText(tree!);
    expect(text).toContain('Identity Verification Required');
    expect(text).toContain('Complete KYC Verification');
    expect(text).not.toContain('HTTP 403');
    expect(text).not.toContain('Send Request');

    const cta = tree!.root
      .findAllByType(TouchableOpacity)
      .find((el) => el.props.accessibilityLabel === 'Complete KYC Verification');
    expect(cta).toBeDefined();

    await act(async () => {
      cta!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith('KYCStack');
  });

  it('shows distinct honest copy for pending and rejected KYC statuses without bypassing gate', async () => {
    mockKycStatus = 'pending';
    await act(async () => {
      tree = renderer.create(<BookingSummaryScreen />);
      await flush();
    });
    expect(getAllText(tree!)).toContain('Verification In Progress');
    expect(getAllText(tree!)).toContain('Check KYC Status');
    expect(getAllText(tree!)).not.toContain('Send Request');

    mockKycStatus = 'rejected';
    await act(async () => {
      tree!.update(<BookingSummaryScreen />);
      await flush();
    });
    expect(getAllText(tree!)).toContain('Verification Needs Attention');
    expect(getAllText(tree!)).toContain('Re-verify Identity');
    expect(getAllText(tree!)).not.toContain('Send Request');
  });

  it('sanitizes backend 403 KYC_REQUIRED to friendly copy + 8-char Ref and clears when verified', async () => {
    mockKycStatus = 'verified';
    const fullUuid = '9756eef9-d53a-4cad-baa7-aa55fc86f87e';
    jest.mocked(bookingApi.createBooking).mockRejectedValueOnce(makeAxios403(fullUuid));

    await act(async () => {
      tree = renderer.create(<BookingSummaryScreen />);
      await flush();
    });

    const safetyRow = tree!.root
      .findAllByType(TouchableOpacity)
      .find((el) => String(el.props.accessibilityLabel || '').includes('public pl'));
    expect(safetyRow).toBeDefined();
    await act(async () => {
      safetyRow!.props.onPress();
    });

    const sendBtn = tree!.root
      .findAllByType(TouchableOpacity)
      .find((el) => el.props.accessibilityLabel === 'Send Request');
    expect(sendBtn).toBeDefined();
    expect(sendBtn!.props.disabled).toBe(false);

    // Server genuinely revoked KYC to pending when POST /bookings returned 403
    mockRefreshKycStatus.mockResolvedValueOnce({ ok: true, status: 'pending' });
    await act(async () => {
      await sendBtn!.props.onPress();
      await flush();
    });

    const after403 = getAllText(tree!);
    expect(after403).toContain('Identity Verification Required');
    expect(after403).toContain('Your selected details are saved here.');
    expect(after403).toContain('Ref: 9756eef9');
    expect(after403).not.toContain(fullUuid);
    expect(after403).not.toContain('HTTP 403');
    expect(after403).toContain('Complete KYC Verification');
    expect(after403).not.toContain('Send Request');

    // Simulate stale 'verified' flipping to 'pending' then returning as freshly 'verified' (in-place update)
    mockKycStatus = 'pending';
    await act(async () => {
      tree!.update(<BookingSummaryScreen />);
      await flush();
    });
    expect(getAllText(tree!)).toContain('Identity Verification Required');

    mockKycStatus = 'verified';
    await act(async () => {
      tree!.update(<BookingSummaryScreen />);
      await flush();
    });
    expect(getAllText(tree!)).toContain('Send Request');
    expect(getAllText(tree!)).not.toContain('Identity Verification Required');
  });

  it('shows Verification Status Mismatch (not Verified loop) when 403 occurs while /kyc/status still reports verified', async () => {
    mockKycStatus = 'verified';
    mockRefreshKycStatus.mockResolvedValue({ ok: true, status: 'verified' });
    jest.mocked(bookingApi.createBooking).mockRejectedValueOnce(makeAxios403('abcdef12-3456-7890-abcd-ef1234567890'));

    await act(async () => {
      tree = renderer.create(<BookingSummaryScreen />);
      await flush();
    });

    const safetyRow = tree!.root
      .findAllByType(TouchableOpacity)
      .find((el) => String(el.props.accessibilityLabel || '').includes('public pl'));
    await act(async () => {
      safetyRow!.props.onPress();
    });

    const sendBtn = tree!.root
      .findAllByType(TouchableOpacity)
      .find((el) => el.props.accessibilityLabel === 'Send Request');
    await act(async () => {
      await sendBtn!.props.onPress();
      await flush();
    });

    const text = getAllText(tree!);
    expect(text).toContain('Verification Status Mismatch');
    expect(text).toContain('Retry Status Check');
    expect(text).toContain('Ref: abcdef12');
    expect(text).not.toContain('Check KYC Status');
    expect(text).not.toContain('Send Request');
  });

  it('remains fail-closed and preserves draft/retry notice when authoritative KYC refresh fails', async () => {
    mockKycStatus = 'pending';
    mockRefreshKycStatus.mockResolvedValue({ ok: false, status: 'pending', error: new Error('network down') });

    await act(async () => {
      tree = renderer.create(<BookingSummaryScreen />);
      await flush();
    });

    const text = getAllText(tree!);
    expect(text).toContain('Verification In Progress');
    expect(text).toContain('Could not verify your latest KYC status');
    expect(text).not.toContain('Send Request');
  });
});
