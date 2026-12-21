import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  StatusBar,
  ActivityIndicator,
  Image,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { discoveryApi } from '../../services/api';
import type { CompanionCard } from '../../services/api/discovery.api';
import { formatReadableSlug, formatReviewHighlightLabel } from '../../utils/companionProfileMapper';
import { extractErrorDetails } from '../../utils/errorHandler';
import { resolveMediaUrl } from '../../utils/chatMedia';
import { CUSTOMER_BASE_URL } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export interface NormalizedSavedProfile {
  id: string;
  name: string;
  age: number | null;
  photoUri: string | null;
  rateLabel: string;
  ratingLabel: string;
  reviewsCount: number;
  locationLabel: string;
  tags: string[];
  unavailable: boolean;
  raw: CompanionCard;
}

export function normalizeSavedProfile(rawInput: any): NormalizedSavedProfile | null {
  if (!rawInput || typeof rawInput !== 'object') return null;
  const item = rawInput.companion && typeof rawInput.companion === 'object' ? rawInput.companion : rawInput;
  const id = String(item.id || rawInput.companionId || '').trim();
  if (!id) return null;

  const unavailable = Boolean(item.unavailable || rawInput.unavailable);
  const rawName =
    (typeof item.displayName === 'string' && item.displayName.trim()) ||
    (typeof item.name === 'string' && item.name.trim()) ||
    (typeof item.name?.text === 'string' && item.name.text.trim()) ||
    (unavailable ? 'Unavailable Companion' : 'Companion');
  const name = String(rawName).trim();
  const ageNum = Number(item.age);
  const age = Number.isFinite(ageNum) && ageNum >= 18 && ageNum <= 100 ? Math.round(ageNum) : null;

  const rawPhoto =
    (typeof item.photoUrl === 'string' && item.photoUrl.trim()) ||
    (typeof item.avatar === 'string' && item.avatar.trim()) ||
    (Array.isArray(item.photos) && typeof item.photos[0] === 'string' && item.photos[0].trim()) ||
    (Array.isArray(item.galleryPhotos) &&
      (typeof item.galleryPhotos[0] === 'string'
        ? item.galleryPhotos[0].trim()
        : typeof item.galleryPhotos[0]?.url === 'string'
          ? item.galleryPhotos[0].url.trim()
          : '')) ||
    null;

  let rateLabel = unavailable ? 'Unavailable' : '—';
  if (!unavailable) {
    if (typeof item.rate === 'string' && item.rate.trim()) {
      rateLabel = item.rate.trim();
    } else if (typeof item.formattedRate === 'string' && item.formattedRate.trim()) {
      rateLabel = item.formattedRate.trim();
    } else {
      const rateNum = Number(item.startingRate ?? item.hourlyRate ?? item.rate?.amount ?? item.rate);
      if (Number.isFinite(rateNum) && rateNum > 0) {
        rateLabel = `₹${Math.round(rateNum).toLocaleString('en-IN')}/hr`;
      }
    }
  }

  const rawReviews = item.reviews;
  const reviewsCount = Number(
    (rawReviews && typeof rawReviews === 'object' && !Array.isArray(rawReviews)
      ? rawReviews.count
      : Array.isArray(rawReviews)
        ? rawReviews.length
        : rawReviews) ??
      item.totalReviews ??
      item.reviewsCount ??
      0,
  ) || 0;
  const ratingNum = Number(
    (rawReviews && typeof rawReviews === 'object' && !Array.isArray(rawReviews)
      ? rawReviews.average
      : undefined) ?? item.rating,
  );
  const ratingLabel =
    reviewsCount > 0 && Number.isFinite(ratingNum) && ratingNum > 0
      ? ratingNum.toFixed(1)
      : 'New';

  const rawLoc =
    (typeof item.city === 'string' && item.city.trim()) ||
    (typeof item.location === 'string' && item.location.trim()) ||
    (typeof item.distance === 'string' && item.distance.trim()) ||
    (Array.isArray(item.serviceAreas) && item.serviceAreas[0]?.city) ||
    '—';

  const tagSource = Array.isArray(item.activities)
    ? item.activities
    : Array.isArray(item.categories)
      ? item.categories
      : Array.isArray(item.services)
        ? item.services
        : [];
  const tags: string[] = [];
  const seenTags = new Set<string>();
  for (const tEntry of tagSource) {
    const rawTag =
      typeof tEntry === 'string'
        ? tEntry
        : String(tEntry?.activity || tEntry?.name || tEntry?.label || tEntry?.category || '').trim();
    if (!rawTag) continue;
    const mapped = formatReviewHighlightLabel(rawTag);
    const pretty = mapped && mapped !== rawTag ? mapped : formatReadableSlug(rawTag);
    if (pretty && !seenTags.has(pretty.toLowerCase())) {
      seenTags.add(pretty.toLowerCase());
      tags.push(pretty);
    }
    if (tags.length >= 3) break;
  }

  return {
    id,
    name,
    age,
    photoUri: resolveMediaUrl(rawPhoto, CUSTOMER_BASE_URL) || null,
    rateLabel,
    ratingLabel,
    reviewsCount,
    locationLabel: String(rawLoc),
    tags,
    unavailable,
    raw: item as CompanionCard,
  };
}

