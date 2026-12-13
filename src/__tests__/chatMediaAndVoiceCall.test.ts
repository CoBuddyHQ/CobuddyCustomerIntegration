const mockSendCallSignal = jest.fn().mockResolvedValue({ relayed: true });
const mockGetPendingIncomingCall = jest.fn().mockResolvedValue({ pendingCall: null });
const mockGetIceServers = jest.fn().mockResolvedValue({
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
});

jest.mock('../services/api', () => ({
  chatApi: {
    getOrCreateCompanionConversation: jest.fn(),
    sendCallSignal: (...args: any[]) => mockSendCallSignal(...args),
    getPendingIncomingCall: () => mockGetPendingIncomingCall(),
    getIceServers: () => mockGetIceServers(),
  },
  sessionApi: {
    getCurrentSession: jest.fn().mockResolvedValue(null),
  },
}));

import {
  extractLegacyAttachment,
  isAttachmentPlaceholderText,
  resolveChatMediaUrl,
} from '../utils/chatMedia';
import { customerCallManager } from '../services/call/customerCallManager';

describe('Customer chat media URL resolution & enhanced voice call manager', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('upgrades azure http upload links to https and keeps local URIs intact', () => {
    expect(
      resolveChatMediaUrl(
        'http://cobuddy-customer-api-avinash.azurewebsites.net/uploads/public/a.jpg',
        'https://cobuddy-customer-api-avinash.azurewebsites.net/api/v1',
      ),
    ).toBe('https://cobuddy-customer-api-avinash.azurewebsites.net/uploads/public/a.jpg');

    expect(
      resolveChatMediaUrl('/uploads/public/b.jpg', 'https://example.com/api/v1'),
    ).toBe('https://example.com/uploads/public/b.jpg');

    expect(resolveChatMediaUrl('file:///tmp/photo.jpg', 'https://example.com/api/v1')).toBe(
      'file:///tmp/photo.jpg',
    );

    const parsed = extractLegacyAttachment(undefined, '[Photo Attachment] https://cdn.test/img.jpg');
    expect(parsed).toEqual({ rawUrl: 'https://cdn.test/img.jpg', cleanText: '' });
    expect(isAttachmentPlaceholderText('🖼️ Sent an image')).toBe(true);
  });

  it('tracks call_ringing, recovers missed pending calls, and declines safely', async () => {
    const navCalls: any[] = [];
    customerCallManager.registerNavigationHandler((screen, params) => navCalls.push({ screen, params }));

    await customerCallManager.startOutgoingCall({
      companionName: 'Riya',
      companionId: 'comp-1',
      conversationId: 'conv-1',
    });
    const outCallId = customerCallManager.getState().callId!;
    expect(customerCallManager.getState().isPeerRinging).toBe(false);

    await customerCallManager.handleInboundSignal({
      callId: outCallId,
      event: 'call_ringing',
      fromRole: 'companion',
    });
    expect(customerCallManager.getState().isPeerRinging).toBe(true);

    await customerCallManager.handleInboundSignal({
      callId: outCallId,
      event: 'call_busy',
      fromRole: 'companion',
    });
    expect(customerCallManager.getState().status).toBe('ended');
    expect(customerCallManager.getState().endReason).toContain('busy');

    mockGetPendingIncomingCall.mockResolvedValueOnce({
      pendingCall: {
        callId: 'missed-call-1',
        event: 'call_initiate',
        fromRole: 'companion',
        fromName: 'Riya',
        conversationId: 'conv-1',
      },
    });
    await customerCallManager.checkPendingCall();
    expect(customerCallManager.getState().status).toBe('ringing_in');
    expect(navCalls[0]).toEqual(
      expect.objectContaining({
        screen: 'IncomingCallScreen',
        params: expect.objectContaining({ callId: 'missed-call-1' }),
      }),
    );

    await customerCallManager.declineIncomingCall();
    expect(customerCallManager.getState().status).toBe('ended');
  });
});
