import { resolveChannelId, stableNotificationId } from '../services/notifications/notificationBridge';
import { resolveCustomerTarget } from '../services/notifications/notificationRouter';
import { useNotificationBannerStore } from '../services/notifications/notificationBannerStore';

describe('Customer push notifications', () => {
  beforeEach(() => {
    useNotificationBannerStore.getState().clearAll();
  });

  it('maps categories to the matching Android notification channels', () => {
    expect(resolveChannelId('booking')).toBe('cobuddy_bookings');
    expect(resolveChannelId('chat')).toBe('cobuddy_chat');
    expect(resolveChannelId('session')).toBe('cobuddy_sessions');
    expect(resolveChannelId('safety')).toBe('cobuddy_safety');
    expect(resolveChannelId('payment')).toBe('cobuddy_payments');
    expect(resolveChannelId('kyc')).toBe('cobuddy_kyc');
    expect(resolveChannelId('misc')).toBe('cobuddy_notifications');
  });

  it('generates stable positive notification ids', () => {
    expect(stableNotificationId('bk-9')).toBe(stableNotificationId('bk-9'));
    expect(stableNotificationId('bk-9')).toBeGreaterThan(0);
  });

  it('routes notification taps to the right Customer screens', () => {
    expect(resolveCustomerTarget({ bookingId: 'bk_1' })).toEqual({
      screen: 'BookingDetailScreen',
      params: { bookingId: 'bk_1' },
    });
    expect(resolveCustomerTarget({ conversationId: 'conv_1', companionName: 'QA' })).toEqual({
      screen: 'CompanionChatScreen',
      params: { conversationId: 'conv_1', bookingId: undefined, companionId: undefined, companionName: 'QA' },
    });
    expect(
      resolveCustomerTarget({ route: 'ActiveSessionScreen', params: '{"bookingId":"bk_2"}' }),
    ).toEqual({
      screen: 'ActiveSessionScreen',
      params: { bookingId: 'bk_2' },
    });
  });

  it('deduplicates rapid identical heads-up banners and queues distinct ones', () => {
    const store = useNotificationBannerStore.getState();
    store.showBanner({ id: 'c1', title: 'Booking Accepted', body: 'Pay to confirm' });
    store.showBanner({ id: 'c1', title: 'Booking Accepted', body: 'Pay to confirm' });
    store.showBanner({ id: 'c2', title: 'New message', body: 'See you at 5 PM' });

    expect(useNotificationBannerStore.getState().current?.id).toBe('c1');
    expect(useNotificationBannerStore.getState().queue).toHaveLength(1);
    useNotificationBannerStore.getState().dismissBanner();
    expect(useNotificationBannerStore.getState().current?.id).toBe('c2');
  });
});
