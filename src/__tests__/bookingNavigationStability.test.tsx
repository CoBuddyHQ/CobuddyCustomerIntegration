import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ModifyBookingScreen } from '../screens/bookings/ModifyBookingScreen';
import * as bookingApi from '../services/api/booking.api';
import '../i18n';

const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: { bookingId: 'booking-1' } }),
}));

it('fetches the booking once even when loading state changes on Modify Booking', async () => {
  const get = jest.spyOn(bookingApi, 'getBooking')
    .mockResolvedValueOnce({ id: 'booking-1', duration: 1 } as any)
    .mockImplementation(() => new Promise(() => {}));
  let tree!: renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = renderer.create(<ModifyBookingScreen />);
      await new Promise<void>(resolve => setImmediate(resolve));
    });
    await act(async () => { tree.update(<ModifyBookingScreen />); });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('booking-1');
  } finally {
    await act(async () => { tree?.unmount(); });
    get.mockRestore();
  }
});
