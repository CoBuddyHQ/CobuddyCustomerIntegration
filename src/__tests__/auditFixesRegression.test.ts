import { resolveCustomerTarget } from '../services/notifications/notificationRouter';
import { normalizeSavedProfile } from '../screens/profile/SavedProfilesScreen';
import { CUSTOMER_BASE_URL } from '../services/api';

describe('Customer audit regression fixes', () => {
  it('routes generic notification tap to existing NotificationsScreen', () => {
    expect(resolveCustomerTarget({ category: 'general' })).toEqual({
      screen: 'NotificationsScreen',
    });
  });

  it('resolves relative /uploads photo paths in SavedProfilesScreen', () => {
    const normalized = normalizeSavedProfile({
      id: 'comp-1',
      name: 'QA Buddy',
      photoUrl: '/uploads/public/avatar.jpg',
    });
    expect(normalized?.photoUri).toContain('/uploads/public/avatar.jpg');
    expect(normalized?.photoUri).toContain(new URL(CUSTOMER_BASE_URL).origin);
  });
});
