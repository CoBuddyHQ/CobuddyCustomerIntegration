/**
 * CoBuddy — Centralized Admin Config & Master Data Contract
 * Derived from Admin-panel specifications (Handoff Commit: 6a33327) and shared across Customer & Backend.
 */

export interface ActivityCategory {
  id: string;
  label: string;
  title?: string;
  type: string;
  icon: string;
  multiplier: number;
  description?: string;
}

export const adminValues = {
  walletBalanceLimits: {
    nonKycMax: 10000,
  },
  commission: {
    minimumWithdrawalAmount: 1000,
    serviceFee: 50,
  },
  pricing: {
    cancellationFeePercentage: 10,
  },
  cancellationRefundTiers: {
    tier1: { minHours: 48, refundPercent: 100 },
    tier2: { minHours: 24, maxHours: 48, refundPercent: 50 },
    tier3: { maxHours: 24, refundPercent: 0 },
  },
  venue: {
    allowedPlaceTypes: [
      'cafe',
      'restaurant',
      'park',
      'museum',
      'book_store',
      'shopping_mall',
      'movie_theater',
      'amusement_park',
    ],
    excludedPlaceTypes: ['lodging', 'bar'],
  },
  reviewTags: {
    praise: ['great_listener', 'dressed_well', 'safe_comforting', 'punctual'],
    concern: ['catfished_fake_profile', 'boring', 'late', 'rude_unprofessional', 'made_uncomfortable'],
  },
  ticketCategories: [
    'payment_payout',
    'booking_session',
    'safety_incident',
    'verification',
    'account_access',
    'dispute',
    'general',
    'age_minor_escalation',
    'marketing_promo',
    'feedback',
  ],
  incidentTypes: [
    'harassment',
    'safety_concern',
    'no_show',
    'payment_dispute',
    'inappropriate_behavior',
    'emergency',
    'unauthorized_recording',
    'privacy_violation',
    'scam',
    'no_show_customer',
    'identity_mismatch',
    'other',
  ],
  cancellationReasons: [
    'found_another_companion',
    'booked_by_mistake',
    'changed_mind',
    'personal_emergency',
    'unresponsive',
  ],
  disputeReasons: [
    'payment_not_received',
    'unfair_cancellation',
    'false_review',
    'no_show',
    'service_quality',
    'different_profile',
    'early_end',
    'companion_late',
    'customer_late',
    'safety_concern',
    'other',
  ],
  kycDocTypes: ['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID'],
  spokenLanguages: [
    'en',
    'hi',
    'mr',
    'gu',
    'bn',
    'ta',
    'te',
    'kn',
    'ml',
    'pa',
    'ur',
    'or',
    'hinglish',
    'fr',
    'es',
  ],
  genderOptions: ['Male', 'Female', 'Non-binary', 'Prefer not to say'],
  notificationCategories: [
    'request',
    'session',
    'safety',
    'payout',
    'support',
    'policy',
    'training',
    'system',
    'wallet',
    'promotion',
    'reminder',
  ],
  activityCategories: [
    { id: 'INT-1', label: 'Italian Cuisine', type: 'CUISINE', multiplier: 1.0, icon: 'pizza', title: 'Italian Cuisine' },
    { id: 'INT-2', label: 'Museums', type: 'ACTIVITY', multiplier: 1.2, icon: 'bank', title: 'Museums' },
    { id: 'INT-3', label: 'Cafe Hopping', type: 'ACTIVITY', multiplier: 1.0, icon: 'coffee', title: 'Cafe Hopping' },
    { id: 'INT-4', label: 'Movies', type: 'ACTIVITY', multiplier: 1.0, icon: 'popcorn', title: 'Movies' },
    { id: 'INT-5', label: 'Concerts', type: 'ACTIVITY', multiplier: 1.5, icon: 'ticket-confirmation', title: 'Concerts' },
    { id: 'INT-6', label: 'Parks', type: 'ACTIVITY', multiplier: 1.0, icon: 'tree', title: 'Parks' },
    { id: 'INT-7', label: 'Sightseeing', type: 'ACTIVITY', multiplier: 1.2, icon: 'camera', title: 'Sightseeing' },
    { id: 'INT-8', label: 'Clubbing', type: 'ACTIVITY', multiplier: 1.5, icon: 'glass-cocktail', title: 'Clubbing' },
    { id: 'INT-9', label: 'Art Galleries', type: 'ACTIVITY', multiplier: 1.2, icon: 'palette', title: 'Art Galleries' },
    { id: 'INT-10', label: 'Hiking', type: 'ACTIVITY', multiplier: 1.5, icon: 'hiking', title: 'Hiking' },
    { id: 'INT-11', label: 'Board Games', type: 'ACTIVITY', multiplier: 1.0, icon: 'dice-multiple', title: 'Board Games' },
    { id: 'INT-12', label: 'Karaoke', type: 'ACTIVITY', multiplier: 1.2, icon: 'microphone', title: 'Karaoke' },
    { id: 'INT-13', label: 'Gaming', type: 'ACTIVITY', multiplier: 1.0, icon: 'controller-classic', title: 'Gaming' },
  ] as ActivityCategory[],
};

function extractLabel(val: any, fallback = ''): string {
  if (typeof val === 'string') return val.trim() || fallback;
  if (val && typeof val === 'object') {
    if (typeof val.en === 'string' && val.en.trim()) return val.en.trim();
    const first = Object.values(val).find((v) => typeof v === 'string' && v.trim());
    if (typeof first === 'string') return first.trim();
  }
  return fallback;
}

