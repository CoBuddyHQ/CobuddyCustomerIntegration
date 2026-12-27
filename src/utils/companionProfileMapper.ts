import type { ActivityCategory } from '../config/adminValues';
import type { CompanionDetail, CompanionServiceRate } from '../services/api/discovery.api';
import { ENV } from '../config/env';
import { resolveCompanionMediaUrl } from './chatMedia';

export interface NormalizedCompanionReviewItem {
  id: string;
  author: string;
  date: string;
  activity: string;
  text: string;
  rating?: number;
  highlights: string[];
}

export interface NormalizedCompanionProfile {
  id: string;
  name: string;
  age: number | null;
  tagline: string | null;
  location: string | null;
  city: string | null;
  distance: string | null;
  pronouns: string | null;
  bio: string | null;
  isOnline: boolean;
  isAvailable: boolean;
  isBookable: boolean;
  isBookNowAvailable: boolean;
  acceptsScheduled: boolean;
  unavailableReason: string | null;
  lastActive: string | null;
  responseRate: number | null;
  responseTime: string | null;
  completedSessions: number;
  trustScore: number | null;
  photos: string[];
  languages: string[];
  personality: string[];
  hobbies: string[];
  serviceAreas: string[];
  serviceCities: string[];
  services: CompanionServiceRate[];
  hasBookableRates: boolean;
  hasCategories: boolean;
  startingRate: number | null;
  rawHourlyRate: number | null;
  sessionDuration: number | null;
  travelPreference: string | null;
  scheduleSummary: string | null;
  weeklySchedule: Array<{ day: string; active: boolean; times: string }>;
  vacationMode: { enabled: boolean; awayFrom?: string | null; returnOn?: string | null };
  schedulePublished: boolean;
  rules: string[];
  cancellationPolicy: string | null;
  memberSince: string | null;
  verifications: Array<{ label: string; icon: string; color: string }>;
  reviews: {
    average: number;
    count: number;
    categories: { punctuality?: number; communication?: number; behavior?: number } | null;
    items: NormalizedCompanionReviewItem[];
  };
}

const CATEGORY_CATALOG: Record<
  string,
  { label: string; icon: string; activityId: string; multiplier: number; matchTerms: string[] }
> = {
  cafe_conversation: {
    label: 'Cafe & Conversation',
    icon: 'coffee-outline',
    activityId: 'INT-3',
    multiplier: 1.0,
    matchTerms: ['cafe', 'coffee', 'conversation'],
  },
  city_walk: {
    label: 'City Walk & Sightseeing',
    icon: 'map-marker-path',
    activityId: 'INT-7',
    multiplier: 1.2,
    matchTerms: ['city walk', 'sightseeing', 'walk'],
  },
  art_culture: {
    label: 'Art & Culture',
    icon: 'palette',
    activityId: 'INT-9',
    multiplier: 1.2,
    matchTerms: ['art', 'museum', 'gallery'],
  },
  food_experience: {
    label: 'Food & Dining',
    icon: 'silverware-fork-knife',
    activityId: 'INT-1',
    multiplier: 1.0,
    matchTerms: ['food', 'dining', 'cuisine'],
  },
  shopping_assistance: {
    label: 'Shopping & Style',
    icon: 'shopping-outline',
    activityId: 'shopping_assistance',
    multiplier: 1.0,
    matchTerms: ['shopping', 'style'],
  },
  events: {
    label: 'Concerts & Events',
    icon: 'ticket-confirmation-outline',
    activityId: 'INT-5',
    multiplier: 1.5,
    matchTerms: ['concert', 'clubbing', 'gaming', 'event', 'karaoke'],
  },
  business_networking: {
    label: 'Business Networking',
    icon: 'briefcase-outline',
    activityId: 'business_networking',
    multiplier: 1.2,
    matchTerms: ['business', 'network'],
  },
  bookstore: {
    label: 'Bookstores & Co-Study',
    icon: 'book-open-variant',
    activityId: 'bookstore',
    multiplier: 1.0,
    matchTerms: ['book', 'study'],
  },
  wellness_walk: {
    label: 'Parks & Wellness Walk',
    icon: 'walk',
    activityId: 'INT-6',
    multiplier: 1.0,
    matchTerms: ['park', 'hiking', 'wellness', 'fitness'],
  },
  movies: {
    label: 'Movies & Cinema',
    icon: 'popcorn',
    activityId: 'INT-4',
    multiplier: 1.0,
    matchTerms: ['movie', 'cinema'],
  },
};

