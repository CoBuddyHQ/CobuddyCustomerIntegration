jest.mock('../services/api', () => ({
  chatApi: {
    getOrCreateCompanionConversation: jest.fn(),
    sendCallSignal: jest.fn().mockResolvedValue({ relayed: true }),
  },
  sessionApi: {
    getCurrentSession: jest.fn().mockResolvedValue(null),
  },
}));

import { resolveNotificationDestination } from '../services/notificationNavigation';
import { customerCallManager } from '../services/call/customerCallManager';
import { chatApi } from '../services/api';

describe('customer notification sessionId fallback & call signaling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves booking destination when only sessionId is supplied in notification params', () => {
    const dest = resolveNotificationDestination({
      id: 'notif-1',
      title: 'Session Reminder',
      category: 'booking',
      data: { sessionId: 'sess-555' },
    });

    expect(dest).toEqual({
      kind: 'booking',
      bookingId: 'sess-555',
      status: undefined,
    });
  });

  it('routes inbound companion call_initiate to IncomingCallScreen and relays call_accept/call_end', async () => {
    const navCalls: Array<{ screen: string; params: any }> = [];
    customerCallManager.registerNavigationHandler((screen, params) => {
      navCalls.push({ screen, params });
    });

    await customerCallManager.handleInboundSignal({
      callId: 'call-cust-1',
      event: 'call_initiate',
      fromRole: 'companion',
      fromName: 'Meera',
      bookingId: 'bk-1',
      conversationId: 'conv-1',
    });

    expect(customerCallManager.getState().status).toBe('ringing_in');
    expect(navCalls[0]).toEqual({
      screen: 'IncomingCallScreen',
      params: {
        callId: 'call-cust-1',
        callType: 'audio',
        callerName: 'Meera',
        bookingId: 'bk-1',
        conversationId: 'conv-1',
      },
    });

    await customerCallManager.acceptIncomingCall();
    expect(chatApi.sendCallSignal).toHaveBeenCalledWith('conv-1', {
      callId: 'call-cust-1',
      callType: 'audio',
      event: 'call_accept',
      bookingId: 'bk-1',
    });

    await customerCallManager.endCall('Call ended');
    expect(customerCallManager.getState().status).toBe('ended');
    customerCallManager.resetForLogout();
  });
});
