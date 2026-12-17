import React from 'react';
import { TouchableOpacity } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { BookingVenueSelectScreen } from '../screens/booking/BookingVenueSelectScreen';
import { getVenues } from '../services/api/discovery.api';

const mockNavigate = jest.fn();
const mockSetDraftBooking = jest.fn();
let mockParams: { companionCity?: string } = {};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('../hooks/useSmartNavigation', () => ({ useSmartNavigation: () => ({ smartGoBack: jest.fn() }) }));
jest.mock('../config/adminValues', () => ({ useAdminValues: () => ({ venue: { allowedPlaceTypes: [] } }) }));
jest.mock('../services/api/discovery.api', () => ({
  getVenues: jest.fn(),
  syncRemoteConfigAndMasterData: jest.fn().mockResolvedValue(null),
}));
jest.mock('../store/slices/bookingStore', () => ({
  useBookingStore: (selector: (state: unknown) => unknown) => selector({ setDraftBooking: mockSetDraftBooking }),
}));

describe('curated venue picker', () => {
  let view: renderer.ReactTestRenderer;
  const button = (label: string) => view.root.findAllByType(TouchableOpacity)
    .find(el => el.props.accessibilityLabel === label);

  beforeEach(() => jest.clearAllMocks());
  afterEach(async () => { if (view) await act(async () => view.unmount()); });

  it('renders eligible Mumbai venues only and carries the real city into the booking draft', async () => {
    mockParams = { companionCity: 'Mumbai' };
    jest.mocked(getVenues).mockResolvedValue([
      { id: 'delhi', city: 'New Delhi', name: 'Delhi cafe', address: 'Delhi', placeType: 'CAFE' },
      { id: 'mumbai', city: 'Mumbai', cityId: 'mumbai-id', name: 'Mumbai cafe', address: 'Mumbai', placeType: 'CAFE' },
    ]);
    await act(async () => { view = renderer.create(<BookingVenueSelectScreen />); });
    expect(button('Delhi cafe')).toBeUndefined();
    expect(button('Select date')?.props.disabled).toBe(true);
    await act(async () => { button('Mumbai cafe')!.props.onPress(); });
    await act(async () => { button('Select date')!.props.onPress(); });
    expect(mockSetDraftBooking).toHaveBeenCalledWith({
      venue: expect.objectContaining({ venueId: 'mumbai', city: 'Mumbai', cityId: 'mumbai-id' }),
    });
    expect(mockNavigate).toHaveBeenCalledWith('BookingTimeSelectScreen', expect.objectContaining({
      venue: expect.objectContaining({ id: 'mumbai' }),
    }));
  });

  it('does not invent Bengaluru for a venue without city metadata', async () => {
    mockParams = {};
    jest.mocked(getVenues).mockResolvedValue([
      { id: 'unknown', name: 'Unlabelled cafe', address: 'Unknown', placeType: 'CAFE' },
    ]);
    await act(async () => { view = renderer.create(<BookingVenueSelectScreen />); });
    await act(async () => { button('Unlabelled cafe')!.props.onPress(); });
    await act(async () => { button('Select date')!.props.onPress(); });
    expect(mockSetDraftBooking).toHaveBeenCalledWith({
      venue: expect.objectContaining({ venueId: 'unknown', city: '', cityId: undefined }),
    });
  });
});