const REVIEW_HIGHLIGHT_LABELS: Record<string, string> = {
  punctual: 'Punctual',
  late: 'Arrived Late',
  rude_unprofessional: 'Unprofessional',
  made_uncomfortable: 'Made Uncomfortable',
  respectful: 'Respectful',
  good_communicator: 'Good Communicator',
  fun: 'Fun Company',
  no_show_risk: 'No-Show Concern',
  great_listener: 'Great Listener',
  dressed_well: 'Dressed Well',
  safe_comforting: 'Safe & Comforting',
  catfished_fake_profile: 'Different From Profile',
  boring: 'Low Engagement',
  great_conversation: 'Great Conversation',
  polite_respectful: 'Polite & Respectful',
  good_buildin: 'Good Rapport',
  good_building: 'Good Rapport',
};

export function formatReadableSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function sanitizeReviewerLabel(raw: unknown): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Verified customer';
  const lower = clean.toLowerCase();
  if (lower === 'customer' || lower === 'user' || lower === 'member') {
    return 'Verified customer';
  }
  if (/^\+?\d[\d\s-]{6,}$/.test(clean) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(clean)) {
    return 'Verified customer';
  }
  return clean;
}

export function formatReviewHighlightLabel(
  raw: unknown,
  reviewTagOptions?: { praise?: Array<{ id?: string; code?: string; label?: string }>; concern?: Array<{ id?: string; code?: string; label?: string }> },
): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(clean)) return '';
  const key = clean.toLowerCase().replace(/[\s-]+/g, '_');

  const optionList = [
    ...(reviewTagOptions?.praise || []),
    ...(reviewTagOptions?.concern || []),
  ];
  const matched = optionList.find(
    (opt) =>
      String(opt?.code || '').trim().toLowerCase().replace(/[\s-]+/g, '_') === key ||
      String(opt?.id || '').trim().toLowerCase().replace(/[\s-]+/g, '_') === key,
  );
  if (matched?.label && !/^[A-Z0-9_]+$/.test(matched.label)) {
    return matched.label.trim();
  }
  if (REVIEW_HIGHLIGHT_LABELS[key]) {
    return REVIEW_HIGHLIGHT_LABELS[key];
  }
  if (clean.includes('_') || /^[A-Z0-9_]+$/.test(clean)) {
    return formatReadableSlug(clean.toLowerCase());
  }
  return clean;
}

function parsePriceNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val);
  if (typeof val === 'string') {
    const cleaned = Number(val.replace(/[^\d.]/g, ''));
    if (Number.isFinite(cleaned) && cleaned > 0) return Math.round(cleaned);
  }
  return null;
}

