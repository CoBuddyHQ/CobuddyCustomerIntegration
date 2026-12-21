import React from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";
import { resolveCompanionMediaUrl } from '../../utils/chatMedia';

export interface CompanionCardProps {
  id: string;
  name?: string;
  displayName?: string | null;
  initials?: string;
  photoUrl?: string | null;
  avatar?: string | null;
  galleryPhotos?: Array<{ url?: string | null } | string>;
  title?: string;
  tagline?: string | null;
  activities?: string[];
  categories?: string[];
  trustScore?: number;
  rating?: number;
  reviews?: number | { count?: number; average?: number };
  reviewsCount?: number;
  totalReviews?: number;
  sessions?: number;
  sessionsCount?: number;
  totalSessions?: number;
  rate?: string;
  hourlyRate?: number | null;
  distance?: string;
  isOnline?: boolean;
  isAvailable?: boolean;
  city?: string | null;
  onPress: (id: string) => void;
}

const SLUG_LABELS: Record<string, string> = {
  cafe_conversation: 'Cafe & Conversation',
  city_walk: 'City Walk',
  art_culture: 'Art & Culture',
  food_experience: 'Food & Dining',
  shopping_assistance: 'Shopping',
  events: 'Events',
  business_networking: 'Networking',
  bookstore: 'Bookstore',
  wellness_walk: 'Wellness Walk',
  movies: 'Movies',
};

