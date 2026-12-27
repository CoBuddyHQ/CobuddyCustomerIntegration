export interface HomeStackParamList {
  HomeScreen: undefined;
  CompanionProfileScreen: { companionId?: string; bookingMode?: 'book_now' | 'scheduled' } | undefined;
  DiscoverScreen: { category?: string } | undefined;
  NotificationsScreen: undefined;
  ActiveBookingsScreen: undefined;
  PastBookingsScreen: undefined;
};
