import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '../store/slices/authStore';
import { useBookingStore } from '../store/slices/bookingStore';
import { useSafetyStore } from '../store/slices/safetyStore';
import { useUserPreferencesStore } from '../store/slices/userPreferencesStore';
import {
  clearPendingProfileEdit,
  getPendingProfileEdit,
  savePendingProfileEdit,
} from '../services/pendingProfileEdits';

describe('Customer cross-account isolation & offline pending edits', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  it('clears bookings, safety state, and preferences on forced logout / auth reset', () => {
    useBookingStore.setState({
      activeBooking: {
        id: 'booking-a',
        companionId: 'comp-1',
        activity: 'Coffee',
        venue: {
          venueId: 'v-1',
          name: 'Cafe',
          area: 'Indiranagar',
          city: 'Bengaluru',
          isApproved: true,
          venueType: 'cafe',
          meetingPoint: 'Entrance',
          landmark: '100ft Rd',
        },
        scheduledStart: '2026-12-20T10:00:00.000Z',
        scheduledEnd: '2026-12-20T11:00:00.000Z',
        sessionPassCode: '1234',
        requestStatus: 'accepted',
      },
      bookingHistory: [{ id: 'old-b' } as any],
    });
    useSafetyStore.setState({
      isSOSActive: true,
      activeSosId: 'sos-1',
      trustedContacts: [{ id: 'tc-1', name: 'Mom', relationship: 'Mother' }],
      lastKnownLocation: { lat: 12.97, lng: 77.59 },
    });
    useUserPreferencesStore.setState({ interests: ['Coffee', 'Art'] });

    useAuthStore.getState()._clearAuth();

    expect(useBookingStore.getState().activeBooking).toBeNull();
    expect(useBookingStore.getState().bookingHistory).toEqual([]);
    expect(useSafetyStore.getState().isSOSActive).toBe(false);
    expect(useSafetyStore.getState().trustedContacts).toEqual([]);
    expect(useSafetyStore.getState().lastKnownLocation).toBeNull();
    expect(useUserPreferencesStore.getState().interests).toEqual([]);
  });

  it('keeps offline pending profile edits strictly isolated per customer ID', async () => {
    await savePendingProfileEdit('cust-a', { name: 'User A Offline', bio: 'Pending bio' });

    const custA = await getPendingProfileEdit('cust-a');
    const custB = await getPendingProfileEdit('cust-b');

    expect(custA?.name).toBe('User A Offline');
    expect(custB).toBeNull();

    await clearPendingProfileEdit('cust-a');
    expect(await getPendingProfileEdit('cust-a')).toBeNull();
  });
});
