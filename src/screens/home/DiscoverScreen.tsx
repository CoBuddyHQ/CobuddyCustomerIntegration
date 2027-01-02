import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, Modal, Pressable, ScrollView, RefreshControl, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { CompanionCard } from '../../components/ui/CompanionCard';
import { CompanionCardSkeleton } from '../../components/ui/CompanionCardSkeleton';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useUserPreferencesStore } from '../../store/slices/userPreferencesStore';
import { selectInterests } from '../../store/selectors/userPreferencesSelectors';
import { INTEREST_MAPPING } from '../../constants/uiConstants';
import { useAdminValues } from '../../config/adminValues';
import { discoveryApi, CompanionCard as CompanionCardType } from '../../services/api';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { getCurrentDeviceLocation } from '../../services/deviceLocation';
import { PermissionsAndroid, Platform, Alert } from 'react-native';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const FILTER_STATUS = ['All', 'Top Rated'];
const FILTER_STATUS_KEYS: Record<string, string> = {
  'All': 'quickFilters.all',
  'Top Rated': 'quickFilters.topRated',
};
const BOOKING_RADIUS_PILLS = [3, 5, 10] as const;

const GENDER_OPTIONS = ['Any', 'Male', 'Female'];
const RATING_PILLS = [4.0, 4.5, 5.0];
const PRICE_PILLS = [500, 1000, 2000];
const DISTANCE_PILLS = [5, 15, 50];

// In-memory discovery cache with short TTL for fast switching without hiding backend updates
const discoveryScreenCache = new Map<string, { data: CompanionCardType[]; hasMore: boolean; timestamp: number }>();

export function clearDiscoveryScreenCache(): void {
  discoveryScreenCache.clear();
}