export function updateAdminValues(bundle: any) {
  if (!bundle) return;
  if (Array.isArray(bundle.interests) && bundle.interests.length > 0) {
    adminValues.activityCategories = bundle.interests.map((item: any, idx: number) => {
      const id = item.id || `INT-${idx + 1}`;
      const name = extractLabel(item.name) || extractLabel(item.label) || id;
      return {
        id,
        label: name,
        title: name,
        type: item.category || 'ACTIVITY',
        multiplier: item.multiplier || 1.0,
        icon: extractLabel(item.icon, 'star'),
        description: item.description ? extractLabel(item.description) : undefined,
      };
    });
  }
  const languageSource =
    Array.isArray(bundle.languages) && bundle.languages.length > 0
      ? bundle.languages
      : bundle.appLanguages;
  if (Array.isArray(languageSource) && languageSource.length > 0) {
    adminValues.spokenLanguages = languageSource
      .map((l: any) => l.code || l.id || extractLabel(l.name))
      .filter(Boolean);
  }
  if (Array.isArray(bundle.cancellationReasons) && bundle.cancellationReasons.length > 0) {
    const customerReasons = bundle.cancellationReasons.filter(
      (r: any) => !r.appliesTo || r.appliesTo === 'CUSTOMER_CANCEL',
    );
    const source = customerReasons.length > 0 ? customerReasons : bundle.cancellationReasons;
    adminValues.cancellationReasons = source
      .map((r: any) => r.code || extractLabel(r.label) || r.reason)
      .filter(Boolean);
  }
  if (Array.isArray(bundle.disputeReasons) && bundle.disputeReasons.length > 0) {
    adminValues.disputeReasons = bundle.disputeReasons
      .map((r: any) => r.code || extractLabel(r.label) || r.reason)
      .filter(Boolean);
  }
  if (Array.isArray(bundle.ticketCategories) && bundle.ticketCategories.length > 0) {
    adminValues.ticketCategories = bundle.ticketCategories
      .map((t: any) => t.code || extractLabel(t.label) || extractLabel(t.name))
      .filter(Boolean);
  }
  if (Array.isArray(bundle.incidentTypes) && bundle.incidentTypes.length > 0) {
    adminValues.incidentTypes = bundle.incidentTypes
      .map((i: any) => i.code || extractLabel(i.label) || extractLabel(i.name))
      .filter(Boolean);
  }
  if (Array.isArray(bundle.kycDocumentTypes) && bundle.kycDocumentTypes.length > 0) {
    adminValues.kycDocTypes = bundle.kycDocumentTypes
      .map((k: any) => k.code || k.id || extractLabel(k.label) || extractLabel(k.name))
      .filter(Boolean);
  }
  if (Array.isArray(bundle.notificationCategories) && bundle.notificationCategories.length > 0) {
    adminValues.notificationCategories = bundle.notificationCategories
      .map((n: any) => n.code || n.id || extractLabel(n.label) || extractLabel(n.name))
      .filter(Boolean);
  }
  if (Array.isArray(bundle.reviewTags) && bundle.reviewTags.length > 0) {
    const applicable = bundle.reviewTags.filter(
      (r: any) => !r.appliesTo || r.appliesTo === 'CUSTOMER_RATING_COMPANION' || r.appliesTo === 'BOTH',
    );
    const source = applicable.length > 0 ? applicable : bundle.reviewTags;
    const praise = source
      .filter((r: any) => String(r.polarity || '').toUpperCase() === 'PRAISE')
      .map((r: any) => r.code || extractLabel(r.label))
      .filter(Boolean);
    const concern = source
      .filter((r: any) => String(r.polarity || '').toUpperCase() === 'CONCERN')
      .map((r: any) => r.code || extractLabel(r.label))
      .filter(Boolean);
    if (praise.length > 0) adminValues.reviewTags.praise = praise;
    if (concern.length > 0) adminValues.reviewTags.concern = concern;
  }
  if (Array.isArray(bundle.placeTypes) && bundle.placeTypes.length > 0) {
    const allowed = bundle.placeTypes
      .filter((p: any) => p.isAllowed !== false)
      .map((p: any) => p.typeName || p.code)
      .filter(Boolean);
    const excluded = bundle.placeTypes
      .filter((p: any) => p.isAllowed === false)
      .map((p: any) => p.typeName || p.code)
      .filter(Boolean);
    if (allowed.length > 0) adminValues.venue.allowedPlaceTypes = allowed;
    if (excluded.length > 0) adminValues.venue.excludedPlaceTypes = excluded;
  }
  if (bundle.walletBalanceLimits?.nonKycMax) {
    adminValues.walletBalanceLimits.nonKycMax = Number(bundle.walletBalanceLimits.nonKycMax);
  }
  if (bundle.commission?.minimumWithdrawalAmount) {
    adminValues.commission.minimumWithdrawalAmount = Number(bundle.commission.minimumWithdrawalAmount);
  }
  if (bundle.commission?.serviceFee) {
    adminValues.commission.serviceFee = Number(bundle.commission.serviceFee);
  }
  if (bundle.pricing?.cancellationFeePercentage != null) {
    adminValues.pricing.cancellationFeePercentage = Number(bundle.pricing.cancellationFeePercentage);
  }
  if (bundle.cancellationRefundTiers?.tier1 && bundle.cancellationRefundTiers?.tier2 && bundle.cancellationRefundTiers?.tier3) {
    adminValues.cancellationRefundTiers = bundle.cancellationRefundTiers;
  }
}
