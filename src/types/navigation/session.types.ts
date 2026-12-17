export interface SessionStackParamList {
  ActiveSessionScreen: { bookingId?: string; companionId?: string; companionName?: string; sessionId?: string } | undefined;
  ArrivalCheckInScreen: { bookingId?: string; companionId?: string; companionName?: string; sessionId?: string } | undefined;
  SessionReminderScreen: { bookingId?: string; companionName?: string; time?: string; venue?: string } | undefined;
  SessionCompleteScreen: { bookingId?: string; companionId?: string; companionName?: string; sessionId?: string; sessionStatus?: string } | undefined;
  PostSessionFeedbackScreen: { companionId?: string; companionName?: string; sessionId?: string } | undefined;
  TipGratuityScreen: { bookingId?: string; companionId?: string; companionName?: string; sessionId?: string } | undefined;
  CompanionReviewScreen: { bookingId?: string; companionId?: string; companionName?: string; sessionId?: string } | undefined;
};