export function buildCompanionServices(
  raw: CompanionDetail,
  activityCategories: ActivityCategory[] = [],
): CompanionServiceRate[] {
  const durationMinutes =
    typeof raw.sessionDuration === 'number' && raw.sessionDuration > 0 ? raw.sessionDuration : 60;

  // 1. Prefer explicit structured pricing/services array returned by updated backend
  const backendList =
    Array.isArray(raw.services) && raw.services.length > 0
      ? raw.services
      : Array.isArray(raw.pricing) && raw.pricing.length > 0
        ? raw.pricing
        : [];

  if (backendList.length > 0) {
    const mapped: CompanionServiceRate[] = [];
    for (const item of backendList) {
      const rate = parsePriceNumber((item as any).hourlyRate ?? item.price);
      const activityName = String(item.activity || (item as any).name || '').trim();
      if (!rate || !activityName || activityName.toLowerCase() === 'experience') continue;
      mapped.push({
        id: String(item.id || item.activityId || activityName),
        category: item.category,
        activityId: String(item.activityId || item.id || item.category || activityName),
        activity: activityName,
        name: activityName,
        icon: String(item.icon || 'star-outline'),
        hourlyRate: rate,
        multiplier: typeof (item as any).multiplier === 'number' ? (item as any).multiplier : 1,
        price: `₹${rate.toLocaleString('en-IN')}/hr`,
        unit: 'hr',
        durationMinutes: item.durationMinutes || durationMinutes,
      });
    }
    if (mapped.length > 0) return mapped;
  }

  // 2. Map real categories + positive DB hourlyRate (for pre-deploy Azure shape) without inventing 'Experience' or '750'
  const baseRate = parsePriceNumber(raw.hourlyRate ?? raw.rate);
  const categories = Array.isArray(raw.categories)
    ? raw.categories.map((c) => String(c || '').trim()).filter(Boolean)
    : [];
  if (!baseRate || categories.length === 0) {
    return [];
  }

  const services: CompanionServiceRate[] = [];
  const seenActivityIds = new Set<string>();

  for (const catKey of categories) {
    const meta = CATEGORY_CATALOG[catKey];
    const matchedAdmin = meta && activityCategories.length > 0
      ? activityCategories.find((ac) => {
          const lbl = `${ac.label || ''} ${ac.title || ''}`.toLowerCase();
          return meta.matchTerms.some((term) => lbl.includes(term));
        })
      : undefined;

    const activityId = matchedAdmin?.id || meta?.activityId || catKey;
    if (seenActivityIds.has(activityId)) continue;
    seenActivityIds.add(activityId);

    const multiplier = matchedAdmin?.multiplier ?? meta?.multiplier ?? 1;
    const rate = Math.round(baseRate * multiplier);
    const label = matchedAdmin?.label || matchedAdmin?.title || meta?.label || formatReadableSlug(catKey);

    services.push({
      id: activityId,
      category: catKey,
      activityId,
      activity: label,
      name: label,
      icon: matchedAdmin?.icon || meta?.icon || 'star-outline',
      hourlyRate: rate,
      multiplier,
      price: `₹${rate.toLocaleString('en-IN')}/hr`,
      unit: 'hr',
      durationMinutes,
    });
  }

  return services;
}