function formatTag(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[-\s]+/g, '_');
  return SLUG_LABELS[key] || raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const CompanionCard: React.FC<CompanionCardProps> = React.memo(({
  id,
  name,
  displayName,
  initials,
  photoUrl,
  avatar,
  galleryPhotos,
  title,
  tagline,
  activities = [],
  categories = [],
  trustScore,
  rating,
  reviews,
  reviewsCount,
  totalReviews,
  sessions,
  sessionsCount,
  totalSessions,
  rate,
  hourlyRate,
  distance,
  isOnline = false,
  isAvailable = false,
  city,
  onPress,
}: CompanionCardProps) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('common');
  const [failedUrls, setFailedUrls] = React.useState<Record<string, boolean>>({});
  const [loadedUrls, setLoadedUrls] = React.useState<Record<string, boolean>>({});
  const displayTitleName = name || displayName || 'Companion';
  const displayInitials = initials || displayTitleName.charAt(0).toUpperCase() || 'C';
  const photoCandidates = React.useMemo(() => {
    const urls: string[] = [];
    const seen = new Set<string>();
    const raw = [
      photoUrl,
      avatar,
      ...(Array.isArray(galleryPhotos) ? galleryPhotos : []),
    ];
    for (const item of raw) {
      const rawU = typeof item === 'string' ? item.trim() : String(item?.url || '').trim();
      const u = resolveCompanionMediaUrl(rawU) || rawU;
      if (u && !seen.has(u)) {
        seen.add(u);
        urls.push(u);
      }
    }
    return urls;
  }, [photoUrl, avatar, galleryPhotos]);
  const resolvedPhoto = photoCandidates.find((u) => !failedUrls[u]);
  React.useEffect(() => {
    setFailedUrls({});
    setLoadedUrls({});
  }, [id]);
  const resolvedTitle = title || tagline || city || 'Verified Companion';
  const computedReviews = typeof reviews === 'object'
    ? (reviews as any)?.count ?? 0
    : (reviews ?? reviewsCount ?? totalReviews ?? 0);
  const computedSessions = sessions ?? sessionsCount ?? totalSessions ?? 0;
  const computedTrust = typeof trustScore === 'number' && trustScore > 0 ? Math.round(trustScore) : null;
  const computedRating = typeof rating === 'number' && computedReviews > 0 ? rating : 0;
  const resolvedRate = rate || (typeof hourlyRate === 'number' && hourlyRate > 0 ? `₹${Math.round(hourlyRate).toLocaleString('en-IN')} /hr` : 'Rate TBD');
  const resolvedChips = (activities.length > 0 ? activities : categories.slice(0, 3)).map(formatTag);
  const onlineNow = Boolean(isOnline || isAvailable);

  return (
    <View style={styles.cardContainer}>
      
      {/* Top Section */}
      <View style={styles.topSection}>
        
        {/* Avatar */}
        <View style={styles.avatarContainer}>
          <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarInitials}>{displayInitials}</Text>
            {resolvedPhoto ? (
              <Image
                source={{ uri: resolvedPhoto }}
                onLoad={() =>
                  setLoadedUrls((prev) => (prev[resolvedPhoto] ? prev : { ...prev, [resolvedPhoto]: true }))
                }
                onError={() =>
                  setFailedUrls((prev) => (prev[resolvedPhoto] ? prev : { ...prev, [resolvedPhoto]: true }))
                }
                style={[
                  styles.avatarImageOverlay,
                  loadedUrls[resolvedPhoto] ? styles.avatarImageVisible : styles.avatarImageHidden,
                ]}
              />
            ) : null}
          </View>
        </View>

        {/* Info Column */}
        <View style={styles.infoCol}>
          
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>{displayTitleName}</Text>
            {computedTrust !== null && (
              <View style={styles.trustBadge}>
                <Icon name="shield-check" size={12} color={_tc.textPrimary} />
                <Text style={styles.trustScore}>{computedTrust}</Text>
              </View>
            )}
            {onlineNow && <View style={styles.onlineDot} />}
          </View>

          <Text style={styles.title} numberOfLines={1}>{resolvedTitle}</Text>

          <View style={styles.statsRow}>
            <Icon name="star" size={14} color={_tc.primary} />
            <Text style={styles.statsText}>
              {computedRating > 0 ? computedRating.toFixed(1).replace(/\.0$/, '') : 'New'}{' '}
              <Text style={styles.statsMuted}>
                {t('companionCard.statsMuted', '• {{reviews}} reviews • {{sessions}} sessions', { reviews: computedReviews, sessions: computedSessions })}
              </Text>
            </Text>
          </View>
          
          {distance ? (
            <View style={[styles.statsRow, { marginTop: 4 }]}>
              <Icon name="map-marker-outline" size={14} color={_tc.textSecondary} />
              <Text style={styles.statsMuted}>{distance}</Text>
            </View>
          ) : null}
          
        </View>
      </View>

      {/* Chips Section */}
      {resolvedChips.length > 0 && (
        <View style={styles.chipsRow}>
          {resolvedChips.map((act, idx) => (
            <View key={idx} style={styles.chip}>
              <Text style={styles.chipText}>{act}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Bottom Action Section */}
      <View style={styles.bottomRow}>
        <Text style={styles.rateLabel}>{t('companionCard.fromRate', 'From ')}<Text style={styles.rateValue}>{resolvedRate}</Text></Text>
        
        <TouchableOpacity
          style={styles.actionBtn}
          activeOpacity={0.8}
          onPress={() => onPress(id)}
          accessibilityRole="button"
          accessibilityLabel={`${t('companionCard.viewProfile', 'View Profile')} for ${displayTitleName}`}
        >
          <Text style={styles.actionBtnText}>{t('companionCard.viewProfile', 'View Profile')}</Text>
          <Icon name="arrow-right" size={16} color={_tc.background} />
        </TouchableOpacity>
      </View>

    </View>
  );
});

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          cardContainer: {
            backgroundColor: _tc.surface,
            borderRadius: 16,
            padding: 16,
            marginBottom: 16,
            borderWidth: 1,
            borderColor: _tc.hairline,
          },
          topSection: {
            flexDirection: 'row',
            marginBottom: 16,
          },
          avatarContainer: {
            marginRight: 16,
          },
          avatarImageOverlay: {
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            borderRadius: 30,
          },
          avatarImageVisible: {
            opacity: 1,
            backgroundColor: _tc.background,
          },
          avatarImageHidden: {
            opacity: 0,
          },
          avatarPlaceholder: {
            width: 64,
            height: 64,
            borderRadius: 32,
            borderWidth: 2,
            borderColor: _tc.primary,
            backgroundColor: _tc.background,
            justifyContent: 'center',
            alignItems: 'center',
            overflow: 'hidden',
          },
          avatarInitials: {
            fontSize: 24,
            color: _tc.primary,
            fontWeight: 'bold',
          },
          infoCol: {
            flex: 1,
            justifyContent: 'center',
          },
          nameRow: {
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 4,
          },
          name: {
            fontSize: 18,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            flex: 1,
            marginRight: 8,
          },
          trustBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(212, 175, 55, 0.15)',
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 12,
            gap: 4,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.3)',
          },
          trustScore: {
            fontSize: 12,
            fontWeight: 'bold',
            color: _tc.primary,
          },
          onlineDot: {
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: _tc.success,
            marginLeft: 8,
          },
          title: {
            fontSize: 13,
            color: _tc.textSecondary,
            marginBottom: 6,
          },
          statsRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          },
          statsText: {
            fontSize: 13,
            color: _tc.textPrimary,
            fontWeight: 'bold',
          },
          statsMuted: {
            color: _tc.textSecondary,
            fontWeight: 'normal',
          },
          chipsRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 20,
          },
          chip: {
            backgroundColor: _tc.subtleTint,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: _tc.hairline,
          },
          chipText: {
            fontSize: 12,
            color: _tc.textSecondary,
          },
          bottomRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          },
          rateLabel: {
            flex: 1,
            flexShrink: 1,
            fontSize: 13,
            color: _tc.textSecondary,
          },
          rateValue: {
            fontSize: 18,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          actionBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            flexShrink: 0,
            backgroundColor: _tc.primary,
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 12,
            gap: 6,
          },
          actionBtnText: {
            fontSize: 14,
            fontWeight: 'bold',
            color: _tc.background,
          },
        });