export const SavedProfilesScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('profile.saved');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const [savedProfiles, setSavedProfiles] = useState<NormalizedSavedProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<NormalizedSavedProfile | null>(null);
  const [showSheet, setShowSheet] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [loadedImageIds, setLoadedImageIds] = useState<Record<string, boolean>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadFavorites = useCallback((isPull = false) => {
    let active = true;
    if (!isPull) setIsLoading(true);
    setLoadError(null);
    discoveryApi
      .getFavorites()
      .then((data) => {
        if (!active) return;
        const normalized = (Array.isArray(data) ? data : [])
          .map(normalizeSavedProfile)
          .filter((x): x is NormalizedSavedProfile => Boolean(x));
        setSavedProfiles(normalized);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(extractErrorDetails(err).displayText || 'Could not load saved profiles.');
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      return loadFavorites(false);
    }, [loadFavorites]),
  );

  const handleUnsave = (id: string) => {
    const previous = savedProfiles;
    setSavedProfiles((prev) => prev.filter((p) => p.id !== id));
    setShowSheet(false);
    discoveryApi.removeFavorite(id).catch((err) => {
      setSavedProfiles(previous);
      Alert.alert(
        t('unsaveErrorTitle', 'Action failed'),
        extractErrorDetails(err).displayText ||
          t('unsaveErrorMsg', 'Could not remove saved profile. Please retry.'),
      );
    });
  };

  const openOptions = (profile: NormalizedSavedProfile) => {
    setSelectedProfile(profile);
    setShowSheet(true);
  };

  const renderEmpty = () => {
    if (loadError) {
      return (
        <View style={styles.emptyContainer}>
          <View style={[styles.emptyIconBox, { backgroundColor: 'rgba(239,68,68,0.1)' }]}>
            <Icon name="alert-circle-outline" size={44} color={_tc.error} />
          </View>
          <Text style={styles.emptyTitle}>Could not load saved profiles</Text>
          <Text style={styles.emptySub}>{loadError}</Text>
          <TouchableOpacity
            style={styles.exploreBtn}
            activeOpacity={0.8}
            onPress={() => loadFavorites(false)}
            accessibilityRole="button"
          >
            <Text style={styles.exploreBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconBox}>
          <Icon name="bookmark-outline" size={48} color={_tc.primary} />
        </View>
        <Text style={styles.emptyTitle}>{t('emptyTitle', 'No Saved Profiles')}</Text>
        <Text style={styles.emptySub}>
          {t(
            'emptySub',
            'When you find a companion you like, tap the heart icon to save their profile here.',
          )}
        </Text>
        <TouchableOpacity
          style={styles.exploreBtn}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('DiscoverTab')}
          accessibilityRole="button"
          accessibilityLabel={t('a11yExploreCompanions', 'Explore Companions')}
        >
          <Text style={styles.exploreBtnText}>{t('exploreBtn', 'Explore Companions')}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderItem = ({ item }: { item: NormalizedSavedProfile }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => {
        if (item.unavailable) {
          openOptions(item);
          return;
        }
        navigation.navigate('CompanionProfileScreen', { companionId: item.id });
      }}
      accessibilityRole="button"
      accessibilityLabel={t('a11yGoToCompanionprofile', `Open ${item.name}`)}
    >
      <View style={styles.imagePlaceholder}>
        <Icon name="account" size={40} color="rgba(255,255,255,0.25)" />
        {item.photoUri && !failedImageIds[item.id] ? (
          <Image
            source={{ uri: item.photoUri }}
            onLoad={() => setLoadedImageIds((prev) => ({ ...prev, [item.id]: true }))}
            onError={() => setFailedImageIds((prev) => ({ ...prev, [item.id]: true }))}
            style={{
              width: '100%',
              height: '100%',
              position: 'absolute',
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              opacity: loadedImageIds[item.id] ? 1 : 0,
            }}
            resizeMode="cover"
          />
        ) : null}
        <TouchableOpacity
          style={styles.bookmarkBtn}
          activeOpacity={0.7}
          onPress={() => openOptions(item)}
          accessibilityRole="button"
          accessibilityLabel={t('a11yMoreOptions', 'More options')}
        >
          <Icon name="dots-horizontal" size={20} color={_tc.background} />
        </TouchableOpacity>
      </View>

      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <Text style={styles.name}>
            {item.name}
            {item.age ? `, ${item.age}` : ''}
          </Text>
          <Text style={[styles.rate, item.unavailable && { color: _tc.error }]}>
            {item.rateLabel}
          </Text>
        </View>

        {item.unavailable ? (
          <Text style={styles.unavailableNotice}>
            This profile is currently unavailable. Tap options to remove it from your list.
          </Text>
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={styles.ratingBox}>
                <Icon name="star" size={14} color={_tc.background} />
                <Text style={styles.ratingText}>{item.ratingLabel}</Text>
              </View>
              <Text style={styles.reviewsText}>
                ({item.reviewsCount} {t('reviews.count', 'reviews')})
              </Text>
              <View style={styles.dot} />
              <Icon name="map-marker" size={12} color={_tc.textSecondary} />
              <Text style={styles.locationText} numberOfLines={1}>
                {item.locationLabel}
              </Text>
            </View>

            {item.tags.length > 0 ? (
              <View style={styles.tagsRow}>
                {item.tags.map((tag) => (
                  <View key={`${item.id}-${tag}`} style={styles.tag}>
                    <Text style={styles.tagText}>{tag}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => smartGoBack()}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Saved Profiles')}</Text>
        <View style={styles.backBtn} />
      </View>

      {loadError && savedProfiles.length > 0 ? (
        <TouchableOpacity
          style={styles.inlineErrorBanner}
          onPress={() => loadFavorites(false)}
          accessibilityRole="button"
        >
          <Text style={{ color: _tc.error, fontSize: 12 }}>
            {loadError} Tap to retry.
          </Text>
        </TouchableOpacity>
      ) : null}

      <FlatList
        data={savedProfiles}
        keyExtractor={(item, idx) => item?.id || `saved-${idx}`}
        renderItem={renderItem}
        contentContainerStyle={savedProfiles.length === 0 ? styles.emptyList : styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadFavorites(true);
            }}
            tintColor={_tc.primary}
            colors={[_tc.primary]}
          />
        }
        ListEmptyComponent={
          isLoading ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color={_tc.primary} />
            </View>
          ) : (
            renderEmpty()
          )
        }
      />

      <AppBottomSheet
        visible={showSheet}
        onClose={() => setShowSheet(false)}
        title={t('title.ManageSavedProf', 'Manage Saved Profile')}
      >
        <View style={styles.sheetContent}>
          {!selectedProfile?.unavailable ? (
            <TouchableOpacity
              style={styles.sheetAction}
              activeOpacity={0.7}
              onPress={() => {
                const targetId = selectedProfile?.id;
                setShowSheet(false);
                if (targetId) {
                  navigation.navigate('CompanionProfileScreen', { companionId: targetId });
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={t('a11yViewFullProfile', 'View Full Profile')}
            >
              <View style={styles.sheetIconBox}>
                <Icon name="account-outline" size={20} color={_tc.textPrimary} />
              </View>
              <Text style={styles.sheetActionText}>{t('viewProfile', 'View Full Profile')}</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.sheetAction}
            activeOpacity={0.7}
            onPress={() => {
              if (selectedProfile) handleUnsave(selectedProfile.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('a11yRemoveFromSaved', 'Remove from Saved')}
          >
            <View style={[styles.sheetIconBox, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}>
              <Icon name="bookmark-off-outline" size={20} color={_tc.error} />
            </View>
            <Text style={[styles.sheetActionText, { color: _tc.error }]}>
              {t('removeSaved', 'Remove from Saved')}
            </Text>
          </TouchableOpacity>
        </View>
      </AppBottomSheet>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 60,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          inlineErrorBanner: {
            marginHorizontal: 16,
            marginTop: 12,
            padding: 10,
            borderRadius: 10,
            backgroundColor: 'rgba(239,68,68,0.12)',
            borderWidth: 1,
            borderColor: 'rgba(239,68,68,0.35)',
          },

          listContent: { padding: 16, gap: 16, paddingBottom: 40 },
          emptyList: { flex: 1, justifyContent: 'center', padding: 24 },

          emptyContainer: { alignItems: 'center', justifyContent: 'center' },
          emptyIconBox: {
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 24,
          },
          emptyTitle: { fontSize: 20, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 12 },
          emptySub: {
            fontSize: 14,
            color: _tc.textSecondary,
            textAlign: 'center',
            lineHeight: 22,
            marginBottom: 32,
          },
          exploreBtn: {
            backgroundColor: _tc.primary,
            paddingHorizontal: 24,
            paddingVertical: 14,
            borderRadius: 20,
            shadowColor: _tc.primary,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
            elevation: 5,
          },
          exploreBtnText: { color: _tc.background, fontSize: 15, fontWeight: 'bold' },

          card: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: _tc.border,
          },
          imagePlaceholder: {
            height: 160,
            backgroundColor: '#1A1D2D',
            justifyContent: 'center',
            alignItems: 'center',
            position: 'relative',
          },
          bookmarkBtn: {
            position: 'absolute',
            top: 12,
            right: 12,
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: 'rgba(255,255,255,0.9)',
            justifyContent: 'center',
            alignItems: 'center',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.2,
            shadowRadius: 4,
            elevation: 3,
          },

          cardContent: { padding: 16 },
          cardHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 8,
          },
          name: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          rate: { fontSize: 16, fontWeight: 'bold', color: _tc.primary },
          unavailableNotice: {
            fontSize: 13,
            color: _tc.textSecondary,
            lineHeight: 18,
          },

          statsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
          ratingBox: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: _tc.primary,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 6,
            marginRight: 6,
          },
          ratingText: { fontSize: 12, fontWeight: 'bold', color: _tc.background, marginLeft: 2 },
          reviewsText: { fontSize: 12, color: _tc.textSecondary, marginRight: 8 },
          dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: _tc.textSecondary, marginRight: 8 },
          locationText: { fontSize: 12, color: _tc.textSecondary, flex: 1, marginLeft: 4 },

          tagsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
          tag: {
            backgroundColor: _tc.subtleTint,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          tagText: { fontSize: 11, color: _tc.textSecondary },

          sheetContent: { padding: 16, paddingBottom: 24, gap: 12 },
          sheetAction: {
            flexDirection: 'row',
            alignItems: 'center',
            padding: 16,
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          sheetIconBox: {
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: _tc.subtleTint,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 16,
          },
          sheetActionText: { fontSize: 15, fontWeight: '600', color: _tc.textPrimary },
        });
