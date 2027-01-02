export interface BookingActivity {
  id: string;
  name?: string;
  titleKey?: string;
  defaultTitle?: string;
  icon?: string;
  price?: string;
  descKey?: string;
  defaultDesc?: string;
}

export interface BookingVenue {
  id?: string;
  name: string;
  address: string;
  icon?: string;
}

export interface BookingStackParamList {
  LocationSelectionScreen: undefined;
  BookingActivitySelectScreen: {
    companionId?: string;
    companionName?: string;
    companionCity?: string | null;
    companionServiceCities?: string[];
    preselectedActivityId?: string;
    companionServices?: Array<{ id: string; activityId: string; activity: string; hourlyRate: number; icon: string }>;
    companionHourlyRate?: number | null;
    bookingMode?: 'book_now' | 'scheduled';
  } | undefined;
  BookingVenueSelectScreen: {
    activity?: BookingActivity;
    companionId?: string;
    companionName?: string;
    companionCity?: string | null;
    companionServiceCities?: string[];
    companionHourlyRate?: number | null;
    bookingMode?: 'book_now' | 'scheduled';
  } | undefined;
  BookingTimeSelectScreen: {
    activity?: BookingActivity;
    venue?: BookingVenue;
    companionId?: string;
    companionName?: string;
    companionHourlyRate?: number | null;
    bookingMode?: 'book_now' | 'scheduled';
  } | undefined;
  BookingSummaryScreen: { activity?: BookingActivity; venue?: BookingVenue; date?: string; time?: string; scheduledStart?: string; scheduledEnd?: string; slotId?: string; policyVersion?: string; venueTimeZone?: string; duration?: number; bookingId?: string; companionId?: string; companionName?: string; bookingMode?: 'book_now' | 'scheduled'; } | undefined;
  BookingSuccessScreen: undefined;
  BookingRequestSentScreen: { bookingId?: string; bookingRef?: string; companionName?: string; date?: string; time?: string; venue?: string; amount?: string; companionRequestStatus?: 'sent' | 'unavailable'; } | undefined;
  BookingAcceptedScreen: undefined;
  BookingDeclinedScreen: undefined;
  BookingCounterOfferScreen: { bookingId?: string; companionName?: string; companionId?: string } | undefined;
  BookingDetailScreen: { bookingId?: string; status?: string } | undefined;
  CancelBookingScreen: { bookingId?: string } | undefined;
  ModifyBookingScreen: { bookingId?: string } | undefined;
  DisputeRefundScreen: { bookingId?: string } | undefined;
  PaymentScreen: { bookingId?: string; amount?: number; companionName?: string; activityName?: string } | undefined;
};