export function buildNormalizedCompanionProfile(
  raw: CompanionDetail,
  activityCategories: ActivityCategory[] = [],
  reviewTagOptions?: { praise?: Array<{ id?: string; code?: string; label?: string }>; concern?: Array<{ id?: string; code?: string; label?: string }> },
): NormalizedCompanionProfile {
  const name = String(raw.name || raw.displayName || '').trim() || 'Verified Companion';
  const rawAge = Number((raw as any).age);
  const age = Number.isFinite(rawAge) && rawAge >= 18 && rawAge <= 100 ? rawAge : null;

  const photoCandidates = [
    raw.photoUrl,
    ...(Array.isArray(raw.photos) ? raw.photos : []),
    ...(Array.isArray(raw.galleryPhotos) ? raw.galleryPhotos : []),
  ];
  const seenUrls = new Set<string>();
  const photos: string[] = [];
  for (const candidate of photoCandidates) {
    const rawUrl = typeof candidate === 'string' ? candidate.trim() : String((candidate as any)?.url || '').trim();
    const url = resolveCompanionMediaUrl(rawUrl) || rawUrl;
    if (url && !seenUrls.has(url)) {
      seenUrls.add(url);
      photos.push(url);
    }
  }

  const languages = (raw.languages || [])
    .map((l: any) => (typeof l === 'string' ? l.trim() : String(l?.language || '').trim()))
    .filter(Boolean);
  const personality = (raw.personality || [])
    .map((p: any) => (typeof p === 'string' ? p.trim() : String(p?.name || p?.label || '').trim()))
    .filter(Boolean);
  const hobbies = (raw.hobbies || [])
    .map((h: any) => (typeof h === 'string' ? h.trim() : String(h?.name || h?.label || '').trim()))
    .filter(Boolean);
  const serviceAreas = Array.isArray(raw.serviceAreas)
    ? [...new Set(raw.serviceAreas.map((sa) => String(sa?.area || '').trim()).filter(Boolean))]
    : [];

  const services = buildCompanionServices(raw, activityCategories);
  const rawHourlyRate = parsePriceNumber(raw.hourlyRate ?? raw.rate);
  const startingRate =
    services.length > 0
      ? Math.min(...services.map((s) => s.hourlyRate))
      : raw.startingRate && raw.startingRate > 0
        ? Math.round(raw.startingRate)
        : null;
  const hasBookableRates = services.length > 0 && startingRate !== null && startingRate > 0;

  const weeklySchedule = Array.isArray(raw.availability?.weeklySchedule)
    ? raw.availability!.weeklySchedule!
    : Array.isArray(raw.availabilitySlots)
      ? raw.availabilitySlots
      : [];
  const activeDays = weeklySchedule.filter((d) => d.active && d.times);
  const vacationMode = raw.availability?.vacationMode?.enabled
    ? {
        enabled: true,
        awayFrom: raw.availability.vacationMode.awayFrom || null,
        returnOn: raw.availability.vacationMode.returnOn || null,
      }
    : { enabled: false };
  const schedulePublished = Boolean(
    raw.availability?.schedulePublished || weeklySchedule.length > 0 || (raw.schedule && String(raw.schedule).trim()),
  );

  let scheduleSummary: string | null =
    raw.schedule && String(raw.schedule).trim() ? String(raw.schedule).trim() : null;
  if (!scheduleSummary && vacationMode.enabled) {
    scheduleSummary = vacationMode.returnOn
      ? `On vacation until ${vacationMode.returnOn}`
      : 'Currently on vacation';
  }
  if (!scheduleSummary && activeDays.length > 0) {
    scheduleSummary = activeDays.map((d) => `${d.day}: ${d.times}`).join(' • ');
  }

  let travelPreference: string | null =
    raw.travelPreference && String(raw.travelPreference).trim()
      ? String(raw.travelPreference).trim()
      : null;
  if (!travelPreference && serviceAreas.length > 0) {
    const preview = serviceAreas.slice(0, 4).join(', ');
    travelPreference =
      serviceAreas.length > 4
        ? `Service areas: ${preview} +${serviceAreas.length - 4} more`
        : `Service areas: ${preview}`;
  }

  const rawRules = Array.isArray(raw.rules) ? raw.rules.map((r) => String(r || '').trim()).filter(Boolean) : [];
  const rules = [...rawRules];
  if (
    rules.length === 0 &&
    typeof raw.sessionDuration === 'number' &&
    raw.sessionDuration > 0
  ) {
    rules.push(`Standard session length: ${raw.sessionDuration} minutes`);
  }

  const verifications = Array.isArray(raw.verifications)
    ? raw.verifications
    : raw.verificationStatus === 'approved'
      ? [
          { label: 'ID Verified', icon: 'badge-account-horizontal-outline', color: '#10B981' },
          { label: 'Phone Verified', icon: 'phone-check-outline', color: '#10B981' },
        ]
      : [];

  const reviewCount = Number(raw.reviews?.count ?? raw.totalReviews ?? 0) || 0;
  const reviewAverage =
    reviewCount > 0
      ? Number(((raw.reviews?.average && raw.reviews.average > 0 ? raw.reviews.average : raw.rating) || 0).toFixed(1))
      : 0;
  const reviewItems: NormalizedCompanionReviewItem[] = Array.isArray(raw.reviews?.items)
    ? raw.reviews!.items!.map((item) => ({
        id: String(item.id),
        author: sanitizeReviewerLabel(item.author),
        date: String(item.date || ''),
        activity: formatReadableSlug(String(item.activity || '')),
        text: String(item.text || '').trim(),
        rating: typeof item.rating === 'number' ? item.rating : undefined,
        highlights: Array.isArray(item.highlights)
          ? Array.from(
              new Set(
                item.highlights
                  .map((h) => formatReviewHighlightLabel(h, reviewTagOptions))
                  .filter(Boolean),
              ),
            )
          : [],
      }))
    : [];

  const trustNum = Number((raw as any).trustScore);
  const trustScore = Number.isFinite(trustNum) && trustNum > 0 ? Math.round(trustNum) : null;

  const responseRateNum = Number(raw.responseRate);
  const responseRate =
    Number.isFinite(responseRateNum) && responseRateNum > 0 ? Math.round(responseRateNum) : null;

  const onlineNow = Boolean(raw.isOnline || raw.isAvailable);
  const acceptsScheduled = Boolean((raw as any).acceptsScheduled);
  const isBookNowAvailable =
    (raw as any).isBookNowAvailable !== undefined
      ? Boolean((raw as any).isBookNowAvailable)
      : onlineNow;
  const isBookable =
    (raw as any).isBookable !== undefined
      ? Boolean((raw as any).isBookable)
      : (onlineNow || acceptsScheduled) && !vacationMode.enabled;
  const unavailableReason =
    typeof (raw as any).unavailableReason === 'string' && (raw as any).unavailableReason
      ? String((raw as any).unavailableReason)
      : !isBookable
        ? vacationMode.enabled
          ? 'vacation_mode'
          : 'offline'
        : null;

  return {
    id: String(raw.id || ''),
    name,
    age,
    tagline: raw.tagline ? String(raw.tagline).trim() : null,
    location: raw.location ? String(raw.location).trim() : raw.city ? String(raw.city).trim() : null,
    city: raw.city ? String(raw.city).trim() : null,
    distance: raw.distance ? String(raw.distance).trim() : null,
    pronouns: raw.pronouns ? String(raw.pronouns).trim() : null,
    bio: raw.bio ? String(raw.bio).trim() : null,
    isOnline: onlineNow,
    isAvailable: Boolean(raw.isAvailable),
    isBookable,
    isBookNowAvailable,
    acceptsScheduled,
    unavailableReason,
    lastActive: raw.lastActive
      ? String(raw.lastActive).trim()
      : onlineNow
        ? 'Online'
        : null,
    responseRate,
    responseTime: raw.responseTime ? String(raw.responseTime).trim() : null,
    completedSessions: Number(raw.completedSessions ?? raw.totalSessions ?? 0) || 0,
    trustScore,
    photos,
    languages,
    personality,
    hobbies,
    serviceAreas,
    serviceCities: Array.isArray(raw.serviceAreas)
      ? [...new Set(raw.serviceAreas.map((area) => String(area?.city || '').trim()).filter(Boolean))]
      : [],
    services,
    hasBookableRates,
    hasCategories: Array.isArray(raw.categories) && raw.categories.length > 0,
    startingRate,
    rawHourlyRate,
    sessionDuration: typeof raw.sessionDuration === 'number' && raw.sessionDuration > 0 ? raw.sessionDuration : null,
    travelPreference,
    scheduleSummary,
    weeklySchedule,
    vacationMode,
    schedulePublished,
    rules,
    cancellationPolicy: raw.cancellationPolicy ? String(raw.cancellationPolicy).trim() : null,
    memberSince: raw.memberSince ? String(raw.memberSince).trim() : null,
    verifications,
    reviews: {
      average: reviewAverage,
      count: reviewCount,
      categories: reviewCount > 0 ? raw.reviews?.categories ?? null : null,
      items: reviewItems,
    },
  };
}
