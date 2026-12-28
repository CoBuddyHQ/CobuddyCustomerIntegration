/**
 * CoBuddy — Centralized Admin Config & Master Data Contract
 * Live-synced from Admin Panel via /discovery/master-data and /system/config.
 */
import { useEffect, useState } from 'react';

export interface ActivityCategory {
  id: string;
  label: string;
  title?: string;
  type: string;
  icon: string;
  multiplier: number;
  description?: string;
}

export interface MasterOptionItem {
  id: string;
  code: string;
  label: string;
}

export interface CityAreaItem {
  id: string;
  cityId?: string;
  name: string;
}

export interface CityItem {
  id: string;
  cityCode: string;
  name: string;
  state?: string;
  serviceHoursOpen?: string;
  serviceHoursClose?: string;
  areas: CityAreaItem[];
}

export interface KycDocOption {
  id: string;
  code: string;
  name: string;
  requiresBackDoc: boolean;
}

export interface PolicyDocItem {
  id: string;
  docKey: string;
  type?: string;
  version: string;
  title: string;
  content: string;
  effectiveOn?: string;
  updatedAt?: string;
}

export interface SpecialEventItem {
  id: string;
  cityId: string;
  cityName?: string;
  title: string;
  description: string;
  bannerUrl?: string;
  imageUrl?: string;
  linkedCategory?: string;
  startDate: string;
  endDate: string;
  discountPct?: number;
  featured?: boolean;
}