const EmptyCompanions = ({
  bookingMode,
  radiusKm,
  onExpandRadius,
  onSwitchScheduled,
  onClear,
}: {
  bookingMode: 'book_now' | 'scheduled';
  radiusKm: number;
  onExpandRadius: () => void;
  onSwitchScheduled: () => void;
  onClear: () => void;
}) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation(['discover']);
  return (
    <View style={styles.emptyContainer}>
      <Icon name="account-search-outline" size={48} color={_tc.border} />
      <Text style={styles.emptyText}>
        {bookingMode === 'book_now'
          ? t('noCompanionsNearby', `No online companions found within ${radiusKm} km right now.`)
          : t('noCompanions', 'No companions found')}
      </Text>
      <View style={styles.emptyActions}>
        {bookingMode === 'book_now' && radiusKm < 10 ? (
          <TouchableOpacity
            style={styles.emptyPrimaryBtn}
            onPress={onExpandRadius}
            accessibilityRole="button"
            accessibilityLabel={t('a11yExpandRadius', 'Expand search radius to 10 km')}
          >
            <Text style={styles.emptyPrimaryBtnText}>{t('expandTo10Km', 'Expand to 10 km')}</Text>
          </TouchableOpacity>
        ) : null}
        {bookingMode === 'book_now' ? (
          <TouchableOpacity
            style={styles.clearAllBtn}
            onPress={onSwitchScheduled}
            accessibilityRole="button"
            accessibilityLabel={t('a11yTryScheduleLater', 'Try Schedule Later for the next 7 days')}
          >
            <Text style={styles.clearAllBtnText}>
              {t('tryScheduleLater', 'Try Schedule Later (next 7 days)')}
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.clearAllBtn}
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel={t('a11yClearFilters', 'Clear Filters')}
        >
          <Text style={styles.clearAllBtnText}>{t('clearFilters', 'Clear Filters')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// --- Custom Slider Component ---
const CustomSlider = ({ value, onValueChange, min, max, step, prefix = '', suffix = '' }: { value: number; onValueChange: (v: number) => void; min: number; max: number; step: number; prefix?: string; suffix?: string; }) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation();
  const [width, setWidth] = useState(1);
  const [localVal, setLocalVal] = useState(value);

  // Sync with parent when value changes via pills
  useEffect(() => {
    setLocalVal(value);
  }, [value]);

  const updateValue = (e: import("react-native").GestureResponderEvent, isRelease = false) => {
    const x = e.nativeEvent.locationX;
    let percent = x / width;
    if (percent < 0) percent = 0;
    if (percent > 1) percent = 1;
    const rawVal = min + percent * (max - min);
    const stepped = Math.round(rawVal / step) * step;
    const finalVal = parseFloat(stepped.toFixed(1));
    
    setLocalVal(finalVal);
    
    if (isRelease) {
      onValueChange(finalVal);
    }
  };

  const percentage = (localVal - min) / (max - min);

  return (
    <View style={styles.sliderContainer}>
      <View style={styles.sliderLabelsRow}>
        <Text style={styles.sliderLabelMinMax}>{prefix}{min}{suffix}</Text>
        <Text style={styles.sliderLabelValue}>{t('discover.upTo', 'Up to ')}{prefix}{localVal}{suffix}</Text>
        <Text style={styles.sliderLabelMinMax}>{prefix}{max}{suffix}</Text>
      </View>
      <View 
        style={styles.sliderTrackContainer} 
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderMove={(e) => updateValue(e, false)}
        onResponderRelease={(e) => updateValue(e, true)}
      >
        <View pointerEvents="none" style={styles.sliderTrack} />
        <View pointerEvents="none" style={[styles.sliderTrackActive, { width: `${percentage * 100}%` }]} />
        <View pointerEvents="none" style={[styles.sliderThumb, { left: `${percentage * 100}%` }]} />
      </View>
    </View>
  );
};
// -------------------------------

export const DiscoverScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation(['discover']);
  const admin = useAdminValues();

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const MODAL_CATEGORIES = React.useMemo(() => {
    const live = (admin.activityCategories || []).map((c) => ({
      id: c.id,
      label: c.label,
      aliases: [c.id.toLowerCase(), c.label.toLowerCase(), (c.type || '').toLowerCase()],
    }));
    const base = [
      { id: 'coffee', label: t('categories.coffeeMeetups', 'Coffee Meetups'), aliases: ['int-3', 'cafe', 'coffee', 'cafe hopping', 'cafe_conversation'] },
      { id: 'movie', label: t('categories.movieBuffs', 'Movie Buffs'), aliases: ['int-4', 'movie', 'movies', 'cinema'] },
      { id: 'study', label: t('categories.studyBuddy', 'Study Buddy'), aliases: ['int-9', 'study', 'bookstore', 'literature'] },
      { id: 'city', label: t('categories.cityWalk', 'City Walk'), aliases: ['int-7', 'city', 'walk', 'city walks', 'city_walk'] },
      { id: 'food', label: 'Food & Dining', aliases: ['int-1', 'dining', 'food tastings', 'italian cuisine', 'food_experience'] },
      { id: 'art', label: 'Art & Culture', aliases: ['int-2', 'art galleries', 'museums', 'art_culture'] },
      { id: 'events', label: 'Concerts & Events', aliases: ['int-5', 'int-8', 'live music', 'nightlife', 'events'] },
      { id: 'wellness', label: 'Fitness & Walk', aliases: ['int-6', 'fitness', 'workout', 'parks', 'wellness_walk'] },
      { id: 'shopping', label: 'Shopping & Style', aliases: ['int-10', 'shopping', 'lifestyle', 'shopping_assistance'] },
    ];
    return live.length > 0 ? live : base;
  }, [admin.activityCategories, t]);

  const selectedInterests = useUserPreferencesStore(selectInterests);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'DiscoverScreen'>>();
  
  const [bookingMode, setBookingMode] = useState<'book_now' | 'scheduled'>('book_now');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [activeStatus, setActiveStatus] = useState('All');
  const [locationFallbackUsed, setLocationFallbackUsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Debounce search input to prevent firing redundant backend calls on every keystroke
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);
  
  // Applied Filters State
  const [appliedActivity, setAppliedActivity] = useState('');
  const [appliedGender, setAppliedGender] = useState('Any');
  const [appliedRating, setAppliedRating] = useState(1.0);
  const [appliedMaxPrice, setAppliedMaxPrice] = useState(2000);
  const [appliedDistance, setAppliedDistance] = useState(50);

  // Modal Draft Filters State
  const [isFilterVisible, setIsFilterVisible] = useState(false);
  const [draftActivity, setDraftActivity] = useState('');
  const [draftGender, setDraftGender] = useState('Any');
  const [draftRating, setDraftRating] = useState(1.0);
  const [draftMaxPrice, setDraftMaxPrice] = useState(2000);
  const [draftDistance, setDraftDistance] = useState(50);
  
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [apiCompanions, setApiCompanions] = useState<CompanionCardType[]>([]);
  const [customerCoords, setCustomerCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const requestVersion = useRef(0);

  const ensureCustomerCoords = useCallback(async (promptIfDenied = false) => {
    if (customerCoords) return customerCoords;
    try {
      if (Platform.OS === 'android') {
        const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
        const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
        const alreadyFine = await PermissionsAndroid.check(fine);
        const alreadyCoarse = await PermissionsAndroid.check(coarse);
        if (!alreadyFine && !alreadyCoarse) {
          if (!promptIfDenied) {
            setLocationFallbackUsed(true);
            return null;
          }
          const result = await PermissionsAndroid.requestMultiple([fine, coarse]);
          const ok =
            result[fine] === PermissionsAndroid.RESULTS.GRANTED ||
            result[coarse] === PermissionsAndroid.RESULTS.GRANTED;
          if (!ok) {
            setLocationFallbackUsed(true);
            Alert.alert('Location Optional', 'Location access was declined. Showing companions in your selected city instead.');
            return null;
          }
        }
      }
      const pos = await getCurrentDeviceLocation(6000);
      const coords = { latitude: pos.latitude, longitude: pos.longitude };
      setCustomerCoords(coords);
      setLocationFallbackUsed(false);
      return coords;
    } catch {
      setLocationFallbackUsed(true);
      return null;
    }
  }, [customerCoords]);

  // Count active advanced filters
  const activeFilterCount = React.useMemo(() => {
    let count = 0;
    if (appliedActivity) count++;
    if (appliedGender !== 'Any') count++;
    if (appliedRating > 1.0) count++;
    if (appliedMaxPrice < 2000) count++;
    if (appliedDistance < 50) count++;
    return count;
  }, [appliedActivity, appliedGender, appliedRating, appliedMaxPrice, appliedDistance]);

  // Open Filter Modal with current applied values
  const handleOpenFilterModal = () => {
    setDraftActivity(appliedActivity);
    setDraftGender(appliedGender);
    setDraftRating(appliedRating);
    setDraftMaxPrice(appliedMaxPrice);
    setDraftDistance(appliedDistance);
    setIsFilterVisible(true);
  };

  // Apply draft filters from modal
  const handleApplyFilters = () => {
    setAppliedActivity(draftActivity);
    setAppliedGender(draftGender);
    setAppliedRating(draftRating);
    setAppliedMaxPrice(draftMaxPrice);
    setAppliedDistance(draftDistance);
    setIsFilterVisible(false);
  };

  // Clear modal draft state
  const handleModalClearAll = () => {
    setDraftActivity('');
    setDraftGender('Any');
    setDraftRating(1.0);
    setDraftMaxPrice(2000);
    setDraftDistance(50);
  };

  // Clear all filters completely
  const clearAllFilters = () => {
    setSearchQuery('');
    setActiveStatus('All');
    setRadiusKm(5);
    setAppliedActivity('');
    setAppliedGender('Any');
    setAppliedRating(1.0);
    setAppliedMaxPrice(2000);
    setAppliedDistance(50);
    setDraftActivity('');
    setDraftGender('Any');
    setDraftRating(1.0);
    setDraftMaxPrice(2000);
    setDraftDistance(50);
    setIsFilterVisible(false);
  };

  // Sync navigation params to activity filter whenever screen comes into focus
  useFocusEffect(
    useCallback(() => {
      const initialCategory = route.params?.category;
      if (initialCategory) {
        const lowerInit = String(initialCategory).toLowerCase().trim();
        const found = MODAL_CATEGORIES.find(c =>
          c.id === lowerInit ||
          c.label.toLowerCase() === lowerInit ||
          (c as any).aliases?.some((a: string) => lowerInit.includes(a) || a.includes(lowerInit))
        );
        if (found) {
          setAppliedActivity(found.label);
        } else {
          setAppliedActivity(initialCategory);
        }
        navigation.setParams({ category: undefined });
      }
    }, [route.params?.category, MODAL_CATEGORIES, navigation])
  );

  const fetchCompanions = useCallback(async (pageNumber = 1, isRefresh = false) => {
    const currentRequest = ++requestVersion.current;
    const isFirstPage = pageNumber === 1;

    const cacheKey = JSON.stringify({
      bookingMode,
      radiusKm: bookingMode === 'book_now' ? radiusKm : null,
      search: debouncedSearchQuery.trim(),
      category: appliedActivity,
      gender: appliedGender,
      maxPrice: appliedMaxPrice,
      rating: appliedRating,
      distance: appliedDistance,
      status: activeStatus,
      lat: bookingMode === 'book_now' ? (customerCoords?.latitude ?? null) : null,
      lng: bookingMode === 'book_now' ? (customerCoords?.longitude ?? null) : null,
    });

    if (isFirstPage && !isRefresh) {
      const cached = discoveryScreenCache.get(cacheKey);
      if (cached && cached.data.length > 0 && Date.now() - cached.timestamp < 15_000) {
        setApiCompanions(cached.data);
        setHasMore(cached.hasMore);
        setPage(1);
        setLoading(false);
        setRefreshing(false);
        setLoadFailed(false);
        return;
      }
      setLoading((prev) => (apiCompanions.length > 0 ? prev : true));
    } else if (!isFirstPage) {
      setLoadingMore(true);
    }

    setLoadFailed(false);

    try {
      const params: any = {
        page: pageNumber,
        limit: 12,
        bookingMode,
      };
      if (debouncedSearchQuery.trim()) params.search = debouncedSearchQuery.trim();
      if (appliedActivity) params.category = appliedActivity;
      if (appliedGender !== 'Any') params.gender = appliedGender.toLowerCase();
      if (appliedMaxPrice < 2000) params.maxPrice = appliedMaxPrice;
      if (appliedRating > 1.0) params.minRating = appliedRating;
      if (bookingMode === 'book_now') {
        params.isOnline = true;
        const effectiveDistance = appliedDistance < 50 ? Math.min(appliedDistance, radiusKm) : radiusKm;
        const coords = customerCoords || (await ensureCustomerCoords(false));
        if (!coords) {
          // P0-01: Never fire an unrestricted global Book Now search without location context.
          if (currentRequest === requestVersion.current) {
            setApiCompanions([]);
            setHasMore(false);
            setPage(1);
            setLoadFailed(false);
            setLoading(false);
            setRefreshing(false);
            setLoadingMore(false);
          }
          return;
        }
        params.lat = coords.latitude;
        params.lng = coords.longitude;
        params.radiusKm = effectiveDistance;
        params.maxDistance = effectiveDistance;
      }
      if (activeStatus === 'Top Rated') params.minRating = Math.max(appliedRating, 4.5);

      const res = await discoveryApi.getCompanions(params);
      const list = res?.data || res?.companions || [];
      if (!Array.isArray(list)) throw new Error('Companion discovery returned an invalid response.');

      if (currentRequest === requestVersion.current) {
        const canLoadMore = list.length >= 12;
        setHasMore(canLoadMore);
        setPage(pageNumber);

        if (isFirstPage) {
          setApiCompanions(list);
          discoveryScreenCache.set(cacheKey, {
            data: list,
            hasMore: canLoadMore,
            timestamp: Date.now(),
          });
        } else {
          setApiCompanions(prev => {
            const existingIds = new Set(prev.map(c => c.id));
            const uniqueIncoming = list.filter((c: any) => !existingIds.has(c.id));
            return [...prev, ...uniqueIncoming];
          });
        }
      }
    } catch {
      if (currentRequest === requestVersion.current) {
        if (isFirstPage) {
          setApiCompanions([]);
          setLoadFailed(true);
        }
      }
    } finally {
      if (currentRequest === requestVersion.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [bookingMode, radiusKm, debouncedSearchQuery, appliedActivity, appliedGender, appliedMaxPrice, appliedRating, appliedDistance, activeStatus, customerCoords, ensureCustomerCoords]);

  useFocusEffect(
    useCallback(() => {
      fetchCompanions(1, false);
      return () => {
        requestVersion.current += 1;
      };
    }, [fetchCompanions])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    fetchCompanions(1, true);
  };

  const handleLoadMore = () => {
    if (!loading && !loadingMore && hasMore) {
      fetchCompanions(page + 1, false);
    }
  };

  const filteredCompanions = React.useMemo(() => {
    // 1. Gather all activity labels from user's selected interests
    const userActivityLabels = new Set<string>();
    if (selectedInterests) {
      selectedInterests.forEach(interestId => {
        const mapping = INTEREST_MAPPING[interestId];
        if (mapping && mapping.activityLabels) {
          mapping.activityLabels.forEach(label => userActivityLabels.add(label));
        }
      });
    }

    // 2. Filter companions using real backend list
    const sourceList = apiCompanions;
    const filtered = sourceList.filter(c => {
      // Free-form Search match
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = c.name?.toLowerCase().includes(q);
        const matchTitle = c.title?.toLowerCase().includes(q);
        const matchCity = c.city?.toLowerCase().includes(q);
        const matchActivities = c.activities && c.activities.some(act => act.toLowerCase().includes(q));
        if (!matchName && !matchTitle && !matchCity && !matchActivities) {
          return false;
        }
      }

      // Applied Activity / Category Filter
      if (appliedActivity) {
        const actQ = appliedActivity.toLowerCase();
        const foundOption = MODAL_CATEGORIES.find(c =>
          c.label.toLowerCase() === actQ ||
          c.id === actQ ||
          (c as any).aliases?.some((a: string) => actQ.includes(a))
        );
        const aliases = foundOption ? [foundOption.id, ...((foundOption as any).aliases || [])] : [actQ];
        const matchCategory = aliases.some(a => (c.category?.toLowerCase() || '').includes(a) || a.includes(c.category?.toLowerCase() || ''));
        const matchAct = c.activities && c.activities.some(act =>
          aliases.some(a => act.toLowerCase().includes(a) || a.includes(act.toLowerCase()))
        );
        if (!matchCategory && !matchAct) return false;
      }
      
      // Mode & quick status filters (server-authoritative, mirrored defensively here)
      if (bookingMode === 'book_now' && c.isOnline === false) return false;
      if (bookingMode === 'scheduled' && (c as any).acceptsScheduled === false) return false;
      if (activeStatus === 'Top Rated' && (c.rating ?? 0) < 4.5) return false;
      
      // Gender Filter
      if (appliedGender !== 'Any') {
        if (c.gender?.toLowerCase() !== appliedGender.toLowerCase()) return false;
      }
      
      // Rating Filter
      if (appliedRating > 1.0) {
        if ((c.rating ?? 0) < appliedRating) return false;
      }

      // Max Price Filter
      const rawRate = c.rate ?? (c as any).hourlyRate;
      if (appliedMaxPrice < 2000 && rawRate) {
        const rateValue = typeof rawRate === 'number' ? rawRate : parseInt(String(rawRate).replace(/\D/g, ''), 10);
        if (!isNaN(rateValue) && rateValue > appliedMaxPrice) return false;
      }

      // Max Distance Filter (applies to Book Now only — Schedule Later ignores current GPS)
      if (bookingMode === 'book_now' && appliedDistance < 50 && c.distance) {
        const distValue = parseFloat(String(c.distance).replace(/[^0-9.]/g, ''));
        if (!isNaN(distValue) && distValue > appliedDistance) return false;
      }
      
      return true;
    });

    // 3. Sort companions to boost matches based on selected interests
    if (userActivityLabels.size > 0) {
      filtered.sort((a, b) => {
        const aMatches = (a.activities && a.activities.some(act => userActivityLabels.has(act))) ? 1 : 0;
        const bMatches = (b.activities && b.activities.some(act => userActivityLabels.has(act))) ? 1 : 0;
        return bMatches - aMatches;
      });
    }

    return filtered;
  }, [
    apiCompanions, bookingMode, searchQuery, appliedActivity, activeStatus, appliedGender, appliedRating, 
    appliedMaxPrice, appliedDistance, selectedInterests
  ]);

  const handleOpenCompanionProfile = React.useCallback((id: string) => {
    navigation.navigate('CompanionProfileScreen', { companionId: id, bookingMode });
  }, [navigation, bookingMode]);

  const renderCompanionItem = React.useCallback(({ item }: { item: any }) => (
    <CompanionCard
      {...item}
      onPress={handleOpenCompanionProfile}
    />
  ), [handleOpenCompanionProfile]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>{t('title', 'Discover')}</Text>
          <TouchableOpacity 
            style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnActive]} 
            onPress={handleOpenFilterModal} 
            accessibilityRole="button" 
            accessibilityLabel={t('a11yFilter', 'Filter')}
          >
            <Icon 
              name="tune-variant" 
              size={22} 
              color={activeFilterCount > 0 ? _tc.onPrimary : _tc.textSecondary} 
            />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Icon name="magnify" size={20} color={_tc.textSecondary} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('search_placeholder', 'Search by name or specialty...')}
            placeholderTextColor={_tc.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearSearchBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
              <Icon name="close-circle" size={20} color={_tc.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Book Now / Schedule Later primary two-tab switcher */}
        <View style={styles.modeTabs} accessibilityRole="tablist">
          <TouchableOpacity
            style={[styles.modeTab, bookingMode === 'book_now' && styles.modeTabActive]}
            onPress={() => setBookingMode('book_now')}
            accessibilityRole="tab"
            accessibilityState={{ selected: bookingMode === 'book_now' }}
            accessibilityLabel={t('quickFilters.bookNow', 'Book Now')}
          >
            <Icon
              name="lightning-bolt"
              size={16}
              color={bookingMode === 'book_now' ? '#0A192F' : _tc.textSecondary}
            />
            <Text style={[styles.modeTabText, bookingMode === 'book_now' && styles.modeTabTextActive]}>
              {t('quickFilters.bookNow', 'Book Now')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeTab, bookingMode === 'scheduled' && styles.modeTabActive]}
            onPress={() => setBookingMode('scheduled')}
            accessibilityRole="tab"
            accessibilityState={{ selected: bookingMode === 'scheduled' }}
            accessibilityLabel={t('quickFilters.scheduleLater', 'Schedule Later')}
          >
            <Icon
              name="calendar-clock"
              size={16}
              color={bookingMode === 'scheduled' ? '#0A192F' : _tc.textSecondary}
            />
            <Text style={[styles.modeTabText, bookingMode === 'scheduled' && styles.modeTabTextActive]}>
              {t('quickFilters.scheduleLater', 'Schedule Later')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Radius pills (Book Now) & Privacy / Schedule caption */}
        {bookingMode === 'book_now' ? (
          <View style={styles.radiusRow}>
            {BOOKING_RADIUS_PILLS.map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.radiusPill, radiusKm === r && styles.radiusPillActive]}
                onPress={() => {
                  setRadiusKm(r);
                  if (!customerCoords) {
                    ensureCustomerCoords(true).catch(() => {});
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={`Search within ${r} kilometers`}
              >
                <Text style={[styles.radiusPillText, radiusKm === r && styles.radiusPillTextActive]}>
                  {r} km
                </Text>
              </TouchableOpacity>
            ))}
            {!customerCoords ? (
              <TouchableOpacity
                style={styles.gpsBtn}
                onPress={() => { ensureCustomerCoords(true).catch(() => {}); }}
                accessibilityRole="button"
                accessibilityLabel="Enable location to sort by approximate distance"
              >
                <Icon name="crosshairs-gps" size={14} color={_tc.primary} />
                <Text style={styles.gpsBtnText}>
                  {locationFallbackUsed ? 'City mode · Use GPS' : 'Use GPS'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.privacyCaption}>
          {bookingMode === 'book_now'
            ? t('approximateDistanceNote', 'Approximate distance only — exact locations stay private.')
            : t('scheduledAvailabilityNote', 'Showing verified Companions with 7-day slots — offline Companions included.')}
        </Text>

        {bookingMode === 'book_now' && !customerCoords ? (
          <View style={styles.locationPromptBanner}>
            <Icon name="map-marker-question-outline" size={16} color={_tc.primary} />
            <Text style={styles.locationPromptText}>
              Enable location or select a public venue to find nearby companions.
            </Text>
            <TouchableOpacity
              style={styles.locationPromptBtn}
              onPress={() => { ensureCustomerCoords(true).catch(() => {}); }}
              accessibilityRole="button"
              accessibilityLabel="Enable location for Book Now"
            >
              <Text style={styles.locationPromptBtnText}>Enable</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Quick Status Filters */}
        <View style={styles.filtersWrapper}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={FILTER_STATUS}
            keyExtractor={item => item}
            contentContainerStyle={styles.filtersList}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[
                  styles.filterPill,
                  activeStatus === item && styles.filterPillActive
                ]}
                onPress={() => setActiveStatus(item)} accessibilityRole="button" accessibilityLabel={t('a11ySelectFilter', 'Filter by {{item}}', { item })}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    activeStatus === item && styles.filterPillTextActive
                  ]}
                >
                  {t(FILTER_STATUS_KEYS[item], item)}
                </Text>
              </TouchableOpacity>
            )}
          />
        </View>

        {/* Active Filter Chips Bar */}
        {activeFilterCount > 0 && (
          <View style={styles.activeChipsContainer}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activeChipsScroll}>
              {appliedActivity ? (
                <TouchableOpacity style={styles.activeChip} onPress={() => setAppliedActivity('')}>
                  <Text style={styles.activeChipText}>{appliedActivity}</Text>
                  <Icon name="close" size={14} color={_tc.primary} style={styles.activeChipIcon} />
                </TouchableOpacity>
              ) : null}

              {appliedGender !== 'Any' ? (
                <TouchableOpacity style={styles.activeChip} onPress={() => setAppliedGender('Any')}>
                  <Text style={styles.activeChipText}>{appliedGender}</Text>
                  <Icon name="close" size={14} color={_tc.primary} style={styles.activeChipIcon} />
                </TouchableOpacity>
              ) : null}

              {appliedMaxPrice < 2000 ? (
                <TouchableOpacity style={styles.activeChip} onPress={() => setAppliedMaxPrice(2000)}>
                  <Text style={styles.activeChipText}>≤ ₹{appliedMaxPrice}/hr</Text>
                  <Icon name="close" size={14} color={_tc.primary} style={styles.activeChipIcon} />
                </TouchableOpacity>
              ) : null}

              {appliedRating > 1.0 ? (
                <TouchableOpacity style={styles.activeChip} onPress={() => setAppliedRating(1.0)}>
                  <Text style={styles.activeChipText}>≥ {appliedRating} ⭐</Text>
                  <Icon name="close" size={14} color={_tc.primary} style={styles.activeChipIcon} />
                </TouchableOpacity>
              ) : null}

              {appliedDistance < 50 ? (
                <TouchableOpacity style={styles.activeChip} onPress={() => setAppliedDistance(50)}>
                  <Text style={styles.activeChipText}>≤ {appliedDistance} km</Text>
                  <Icon name="close" size={14} color={_tc.primary} style={styles.activeChipIcon} />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity style={styles.activeChipClearAll} onPress={clearAllFilters}>
                <Text style={styles.activeChipClearAllText}>{t('clearAll', 'Clear All')}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}

        <View style={styles.infoBar}>
          <Text style={styles.infoBarText}>
            {loading
              ? t('loadingCompanions', 'Finding companions...')
              : `${t('showing', 'Showing ')}${filteredCompanions.length} ${
                  filteredCompanions.length === 1
                    ? t('companion', 'companion')
                    : t('companions', 'companions')
                }`}
          </Text>
        </View>
      </View>

      {/* Content */}
      {loading ? (
        <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
          <CompanionCardSkeleton />
          <CompanionCardSkeleton />
          <CompanionCardSkeleton />
        </ScrollView>
      ) : loadFailed ? (
        <View style={styles.emptyContainer}>
          <Icon name="wifi-alert" size={48} color={_tc.border} />
          <Text style={styles.emptyText}>{t('loadError', 'Companion discovery is temporarily unavailable.')}</Text>
          <TouchableOpacity style={styles.clearAllBtn} onPress={() => { fetchCompanions(1, true); }} accessibilityRole="button" accessibilityLabel={t('a11yRetry', 'Retry discovery')}>
            <Text style={styles.clearAllBtnText}>{t('retry', 'Try again')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredCompanions}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          removeClippedSubviews={true}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={_tc.primary}
              colors={[_tc.primary]}
            />
          }
          renderItem={renderCompanionItem}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator color={_tc.primary} size="small" />
                <Text style={styles.footerLoaderText}>{t('discover.loadingMore', 'Loading more companions...')}</Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyCompanions
              bookingMode={bookingMode}
              radiusKm={radiusKm}
              onExpandRadius={() => {
                setRadiusKm(10);
                setAppliedDistance(50);
              }}
              onSwitchScheduled={() => setBookingMode('scheduled')}
              onClear={clearAllFilters}
            />
          }
        />
      )}

      {/* Polished Filter Modal */}
      <Modal
        visible={isFilterVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsFilterVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setIsFilterVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yCloseFilters', 'Close filters')} />
          <View style={styles.modalContent}>
            
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('filtersTitle', 'Filters')}</Text>
              <TouchableOpacity onPress={() => setIsFilterVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={24} color={_tc.textPrimary} />
              </TouchableOpacity>
            </View>
            
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScroll}>
              
              {/* Categories */}
              <Text style={styles.modalSectionTitle}>{t('filterActivityType', 'Activity Type')}</Text>
              <View style={styles.modalOptionsGrid}>
                {MODAL_CATEGORIES.map((cat) => (
                  <TouchableOpacity 
                    key={cat.id} 
                    style={[
                      styles.modalOptionBtn,
                      draftActivity === cat.label && styles.modalOptionBtnActive
                    ]}
                    onPress={() => setDraftActivity(draftActivity === cat.label ? '' : cat.label)} 
                    accessibilityRole="button" 
                    accessibilityLabel={cat.label}
                  >
                    <Text style={[
                      styles.modalOptionText,
                      draftActivity === cat.label && styles.modalOptionTextActive
                    ]}>{cat.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Gender */}
              <Text style={styles.modalSectionTitle}>{t('filterGender', 'Gender')}</Text>
              <View style={styles.modalOptionsGrid}>
                {GENDER_OPTIONS.map((g) => (
                  <TouchableOpacity 
                    key={g} 
                    style={[
                      styles.modalOptionBtn,
                      draftGender === g && styles.modalOptionBtnActive
                    ]}
                    onPress={() => setDraftGender(g)} 
                    accessibilityRole="button" 
                    accessibilityLabel={t('a11yG', 'g')}
                  >
                    <Text style={[
                      styles.modalOptionText,
                      draftGender === g && styles.modalOptionTextActive
                    ]}>
                      {g === 'Any' ? t('filter.any', 'Any') : g === 'Male' ? t('filter.male', 'Male') : t('filter.female', 'Female')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Price Range Slider */}
              <Text style={styles.modalSectionTitle}>{t('filterMaxHourlyRate', 'Maximum Hourly Rate')}</Text>
              <CustomSlider 
                value={draftMaxPrice} 
                onValueChange={setDraftMaxPrice} 
                min={200} 
                max={2000} 
                step={50} 
                prefix="₹"
                suffix=" /hr"
              />
              <View style={styles.modalOptionsGrid}>
                {PRICE_PILLS.map((p) => (
                  <TouchableOpacity 
                    key={p} 
                    style={[styles.modalOptionBtn, draftMaxPrice === p && styles.modalOptionBtnActive]}
                    onPress={() => setDraftMaxPrice(p)} 
                    accessibilityRole="button" 
                    accessibilityLabel={t('a11yP', '₹ p')}
                  >
                    <Text style={[styles.modalOptionText, draftMaxPrice === p && styles.modalOptionTextActive]}>
                      ₹{p}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Rating Slider */}
              <Text style={styles.modalSectionTitle}>{t('filterMinRating', 'Minimum Rating')}</Text>
              <CustomSlider 
                value={draftRating} 
                onValueChange={setDraftRating} 
                min={1.0} 
                max={5.0} 
                step={0.1}
                suffix=" ⭐" 
              />
              <View style={styles.modalOptionsGrid}>
                {RATING_PILLS.map((r) => (
                  <TouchableOpacity 
                    key={r} 
                    style={[styles.modalOptionBtn, draftRating === r && styles.modalOptionBtnActive]}
                    onPress={() => setDraftRating(r)} 
                    accessibilityRole="button" 
                    accessibilityLabel={t('a11yR', 'r + ⭐')}
                  >
                    <Text style={[styles.modalOptionText, draftRating === r && styles.modalOptionTextActive]}>
                      {r}+ ⭐
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Distance Slider */}
              <Text style={styles.modalSectionTitle}>{t('filterMaxDistance', 'Maximum Distance')}</Text>
              <CustomSlider 
                value={draftDistance} 
                onValueChange={setDraftDistance} 
                min={1} 
                max={50} 
                step={1} 
                suffix={t('units.kmSpace', ' km')}
              />
              <View style={styles.modalOptionsGrid}>
                {DISTANCE_PILLS.map((d) => (
                  <TouchableOpacity 
                    key={d} 
                    style={[styles.modalOptionBtn, draftDistance === d && styles.modalOptionBtnActive]}
                    onPress={() => setDraftDistance(d)} 
                    accessibilityRole="button" 
                    accessibilityLabel={t('a11yDKm', 'd km')}
                  >
                    <Text style={[styles.modalOptionText, draftDistance === d && styles.modalOptionTextActive]}>
                      {d} {t('units.km', 'km')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* Bottom Actions */}
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.modalClearBtn} onPress={handleModalClearAll} accessibilityRole="button" accessibilityLabel={t('a11yClearAll', 'Clear All')}>
                <Text style={styles.modalClearBtnText}>{t('clearAll', 'Clear All')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalApplyBtn} onPress={handleApplyFilters} accessibilityRole="button" accessibilityLabel={t('a11yApplyFilters', 'Apply Filters')}>
                <Text style={styles.modalApplyBtnText}>{t('applyFilters', 'Apply Filters')}</Text>
              </TouchableOpacity>
            </View>

          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          header: {
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: 8,
            backgroundColor: _tc.background,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          headerTop: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          },
          headerTitle: {
            fontSize: 24,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          filterBtn: {
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: _tc.surface,
            justifyContent: 'center',
            alignItems: 'center',
            position: 'relative',
          },
          filterBtnActive: {
            backgroundColor: _tc.primary,
          },
          filterBadge: {
            position: 'absolute',
            top: -4,
            right: -4,
            width: 18,
            height: 18,
            borderRadius: 9,
            backgroundColor: '#FF3B30',
            justifyContent: 'center',
            alignItems: 'center',
            borderWidth: 1.5,
            borderColor: _tc.background,
          },
          filterBadgeText: {
            color: '#FFFFFF',
            fontSize: 10,
            fontWeight: 'bold',
          },
          activeChipsContainer: {
            marginBottom: 10,
          },
          activeChipsScroll: {
            gap: 8,
            paddingRight: 16,
          },
          activeChip: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(212, 175, 55, 0.15)',
            borderWidth: 1,
            borderColor: _tc.primary,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 14,
            gap: 4,
          },
          activeChipText: {
            fontSize: 12,
            color: _tc.primary,
            fontWeight: '600',
          },
          activeChipIcon: {
            marginLeft: 2,
          },
          activeChipClearAll: {
            paddingHorizontal: 10,
            paddingVertical: 5,
            justifyContent: 'center',
          },
          activeChipClearAllText: {
            fontSize: 12,
            color: _tc.error,
            fontWeight: '600',
          },
          searchContainer: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: _tc.surface,
            borderRadius: 12,
            paddingHorizontal: 12,
            height: 48,
            borderWidth: 1,
            borderColor: _tc.border,
            marginBottom: 16,
          },
          searchIcon: {
            marginRight: 8,
          },
          searchInput: {
            flex: 1,
            color: _tc.textPrimary,
            fontSize: 16,
          },
          clearSearchBtn: {
            padding: 4,
          },
          modeTabs: {
            flexDirection: 'row',
            backgroundColor: _isDark ? '#0A192F' : '#EEF1F6',
            borderRadius: 12,
            padding: 4,
            marginBottom: 10,
            borderWidth: 1,
            borderColor: _isDark ? '#1E3354' : _tc.border,
          },
          modeTab: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            paddingVertical: 10,
            borderRadius: 9,
          },
          modeTabActive: {
            backgroundColor: '#D4AF37',
          },
          modeTabText: {
            fontSize: 13,
            fontWeight: '600',
            color: _tc.textSecondary,
          },
          modeTabTextActive: {
            color: '#0A192F',
            fontWeight: '700',
          },
          radiusRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            marginBottom: 6,
          },
          radiusPill: {
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 16,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          radiusPillActive: {
            backgroundColor: _isDark ? 'rgba(212, 175, 55, 0.22)' : '#0A192F',
            borderColor: _isDark ? '#D4AF37' : '#0A192F',
          },
          radiusPillText: {
            fontSize: 12,
            fontWeight: '600',
            color: _tc.textSecondary,
          },
          radiusPillTextActive: {
            color: _isDark ? '#D4AF37' : '#FFFFFF',
          },
          gpsBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            marginLeft: 'auto',
            paddingHorizontal: 10,
            paddingVertical: 6,
          },
          gpsBtnText: {
            fontSize: 12,
            fontWeight: '600',
            color: _tc.primary,
          },
          privacyCaption: {
            fontSize: 11,
            color: _tc.textSecondary,
            marginBottom: 10,
          },
          locationPromptBanner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.35)',
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 10,
            marginBottom: 10,
          },
          locationPromptText: {
            flex: 1,
            fontSize: 12,
            lineHeight: 17,
            color: _tc.textPrimary,
          },
          locationPromptBtn: {
            backgroundColor: _tc.primary,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 14,
          },
          locationPromptBtnText: {
            fontSize: 12,
            fontWeight: '700',
            color: _tc.onPrimary,
          },
          emptyActions: {
            width: '100%',
            alignItems: 'center',
            gap: 10,
          },
          emptyPrimaryBtn: {
            paddingHorizontal: 24,
            paddingVertical: 12,
            backgroundColor: '#D4AF37',
            borderRadius: 20,
          },
          emptyPrimaryBtnText: {
            color: '#0A192F',
            fontWeight: '700',
          },
          filtersWrapper: {
            marginBottom: 12,
          },
          filtersList: {
            paddingRight: 16,
            gap: 8,
          },
          filterPill: {
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderRadius: 20,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          filterPillActive: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
          },
          filterPillText: {
            fontSize: 14,
            color: _tc.textSecondary,
            fontWeight: '500',
          },
          filterPillTextActive: {
            color: _tc.onPrimary,
            fontWeight: 'bold',
          },
          infoBar: {
            paddingVertical: 12,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
          },
          infoBarText: {
            fontSize: 12,
            color: _tc.textSecondary,
          },
          listContent: {
            padding: 16,
          },
          emptyContainer: {
            padding: 60,
            alignItems: 'center',
            justifyContent: 'center',
          },
          emptyText: {
            color: _tc.textSecondary,
            fontSize: 16,
            marginTop: 16,
            marginBottom: 24,
          },
          clearAllBtn: {
            paddingHorizontal: 24,
            paddingVertical: 12,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            borderRadius: 20,
            borderWidth: 1,
            borderColor: _tc.primary,
          },
          clearAllBtnText: {
            color: _tc.primary,
            fontWeight: 'bold',
          },
          
          // Polished Modal Styles
          modalOverlay: {
            flex: 1,
            justifyContent: 'flex-end',
          },
          modalBackdrop: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.6)',
          },
          modalContent: {
            backgroundColor: _tc.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingTop: 24,
            maxHeight: '80%',
          },
          modalHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: 24,
            marginBottom: 16,
          },
          modalTitle: {
            fontSize: 20,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          modalScroll: {
            paddingHorizontal: 24,
            paddingBottom: 24,
          },
          modalSectionTitle: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginTop: 24,
            marginBottom: 16,
          },
          modalOptionsGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
          },
          modalOptionBtn: {
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 20,
            backgroundColor: _tc.background,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          modalOptionBtnActive: {
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            borderColor: _tc.primary,
          },
          modalOptionText: {
            fontSize: 14,
            color: _tc.textSecondary,
            fontWeight: '500',
          },
          modalOptionTextActive: {
            color: _tc.primary,
            fontWeight: 'bold',
          },
          modalFooter: {
            flexDirection: 'row',
            padding: 24,
            paddingBottom: 64,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
            backgroundColor: _tc.surface,
            gap: 16,
          },
          modalClearBtn: {
            flex: 1,
            paddingVertical: 14,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
            alignItems: 'center',
            justifyContent: 'center',
          },
          modalClearBtnText: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          modalApplyBtn: {
            flex: 1,
            paddingVertical: 14,
            borderRadius: 12,
            backgroundColor: _tc.primary,
            alignItems: 'center',
            justifyContent: 'center',
          },
          modalApplyBtnText: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.onPrimary,
          },
          
          // Custom Slider Styles
          sliderContainer: {
            marginVertical: 8,
            paddingHorizontal: 8,
          },
          sliderLabelsRow: {
            flexDirection: 'row', 
            justifyContent: 'space-between', 
            marginBottom: 12,
          },
          sliderLabelMinMax: {
            color: _tc.textSecondary,
            fontSize: 12,
          },
          sliderLabelValue: {
            color: _tc.primary, 
            fontWeight: 'bold',
            fontSize: 14,
          },
          sliderTrackContainer: {
            height: 40, 
            justifyContent: 'center',
          },
          sliderTrack: {
            height: 6, 
            backgroundColor: _tc.border, 
            borderRadius: 3,
          },
          sliderTrackActive: {
            position: 'absolute', 
            left: 0, 
            height: 6, 
            backgroundColor: _tc.primary, 
            borderRadius: 3,
          },
          sliderThumb: {
            position: 'absolute', 
            marginLeft: -12, 
            width: 24, 
            height: 24, 
            borderRadius: 12, 
            backgroundColor: '#fff',
            borderWidth: 2, 
            borderColor: _tc.primary,
            shadowColor: '#000', 
            shadowOffset: { width: 0, height: 2 }, 
            shadowOpacity: 0.3, 
            shadowRadius: 3, 
            elevation: 5,
          },
          footerLoader: {
            paddingVertical: 16,
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
          },
          footerLoaderText: {
            fontSize: 13,
            color: _tc.textSecondary,
          },
        });
