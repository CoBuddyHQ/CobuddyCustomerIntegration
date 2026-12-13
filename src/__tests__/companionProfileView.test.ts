import { buildNormalizedCompanionProfile } from '../utils/companionProfileMapper';
import type { CompanionDetail } from '../services/api/discovery.api';

describe('CompanionProfile mapper & View Profile data integrity', () => {
  const sampleAdminCategories = [
    { id: 'INT-2', label: 'Museums', type: 'ACTIVITY', icon: 'bank', multiplier: 1.2 },
    { id: 'INT-4', label: 'Movies', type: 'ACTIVITY', icon: 'popcorn', multiplier: 1.0 },
    { id: 'INT-5', label: 'Concerts', type: 'ACTIVITY', icon: 'ticket-confirmation', multiplier: 1.5 },
    { id: 'INT-9', label: 'Art Galleries', type: 'ACTIVITY', icon: 'palette', multiplier: 1.2 },
  ];

  it('replaces legacy Experience / 750 fallbacks with real categories and DB rate for QA Buddy shape', () => {
    const qaBuddyRaw: CompanionDetail = {
      id: 'cmxj4vbdr000101o7nls210zt',
      displayName: 'QA Buddy',
      name: 'QA Buddy',
      tagline: 'Friendly local companion',
      bio: 'Verified QA companion available for coffee chats, city tours, and events in Mumbai.',
      city: 'Avinash shukla',
      hourlyRate: 600,
      sessionDuration: 60,
      rating: 4.7,
      totalReviews: 3,
      totalSessions: 3,
      isAvailable: true,
      isOnline: true,
      categories: ['events', 'bookstore'] as any,
      serviceAreas: [{ id: 'sa-1', area: 'Bandra', city: 'Avinash shukla' }],
      languages: [{ language: 'Hindi', proficiency: 'fluent' }, { language: 'English', proficiency: 'fluent' }],
      availabilitySlots: [],
      reviews: {
        average: 4.7,
        count: 3,
        categories: null,
        items: [
          { id: 'rev-1', author: 'A.S.', date: '12 Dec 2026', activity: 'art_culture', text: '', rating: 5, highlights: ['dressed_well'] },
        ],
      },
    };

    const profile = buildNormalizedCompanionProfile(qaBuddyRaw, sampleAdminCategories as any);
    expect(profile.name).toBe('QA Buddy');
    expect(profile.hasBookableRates).toBe(true);
    expect(profile.startingRate).toBe(600);
    expect(profile.services.some((s) => s.activity === 'Experience')).toBe(false);
    expect(profile.services.map((s) => s.hourlyRate)).toEqual(expect.arrayContaining([900, 600]));
    expect(profile.scheduleSummary).toBeNull();
    expect(profile.travelPreference).toContain('Bandra');
    expect(profile.responseTime).toBeNull();
    expect(profile.reviews.items[0].highlights).toEqual(['Dressed Well']);
  });

  it('strips fabricated 5.0 zero-review rating and guessed 95 trust score for Shyam shape', () => {
    const shyamRaw: CompanionDetail = {
      id: 'cmxkh5a4e000e01ljwd4yrahj',
      displayName: 'Shyam',
      name: 'Shyam',
      city: 'Delhi',
      hourlyRate: 799,
      sessionDuration: 90,
      rating: 0,
      trustScore: 0,
      totalReviews: 0,
      totalSessions: 1,
      isAvailable: true,
      isOnline: true,
      categories: ['art_culture', 'shopping_assistance', 'movies'] as any,
      availabilitySlots: [
        { day: 'Sat', active: true, times: '09:00 AM - 06:00 PM' },
        { day: 'Thu', active: false, times: '10:00 AM - 06:00 PM' },
      ],
      reviews: {
        average: 5,
        count: 0,
        categories: { punctuality: 5, communication: 5, behavior: 4.9 },
        items: [],
      },
    };

    const profile = buildNormalizedCompanionProfile(shyamRaw, sampleAdminCategories as any);
    expect(profile.reviews.count).toBe(0);
    expect(profile.reviews.average).toBe(0);
    expect(profile.reviews.categories).toBeNull();
    expect(profile.trustScore).toBeNull();
    expect(profile.scheduleSummary).toBe('Sat: 09:00 AM - 06:00 PM');
    expect(profile.hasBookableRates).toBe(true);
    expect(profile.startingRate).toBe(799);
    expect(profile.verifications).toEqual([]);
  });

  it('disables bookable pricing and omits fake rows for incomplete companion data', () => {
    const incomplete: CompanionDetail = {
      id: 'incomplete-1',
      displayName: 'Incomplete Companion',
      hourlyRate: null,
      categories: [],
      availabilitySlots: [],
      bio: null,
      city: null,
    };

    const profile = buildNormalizedCompanionProfile(incomplete, sampleAdminCategories as any);
    expect(profile.hasBookableRates).toBe(false);
    expect(profile.startingRate).toBeNull();
    expect(profile.services).toEqual([]);
    expect(profile.scheduleSummary).toBeNull();
    expect(profile.travelPreference).toBeNull();
    expect(profile.bio).toBeNull();
    expect(profile.rules).toEqual([]);
  });
});