export const adminValues = {
  version: 0,
  walletBalanceLimits: {
    nonKycMax: 10000,
    kycVerifiedMax: null as number | null,
  },
  wallet: {
    maxWalletBalance: 50000,
  },
  commission: {
    minimumWithdrawalAmount: 1000,
    minimumPayoutThreshold: 100,
    serviceFee: 50,
    platformFeePercentage: 15,
    taxPercentage: 18,
  },
  pricing: {
    cancellationFeePercentage: 10,
    flatServiceFeeAmount: 50,
  },
  serviceHours: {
    openTime: '08:00',
    closeTime: '23:00',
  },
  booking: {
    timezone: 'Asia/Kolkata',
    advanceWindowDays: 7,
    bookNowLeadMinutes: 60,
    bookNowMaxHoursAway: 2,
    durationOptionsHours: [1, 2, 3] as number[],
  },
  safety: {
    sosHoldToTriggerSeconds: 3,
  },
  customerInterestSelectionLimits: { min: 3, max: 10 },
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
  reviewTagOptions: {
    praise: [
      { id: 'great_listener', code: 'great_listener', label: 'Great Listener' },
      { id: 'dressed_well', code: 'dressed_well', label: 'Dressed Well' },
      { id: 'safe_comforting', code: 'safe_comforting', label: 'Safe & Comforting' },
      { id: 'punctual', code: 'punctual', label: 'Punctual' },
    ] as MasterOptionItem[],
    concern: [
      { id: 'catfished_fake_profile', code: 'catfished_fake_profile', label: 'Different From Profile' },
      { id: 'boring', code: 'boring', label: 'Low Engagement' },
      { id: 'late', code: 'late', label: 'Arrived Late' },
      { id: 'rude_unprofessional', code: 'rude_unprofessional', label: 'Unprofessional' },
      { id: 'made_uncomfortable', code: 'made_uncomfortable', label: 'Made Uncomfortable' },
    ] as MasterOptionItem[],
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
  ticketCategoryOptions: [
    { id: 'payment_payout', code: 'payment_payout', label: 'Payment & Refunds' },
    { id: 'booking_session', code: 'booking_session', label: 'Booking & Session' },
    { id: 'safety_incident', code: 'safety_incident', label: 'Safety Incident' },
    { id: 'verification', code: 'verification', label: 'KYC Verification' },
    { id: 'account_access', code: 'account_access', label: 'Account & Tech Support' },
    { id: 'dispute', code: 'dispute', label: 'Dispute Resolution' },
    { id: 'general', code: 'general', label: 'General Help' },
  ] as MasterOptionItem[],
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
  incidentTypeOptions: [
    { id: 'harassment', code: 'harassment', label: 'Harassment' },
    { id: 'safety_concern', code: 'safety_concern', label: 'Safety Concern' },
    { id: 'no_show', code: 'no_show', label: 'No Show' },
    { id: 'payment_dispute', code: 'payment_dispute', label: 'Payment Dispute' },
    { id: 'inappropriate_behavior', code: 'inappropriate_behavior', label: 'Inappropriate Behavior' },
    { id: 'emergency', code: 'emergency', label: 'Emergency' },
    { id: 'unauthorized_recording', code: 'unauthorized_recording', label: 'Unauthorized Recording' },
    { id: 'privacy_violation', code: 'privacy_violation', label: 'Privacy Violation' },
    { id: 'scam', code: 'scam', label: 'Scam / Fraud' },
    { id: 'identity_mismatch', code: 'identity_mismatch', label: 'Identity Mismatch' },
    { id: 'other', code: 'other', label: 'Other' },
  ] as MasterOptionItem[],
  cancellationReasons: [
    'found_another_companion',
    'booked_by_mistake',
    'changed_mind',
    'personal_emergency',
    'unresponsive',
  ],
  cancellationReasonOptions: [
    { id: 'found_another_companion', code: 'found_another_companion', label: 'Found Another Companion' },
    { id: 'booked_by_mistake', code: 'booked_by_mistake', label: 'Booked By Mistake' },
    { id: 'changed_mind', code: 'changed_mind', label: 'Changed Mind' },
    { id: 'personal_emergency', code: 'personal_emergency', label: 'Personal Emergency' },
    { id: 'unresponsive', code: 'unresponsive', label: 'Unresponsive' },
  ] as MasterOptionItem[],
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
  disputeReasonOptions: [
    { id: 'payment_not_received', code: 'payment_not_received', label: 'Payment Not Received' },
    { id: 'unfair_cancellation', code: 'unfair_cancellation', label: 'Unfair Cancellation' },
    { id: 'no_show', code: 'no_show', label: 'No Show' },
    { id: 'service_quality', code: 'service_quality', label: 'Service Quality' },
    { id: 'different_profile', code: 'different_profile', label: 'Different Profile' },
    { id: 'early_end', code: 'early_end', label: 'Early End' },
    { id: 'safety_concern', code: 'safety_concern', label: 'Safety Concern' },
    { id: 'other', code: 'other', label: 'Other' },
  ] as MasterOptionItem[],
  kycDocTypes: ['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID'],
  kycDocTypeOptions: [
    { id: 'AADHAAR', code: 'AADHAAR', name: 'Aadhaar Card', requiresBackDoc: true },
    { id: 'PAN', code: 'PAN', name: 'PAN Card', requiresBackDoc: false },
    { id: 'PASSPORT', code: 'PASSPORT', name: 'Passport', requiresBackDoc: false },
    { id: 'DRIVING_LICENSE', code: 'DRIVING_LICENSE', name: 'Driving License', requiresBackDoc: true },
    { id: 'VOTER_ID', code: 'VOTER_ID', name: 'Voter ID', requiresBackDoc: true },
  ] as KycDocOption[],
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
  spokenLanguageOptions: [
    { code: 'en', name: 'English', native: 'English' },
    { code: 'hi', name: 'Hindi', native: 'हिंदी' },
    { code: 'mr', name: 'Marathi', native: 'मराठी' },
    { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
    { code: 'bn', name: 'Bengali', native: 'বাংলা' },
    { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
    { code: 'te', name: 'Telugu', native: 'తెలుగు' },
    { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
    { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
    { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  ] as Array<{ code: string; name: string; native?: string }>,
  appLanguages: [
    { id: 'en', code: 'en', name: 'English' },
    { id: 'hi', code: 'hi', name: 'Hindi' },
  ] as Array<{ id: string; code: string; name: string }>,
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
  sessionDurations: [60, 120, 180, 240] as number[],
  sessionDurationOptions: [
    { id: 'dur-60', minutes: 60, label: '1 Hour (60 mins)' },
    { id: 'dur-120', minutes: 120, label: '2 Hours (120 mins)' },
    { id: 'dur-180', minutes: 180, label: '3 Hours (180 mins)' },
    { id: 'dur-240', minutes: 240, label: '4 Hours (240 mins)' },
  ] as Array<{ id: string; minutes: number; label: string }>,
  cities: [] as CityItem[],
  areas: [] as CityAreaItem[],
  specialEvents: [] as SpecialEventItem[],
  publishedPolicies: [] as PolicyDocItem[],
  discoveryUi: null as {
    enableDarkThemeDefault?: boolean;
    homeScreenLayout?: string;
    featuredSectionTitle?: string;
    maxFeaturedCompanions?: number;
  } | null,
  legalSettings: {
    contactEmail: 'support@cobuddy.club',
    supportPhone: '+91 80000 12345',
    termsUrl: 'https://cobuddy.club/terms',
    privacyUrl: 'https://cobuddy.club/privacy',
  },
  configLoaded: false,
  appConfig: {
    maintenanceMode: false,
    maintenanceMessage: 'We are currently performing scheduled maintenance. Please check back shortly.',
    forceUpdateIos: false,
    minVersionIos: '1.0.0',
    forceUpdateAndroid: false,
    minVersionAndroid: '1.0.0',
    storeUrlAndroid: 'https://play.google.com/store/apps/details?id=com.cobuddycustomer',
    maxDailyBookingsPerUser: 5,
  },
  features: {
    simulatedPayments: false,
    checkoutEnabled: true,
    creditsOnly: true,
    walletTopupEnabled: true,
    withdrawalsEnabled: false,
    refundsEnabled: true,
    tipsEnabled: true,
    sessionExtensionEnabled: true,
    paymentMethodsEnabled: true,
  },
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

const listeners = new Set<() => void>();

export function subscribeAdminValues(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAdminValues() {
  const [, setTick] = useState(adminValues.version);
  useEffect(() => subscribeAdminValues(() => setTick(adminValues.version)), []);
  return adminValues;
}

function extractLabel(val: any, fallback = ''): string {
  if (typeof val === 'string') return val.trim() || fallback;
  if (val && typeof val === 'object') {
    if (typeof val.en === 'string' && val.en.trim()) return val.en.trim();
    const first = Object.values(val).find((v) => typeof v === 'string' && v.trim());
    if (typeof first === 'string') return first.trim();
  }
  return fallback;
}

const DEFAULT_KYC_DOC_LABELS: Record<string, string> = {
  AADHAAR: 'Aadhaar Card',
  PAN: 'PAN Card',
  PASSPORT: 'Passport',
  DRIVING_LICENSE: 'Driving License',
  DL: 'Driving License',
  VOTER_ID: 'Voter ID',
};

export function formatKycDocLabel(code: string, rawName?: string): string {
  const up = code.trim().toUpperCase();
  const trimmed = (rawName || '').trim();
  if (trimmed && trimmed.toUpperCase() !== up && !/^[A-Z0-9_]+$/.test(trimmed)) {
    return trimmed;
  }
  if (DEFAULT_KYC_DOC_LABELS[up]) {
    return DEFAULT_KYC_DOC_LABELS[up];
  }
  const source = trimmed || up;
  return source
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function toOptionList(items: any[]): MasterOptionItem[] {
  return items
    .map((item: any) => {
      if (typeof item === 'string') {
        const clean = item.trim();
        return clean
          ? { id: clean, code: clean, label: clean.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) }
          : null;
      }
      const code = String(item?.code || item?.id || '').trim();
      const label =
        extractLabel(item?.labelText) ||
        extractLabel(item?.label) ||
        extractLabel(item?.name) ||
        extractLabel(item?.reason) ||
        code;
      if (!code && !label) return null;
      return { id: item?.id || code, code: code || label, label };
    })
    .filter(Boolean) as MasterOptionItem[];
}

export function updateAdminValues(bundle: any) {
  if (!bundle || typeof bundle !== 'object') return;
  const src = bundle.adminValues && typeof bundle.adminValues === 'object' ? { ...bundle, ...bundle.adminValues } : bundle;

  if (Array.isArray(src.cities) && src.cities.length > 0) {
    adminValues.cities = src.cities.map((c: any) => ({
      id: c.id,
      cityCode: c.cityCode || '',
      name: extractLabel(c.name, c.cityCode || ''),
      state: c.state,
      serviceHoursOpen: c.serviceHoursOpen,
      serviceHoursClose: c.serviceHoursClose,
      areas: Array.isArray(c.areas)
        ? c.areas.map((a: any) => ({ id: a.id, cityId: a.cityId ?? c.id, name: extractLabel(a.name) }))
        : [],
    }));
  }

  if (Array.isArray(src.areas) && src.areas.length > 0) {
    adminValues.areas = src.areas.map((a: any) => ({
      id: a.id,
      cityId: a.cityId,
      name: extractLabel(a.name),
    }));
  }

  if (Array.isArray(src.interests) && src.interests.length > 0) {
    adminValues.activityCategories = src.interests.map((item: any, idx: number) => {
      const id = item.id || `INT-${idx + 1}`;
      const name = extractLabel(item.name) || extractLabel(item.label) || id;
      return {
        id,
        label: name,
        title: name,
        type: item.category || item.type || 'ACTIVITY',
        multiplier: Number(item.multiplier ?? item.basePriceMultiplier ?? 1) || 1.0,
        icon: extractLabel(item.icon, 'star'),
        description: item.description ? extractLabel(item.description) : undefined,
      };
    });
  }

  const languageSource =
    Array.isArray(src.languages) && src.languages.length > 0
      ? src.languages
      : Array.isArray(src.spokenLanguages) && src.spokenLanguages.length > 0
        ? src.spokenLanguages
        : null;
  if (languageSource) {
    adminValues.spokenLanguages = languageSource
      .map((l: any) => (typeof l === 'string' ? l : l.code || l.id || extractLabel(l.name)))
      .filter(Boolean);
    adminValues.spokenLanguageOptions = languageSource
      .map((l: any) =>
        typeof l === 'string'
          ? { code: l, name: l.toUpperCase() }
          : {
              code: l.code || l.id,
              name: extractLabel(l.name, l.code || ''),
              native: l.nameI18n?.hi || extractLabel(l.name),
            },
      )
      .filter((x: any) => x.code);
  }

  if (Array.isArray(src.appLanguages) && src.appLanguages.length > 0) {
    adminValues.appLanguages = src.appLanguages.map((al: any) => ({
      id: al.id || al.code,
      code: al.code || al.id,
      name: extractLabel(al.name, al.code || ''),
    }));
  }

  if (Array.isArray(src.cancellationReasons) && src.cancellationReasons.length > 0) {
    const customerReasons = src.cancellationReasons.filter(
      (r: any) => !r.appliesTo || r.appliesTo === 'CUSTOMER_CANCEL' || r.appliesTo === 'BOTH',
    );
    const source = customerReasons.length > 0 ? customerReasons : src.cancellationReasons;
    const opts = toOptionList(source);
    if (opts.length > 0) {
      adminValues.cancellationReasonOptions = opts;
      adminValues.cancellationReasons = opts.map((o) => o.code);
    }
  }

  if (Array.isArray(src.disputeReasons) && src.disputeReasons.length > 0) {
    const opts = toOptionList(src.disputeReasons);
    if (opts.length > 0) {
      adminValues.disputeReasonOptions = opts;
      adminValues.disputeReasons = opts.map((o) => o.code);
    }
  }

  if (Array.isArray(src.ticketCategories) && src.ticketCategories.length > 0) {
    const opts = toOptionList(src.ticketCategories);
    if (opts.length > 0) {
      adminValues.ticketCategoryOptions = opts;
      adminValues.ticketCategories = opts.map((o) => o.code);
    }
  }

  if (Array.isArray(src.incidentTypes) && src.incidentTypes.length > 0) {
    const opts = toOptionList(src.incidentTypes);
    if (opts.length > 0) {
      adminValues.incidentTypeOptions = opts;
      adminValues.incidentTypes = opts.map((o) => o.code);
    }
  }

  const kycSrc = Array.isArray(src.kycDocumentTypes) && src.kycDocumentTypes.length > 0
    ? src.kycDocumentTypes
    : Array.isArray(src.kycDocTypes) && src.kycDocTypes.length > 0
      ? src.kycDocTypes
      : null;
  if (kycSrc) {
    adminValues.kycDocTypeOptions = kycSrc.map((k: any) => {
      if (typeof k === 'string') {
        const up = k.toUpperCase();
        return {
          id: up,
          code: up,
          name: formatKycDocLabel(up, k),
          requiresBackDoc: ['AADHAAR', 'DRIVING_LICENSE', 'DL', 'VOTER_ID'].includes(up),
        };
      }
      const code = String(k.code || k.id || '').toUpperCase();
      return {
        id: k.id || code,
        code,
        name: formatKycDocLabel(code, extractLabel(k.name, extractLabel(k.label, code))),
        requiresBackDoc:
          k.requiresBackDoc !== undefined
            ? Boolean(k.requiresBackDoc)
            : ['AADHAAR', 'DRIVING_LICENSE', 'DL', 'VOTER_ID'].includes(code),
      };
    });
    adminValues.kycDocTypes = adminValues.kycDocTypeOptions.map((o) => o.code);
  }

  if (Array.isArray(src.notificationCategories) && src.notificationCategories.length > 0) {
    const opts = toOptionList(src.notificationCategories);
    if (opts.length > 0) adminValues.notificationCategories = opts.map((o) => o.code);
  }

  if (Array.isArray(src.reviewTags) && src.reviewTags.length > 0) {
    const applicable = src.reviewTags.filter(
      (r: any) => !r.appliesTo || r.appliesTo === 'CUSTOMER_RATING_COMPANION' || r.appliesTo === 'BOTH',
    );
    const source = applicable.length > 0 ? applicable : src.reviewTags;
    const praiseOpts = toOptionList(
      source.filter((r: any) => String(r.polarity || '').toUpperCase() === 'PRAISE'),
    );
    const concernOpts = toOptionList(
      source.filter((r: any) => String(r.polarity || '').toUpperCase() === 'CONCERN'),
    );
    if (praiseOpts.length > 0) {
      adminValues.reviewTagOptions.praise = praiseOpts;
      adminValues.reviewTags.praise = praiseOpts.map((o) => o.code);
    }
    if (concernOpts.length > 0) {
      adminValues.reviewTagOptions.concern = concernOpts;
      adminValues.reviewTags.concern = concernOpts.map((o) => o.code);
    }
  }

  if (Array.isArray(src.placeTypes) && src.placeTypes.length > 0) {
    const allowed = src.placeTypes
      .filter((p: any) => p.isAllowed !== false)
      .map((p: any) => String(p.typeName || p.code || '').toLowerCase())
      .filter(Boolean);
    const excluded = src.placeTypes
      .filter((p: any) => p.isAllowed === false)
      .map((p: any) => String(p.typeName || p.code || '').toLowerCase())
      .filter(Boolean);
    if (allowed.length > 0) adminValues.venue.allowedPlaceTypes = allowed;
    if (excluded.length > 0) adminValues.venue.excludedPlaceTypes = excluded;
  } else if (Array.isArray(src.venue?.allowedPlaceTypes) && src.venue.allowedPlaceTypes.length > 0) {
    adminValues.venue.allowedPlaceTypes = src.venue.allowedPlaceTypes;
  }

  if (Array.isArray(src.sessionDurations) && src.sessionDurations.length > 0) {
    adminValues.sessionDurationOptions = src.sessionDurations
      .map((d: any, idx: number) =>
        typeof d === 'number'
          ? { id: `dur-${d}`, minutes: d, label: `${Math.round(d / 60)} hr` }
          : {
              id: d.id || `dur-${idx}`,
              minutes: Number(d.minutes) || 60,
              label: extractLabel(d.labelText, extractLabel(d.label, `${Math.round((Number(d.minutes) || 60) / 60)} hr`)),
            },
      )
      .sort((a: any, b: any) => a.minutes - b.minutes);
    adminValues.sessionDurations = adminValues.sessionDurationOptions.map((d) => d.minutes);
  }

  const sysCfg = src.systemConfig || {};
  const walletLimits = src.walletBalanceLimits || sysCfg.walletBalanceLimits;
  if (walletLimits?.nonKycMax) {
    adminValues.walletBalanceLimits.nonKycMax = Number(walletLimits.nonKycMax);
  }
  if (walletLimits && 'kycVerifiedMax' in walletLimits) {
    adminValues.walletBalanceLimits.kycVerifiedMax =
      walletLimits.kycVerifiedMax != null ? Number(walletLimits.kycVerifiedMax) : null;
  }
  if (sysCfg.wallet?.maxWalletBalance) {
    adminValues.wallet.maxWalletBalance = Number(sysCfg.wallet.maxWalletBalance);
  }

  const commission = src.commission || sysCfg.commission;
  if (commission?.minimumWithdrawalAmount != null) {
    adminValues.commission.minimumWithdrawalAmount = Number(commission.minimumWithdrawalAmount);
  }
  if (commission?.minimumPayoutThreshold != null) {
    adminValues.commission.minimumPayoutThreshold = Number(commission.minimumPayoutThreshold);
  }
  if (commission?.serviceFee != null) {
    adminValues.commission.serviceFee = Number(commission.serviceFee);
  }
  if (commission?.platformFeePercentage != null) {
    adminValues.commission.platformFeePercentage = Number(commission.platformFeePercentage);
  }
  if (commission?.taxPercentage != null) {
    adminValues.commission.taxPercentage = Number(commission.taxPercentage);
  }

  const pricing = src.pricing || sysCfg.pricing;
  if (pricing?.cancellationFeePercentage != null) {
    adminValues.pricing.cancellationFeePercentage = Number(pricing.cancellationFeePercentage);
  }
  if (pricing?.flatServiceFeeAmount != null) {
    adminValues.pricing.flatServiceFeeAmount = Number(pricing.flatServiceFeeAmount);
  }

  const serviceHours = src.serviceHours || sysCfg.serviceHours;
  if (serviceHours?.openTime && serviceHours?.closeTime) {
    adminValues.serviceHours = {
      openTime: String(serviceHours.openTime),
      closeTime: String(serviceHours.closeTime),
    };
  } else if (src.defaults?.serviceHoursOpen && src.defaults?.serviceHoursClose) {
    adminValues.serviceHours = {
      openTime: String(src.defaults.serviceHoursOpen),
      closeTime: String(src.defaults.serviceHoursClose),
    };
  }

  const safety = src.safety || sysCfg.safety;
  if (safety?.sosHoldToTriggerSeconds != null) {
    adminValues.safety.sosHoldToTriggerSeconds = Number(safety.sosHoldToTriggerSeconds);
  }

  const bookingCfg = src.booking || sysCfg.booking;
  if (bookingCfg && typeof bookingCfg === 'object') {
    const validDurations = Array.isArray(bookingCfg.durationOptionsHours)
      ? bookingCfg.durationOptionsHours
          .map((n: any) => Number(n))
          .filter((n: number, idx: number, arr: number[]) => Number.isInteger(n) && n >= 1 && n <= 8 && arr.indexOf(n) === idx)
      : [];
    adminValues.booking = {
      timezone:
        typeof bookingCfg.timezone === 'string' && bookingCfg.timezone.trim()
          ? bookingCfg.timezone.trim()
          : adminValues.booking.timezone,
      advanceWindowDays:
        Number.isFinite(Number(bookingCfg.advanceWindowDays)) && Number(bookingCfg.advanceWindowDays) >= 1
          ? Math.round(Number(bookingCfg.advanceWindowDays))
          : adminValues.booking.advanceWindowDays,
      bookNowLeadMinutes:
        Number.isFinite(Number(bookingCfg.bookNowLeadMinutes)) && Number(bookingCfg.bookNowLeadMinutes) >= 15
          ? Math.round(Number(bookingCfg.bookNowLeadMinutes))
          : adminValues.booking.bookNowLeadMinutes,
      bookNowMaxHoursAway:
        Number.isFinite(Number(bookingCfg.bookNowMaxHoursAway)) && Number(bookingCfg.bookNowMaxHoursAway) >= 0.5
          ? Number(bookingCfg.bookNowMaxHoursAway)
          : adminValues.booking.bookNowMaxHoursAway,
      durationOptionsHours:
        validDurations.length > 0 ? validDurations : adminValues.booking.durationOptionsHours,
    };
  }

  const interestLimits = src.customerInterestSelectionLimits || sysCfg.customerInterestSelectionLimits;
  if (interestLimits?.min != null && interestLimits?.max != null) {
    adminValues.customerInterestSelectionLimits = {
      min: Number(interestLimits.min),
      max: Number(interestLimits.max),
    };
  }

  if (Array.isArray(src.specialEvents)) {
    adminValues.specialEvents = src.specialEvents;
  }
  if (Array.isArray(src.publishedPolicies)) {
    adminValues.publishedPolicies = src.publishedPolicies;
  }
  if (src.discoveryUi) {
    adminValues.discoveryUi = src.discoveryUi;
  }
  if (src.legalSettings) {
    adminValues.legalSettings = { ...adminValues.legalSettings, ...src.legalSettings };
  }

  const appCfg = src.appConfig || bundle.appConfig;
  if (appCfg && typeof appCfg === 'object') {
    adminValues.appConfig = {
      maintenanceMode: Boolean(appCfg.maintenanceMode ?? appCfg.isMaintenanceMode ?? false),
      maintenanceMessage: appCfg.maintenanceMessage || adminValues.appConfig.maintenanceMessage,
      forceUpdateIos: Boolean(appCfg.forceUpdateIos ?? false),
      minVersionIos: appCfg.minVersionIos || '1.0.0',
      forceUpdateAndroid: Boolean(appCfg.forceUpdateAndroid ?? appCfg.forceUpdate ?? false),
      minVersionAndroid: appCfg.minVersionAndroid || appCfg.minAppVersion || '1.0.0',
      storeUrlAndroid: appCfg.storeUrlAndroid || adminValues.appConfig.storeUrlAndroid,
      maxDailyBookingsPerUser: Number(appCfg.maxDailyBookingsPerUser ?? 5),
    };
  } else if ('isMaintenanceMode' in bundle || 'forceUpdateAndroid' in bundle || 'maintenanceMode' in bundle || 'minAppVersion' in bundle || 'minVersionAndroid' in bundle) {
    adminValues.appConfig = {
      maintenanceMode: Boolean(bundle.isMaintenanceMode ?? bundle.maintenanceMode ?? false),
      maintenanceMessage: bundle.maintenanceMessage || adminValues.appConfig.maintenanceMessage,
      forceUpdateIos: Boolean(bundle.forceUpdateIos ?? false),
      minVersionIos: bundle.minVersionIos || '1.0.0',
      forceUpdateAndroid: Boolean(bundle.forceUpdateAndroid ?? bundle.forceUpdate ?? false),
      minVersionAndroid: bundle.minVersionAndroid || bundle.minAppVersion || '1.0.0',
      storeUrlAndroid: bundle.storeUrlAndroid || adminValues.appConfig.storeUrlAndroid,
      maxDailyBookingsPerUser: Number(bundle.maxDailyBookingsPerUser ?? 5),
    };
  }
  adminValues.configLoaded = true;

  if (src.cancellationRefundTiers?.tier1 && src.cancellationRefundTiers?.tier2 && src.cancellationRefundTiers?.tier3) {
    adminValues.cancellationRefundTiers = src.cancellationRefundTiers;
  }

  const featureFlags = src.features || bundle.features || sysCfg.features;
  if (featureFlags && typeof featureFlags === 'object') {
    adminValues.features = {
      ...adminValues.features,
      ...featureFlags,
    };
  }

  adminValues.version += 1;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore individual subscriber errors
    }
  });
}
