import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  useWindowDimensions,
  Animated,
  Alert,
  ActivityIndicator,
  Share,
  ScrollView,
  FlatList,
  Modal,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import {
  discoveryApi,
  accountApi,
  CompanionDetail as CompanionDetailType,
} from '../../services/api';
import { useAdminValues } from '../../config/adminValues';
import { useAuthStore } from '../../store/slices/authStore';
import { extractErrorDetails } from '../../utils/errorHandler';
import { buildNormalizedCompanionProfile } from '../../utils/companionProfileMapper';
import { clearDiscoveryScreenCache } from './DiscoverScreen';
import { RootStackParamList } from '../../types/navigation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const VERIFICATION_LABEL_KEYS: Record<string, string> = {
  'ID Verified': 'badges.id_verified',
  'Phone Verified': 'badges.phone_verified',
  'Background Checked': 'badges.background_checked',
};

export const CompanionProfileScreen = ({
  route,
}: {
  route: RouteProp<RootStackParamList, 'CompanionProfileScreen'>;
}) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { companionId, bookingMode: routeBookingMode } = route?.params || {};
  const { t } = useTranslation(['companionProfile']);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const insets = useSafeAreaInsets();
  const admin = useAdminValues();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const { width, height, fontScale } = useWindowDimensions();
  const availableWidth = width - insets.left - insets.right;
  const compactLayout = availableWidth / Math.max(fontScale, 1) < 360 || fontScale >= 1.25;
  const heroPhotoHeight = Math.max(240, Math.min(height * 0.36, 380));
  const headerContentHeight = Math.max(56, 26 * fontScale + 18);

  const [bottomBarHeight, setBottomBarHeight] = useState(110);
  const photoScrollRef = useRef<FlatList<string>>(null);
  const viewerScrollRef = useRef<FlatList<string>>(null);
  const latestRequestIdRef = useRef(0);
  const favoriteLockRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; isNotFound: boolean } | null>(null);
  const [apiProfile, setApiProfile] = useState<CompanionDetailType | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [failedPhotoUrls, setFailedPhotoUrls] = useState<Record<string, boolean>>({});
  const [loadedPhotoUrls, setLoadedPhotoUrls] = useState<Record<string, boolean>>({});
  const [showMenuSheet, setShowMenuSheet] = useState(false);
  const [expandedReviews, setExpandedReviews] = useState(false);

  const profile = useMemo(() => {
    if (!apiProfile) return null;
    return buildNormalizedCompanionProfile(
      apiProfile,
      admin.activityCategories || [],
      admin.reviewTagOptions,
    );
  }, [apiProfile, admin.activityCategories, admin.reviewTagOptions]);

  const visiblePhotos = useMemo(() => {
    if (!profile) return [];
    return profile.photos.filter((url) => !failedPhotoUrls[url]);
  }, [profile, failedPhotoUrls]);

  const selectedService = useMemo(() => {
    if (!profile || profile.services.length === 0 || !selectedServiceId) return null;
    return (
      profile.services.find(
        (s) => s.id === selectedServiceId || s.activityId === selectedServiceId,
      ) || null
    );
  }, [profile, selectedServiceId]);

  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setApiProfile(null);
    setIsFavorite(false);
    setErrorState(null);
    setSelectedServiceId(null);
    setActivePhotoIndex(0);
    setFailedPhotoUrls({});
    setLoadedPhotoUrls({});
    setExpandedReviews(false);
    setLoading(true);
    scrollY.setValue(0);
  }, [companionId, scrollY]);

  const fetchProfileDetail = useCallback(
    async (options?: { isPullRefresh?: boolean }) => {
      const requestId = ++latestRequestIdRef.current;
      if (!companionId) {
        setApiProfile(null);
        setErrorState({
          message: 'No companion identifier was provided.',
          isNotFound: true,
        });
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (options?.isPullRefresh) {
        setRefreshing(true);
      } else {
        setLoading((prev) => prev || !apiProfile);
      }
      setErrorState(null);

      try {
        await discoveryApi.syncRemoteConfigAndMasterData(Boolean(options?.isPullRefresh)).catch(() => {});
        const [detailRes, favsRes] = await Promise.allSettled([
          discoveryApi.getCompanionDetail(companionId, { refresh: true }),
          isAuthenticated ? discoveryApi.getFavorites() : Promise.resolve([]),
        ]);

        if (requestId !== latestRequestIdRef.current) return;

        if (detailRes.status === 'fulfilled' && detailRes.value && detailRes.value.id) {
          setApiProfile(detailRes.value);
          setErrorState(null);
        } else {
          const reason = detailRes.status === 'rejected' ? detailRes.reason : null;
          const details = extractErrorDetails(reason);
          const isNotFound = details.statusCode === 404 || details.statusCode === 400;
          setApiProfile(null);
          setErrorState({
            message: isNotFound
              ? 'This companion profile is currently unavailable or not published.'
              : details.displayText,
            isNotFound,
          });
        }

        if (favsRes.status === 'fulfilled' && Array.isArray(favsRes.value)) {
          setIsFavorite(favsRes.value.some((f: any) => f?.id === companionId));
        } else if (!isAuthenticated) {
          setIsFavorite(false);
        }
      } catch (err) {
        if (requestId !== latestRequestIdRef.current) return;
        const details = extractErrorDetails(err);
        setApiProfile(null);
        setErrorState({
          message: details.displayText,
          isNotFound: details.statusCode === 404,
        });
      } finally {
        if (requestId === latestRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [companionId, isAuthenticated, apiProfile],
  );

  useFocusEffect(
    useCallback(() => {
      fetchProfileDetail();
      return () => {
        latestRequestIdRef.current += 1;
      };
    }, [companionId, isAuthenticated]),
  );

  const prevWidthRef = useRef(width);
  useEffect(() => {
    if (activePhotoIndex >= Math.max(1, visiblePhotos.length)) {
      setActivePhotoIndex(0);
      photoScrollRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
    if (viewerIndex >= Math.max(1, visiblePhotos.length)) {
      setViewerIndex(0);
    }
  }, [visiblePhotos.length, activePhotoIndex, viewerIndex]);

  useEffect(() => {
    if (prevWidthRef.current !== width) {
      prevWidthRef.current = width;
      photoScrollRef.current?.scrollToOffset({ offset: activePhotoIndex * width, animated: false });
    }
  }, [width, activePhotoIndex]);

  const handleToggleFavorite = async () => {
    if (!companionId || favoriteLockRef.current) return;
    if (!isAuthenticated) {
      Alert.alert('Sign In Required', 'Please sign in to save companions to your favorites.');
      return;
    }

    favoriteLockRef.current = true;
    const nextState = !isFavorite;
    setIsFavorite(nextState);
    try {
      if (nextState) {
        await discoveryApi.addFavorite(companionId);
      } else {
        await discoveryApi.removeFavorite(companionId);
      }
    } catch (err) {
      setIsFavorite(!nextState);
      const details = extractErrorDetails(err);
      Alert.alert('Favorites Update Failed', details.displayText);
    } finally {
      favoriteLockRef.current = false;
    }
  };

  const handleRequestBooking = () => {
    if (!companionId || !profile) return;
    if (!profile.hasBookableRates) {
      Alert.alert(
        'Pricing Unavailable',
        'This companion has not published valid bookable service rates yet.',
      );
      return;
    }

    const navigateToBooking = (mode: 'book_now' | 'scheduled') => {
      navigation.navigate('BookingFlowStack', {
        screen: 'BookingActivitySelectScreen',
        params: {
          companionId,
          companionName: profile.name,
          companionCity: profile.city,
          companionServiceCities: profile.serviceCities,
          preselectedActivityId: selectedService?.activityId,
          companionServices: profile.services.map((s) => ({
            id: s.id,
            activityId: s.activityId,
            activity: s.activity,
            hourlyRate: s.hourlyRate,
            icon: s.icon,
          })),
          companionHourlyRate: profile.rawHourlyRate,
          bookingMode: mode,
        },
      });
    };

    if (routeBookingMode === 'book_now' && !profile.isOnline) {
      const buttons: Array<{ text: string; style?: 'cancel' | 'default'; onPress?: () => void }> = [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Find Nearby',
          onPress: () => (navigation as any).navigate('MainTabs', { screen: 'DiscoverTab' }),
        },
      ];
      if (profile.acceptsScheduled) {
        buttons.push({
          text: 'Schedule Later',
          onPress: () => navigateToBooking('scheduled'),
        });
      }
      Alert.alert(
        'Offline for Book Now',
        `${profile.name} is currently offline and cannot accept instant Book Now requests.${profile.acceptsScheduled ? ' You can choose Schedule Later for an upcoming slot instead.' : ''}`,
        buttons,
      );
      return;
    }

    if (!routeBookingMode) {
      if (profile.isOnline && profile.acceptsScheduled) {
        Alert.alert(
          'Choose Booking Mode',
          'Would you like to meet today (within 2 hours) or schedule an upcoming slot?',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Schedule Later', onPress: () => navigateToBooking('scheduled') },
            { text: 'Book Now (Today)', onPress: () => navigateToBooking('book_now') },
          ],
        );
        return;
      }
      if (!profile.isOnline && profile.acceptsScheduled) {
        Alert.alert(
          'Schedule Later Only',
          `${profile.name} is currently offline for instant requests. Continue with Schedule Later to view upcoming slots?`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Schedule Later', onPress: () => navigateToBooking('scheduled') },
          ],
        );
        return;
      }
      if (!profile.isOnline) {
        Alert.alert(
          'Currently Unavailable',
          `${profile.name} is offline and not accepting scheduled bookings right now.`,
        );
        return;
      }
      navigateToBooking('book_now');
      return;
    }

    navigateToBooking(routeBookingMode);
  };

  const handleShareProfile = async () => {
    setShowMenuSheet(false);
    if (!profile) return;
    const summaryParts = [
      `Check out ${profile.name} on CoBuddy`,
      profile.city ? `Location: ${profile.city}` : '',
      profile.hasBookableRates && profile.startingRate
        ? `Rates from ₹${profile.startingRate.toLocaleString('en-IN')}/hr`
        : '',
    ].filter(Boolean);
    try {
      await Share.share({ message: summaryParts.join(' • ') });
    } catch {
      // System share cancelled
    }
  };

  const handleReportProfile = () => {
    setShowMenuSheet(false);
    if (!companionId || !profile) return;
    if (!isAuthenticated) {
      Alert.alert('Sign In Required', 'Please sign in to report a safety concern.');
      return;
    }
    (navigation as any).navigate('SafetySupportStack', {
      screen: 'IncidentReportScreen',
      params: {
        companionId,
        companionName: profile.name,
      },
    });
  };

  const handleBlockProfile = () => {
    setShowMenuSheet(false);
    if (!profile) return;
    if (!isAuthenticated) {
      Alert.alert('Sign In Required', 'Please sign in to block a companion.');
      return;
    }
    setTimeout(() => {
      Alert.alert(
        t('blockUserTitle', 'Block User'),
        t(
          'blockUserConfirm',
          "Are you sure you want to block {{name}}? You won't be able to request bookings or send messages to them.",
          { name: profile.name },
        ),
        [
          { text: t('cancel', 'Cancel'), style: 'cancel' },
          {
            text: t('block', 'Block'),
            style: 'destructive',
            onPress: async () => {
              if (!companionId) {
                Alert.alert(
                  t('blockFailedTitle', 'Block failed'),
                  t('blockFailedMessage', 'This profile is unavailable. Please return to Discover and try again.'),
                );
                return;
              }
              try {
                await accountApi.blockUser(companionId);
                clearDiscoveryScreenCache();
                Alert.alert(
                  t('blockedTitle', 'Blocked'),
                  t('blockedMessage', '{{name}} has been blocked.', { name: profile.name }),
                  [{ text: t('okBtn', 'OK'), onPress: () => smartGoBack('DiscoverTab') }],
                );
              } catch (err) {
                Alert.alert(t('blockFailedTitle', 'Block failed'), extractErrorDetails(err).displayText);
              }
            },
          },
        ],
      );
    }, 250);
  };

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: false },
  );

  const headerHeightEstimate = heroPhotoHeight + 150;
  const headerOpacity = scrollY.interpolate({
    inputRange: [0, Math.max(1, headerHeightEstimate - 100), Math.max(2, headerHeightEstimate - 50)],
    outputRange: [0, 0, 1],
    extrapolate: 'clamp',
  });

  const onMomentumScrollEnd = (
    event: import('react-native').NativeSyntheticEvent<import('react-native').NativeScrollEvent>,
  ) => {
    const count = Math.max(1, visiblePhotos.length);
    const index = Math.max(
      0,
      Math.min(count - 1, Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width))),
    );
    setActivePhotoIndex(index);
  };

  if (loading && !profile) {
    return (
      <View style={[styles.container, styles.centerState, { paddingTop: insets.top }]}>
        <TouchableOpacity
          style={[styles.iconCircle, { position: 'absolute', top: insets.top + 12, left: insets.left + 16 }]}
          onPress={() => smartGoBack('DiscoverTab')}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <ActivityIndicator size="large" color={_tc.primary} />
        <Text style={styles.stateMuted}>Loading companion profile…</Text>
      </View>
    );
  }

  if (!profile) {
    const isNotFound = errorState?.isNotFound ?? true;
    return (
      <View
        style={[
          styles.container,
          styles.centerState,
          { paddingHorizontal: 24, paddingTop: insets.top, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.errorIconCircle}>
          <Icon
            name={isNotFound ? 'account-search-outline' : 'wifi-alert'}
            size={42}
            color={isNotFound ? _tc.primary : _tc.error}
          />
        </View>
        <Text style={styles.errorTitle}>
          {isNotFound ? 'Companion Unavailable' : 'Could Not Load Profile'}
        </Text>
        <Text style={styles.errorBody}>
          {errorState?.message || 'This companion profile is currently unavailable or does not exist.'}
        </Text>
        <View style={styles.errorActionsRow}>
          <TouchableOpacity
            style={styles.secondaryActionBtn}
            onPress={() => smartGoBack('DiscoverTab')}
            accessibilityRole="button"
            accessibilityLabel={t('a11yGoBack', 'Go back')}
          >
            <Text style={styles.secondaryActionText}>Go Back</Text>
          </TouchableOpacity>
          {!isNotFound && (
            <TouchableOpacity
              style={styles.requestBtn}
              onPress={() => fetchProfileDetail()}
              accessibilityRole="button"
              accessibilityLabel="Retry loading companion profile"
            >
              <Text style={styles.requestBtnText}>Retry</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  const displayedReviewItems = expandedReviews
    ? profile.reviews.items
    : profile.reviews.items.slice(0, 3);
  const footerRateValue = selectedService ? selectedService.hourlyRate : profile.startingRate;

  return (
    <View style={styles.container}>
      <Animated.ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchProfileDetail({ isPullRefresh: true })}
            tintColor={_tc.primary}
            colors={[_tc.primary]}
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(bottomBarHeight + 28, 140 + insets.bottom) },
        ]}
      >
        {/* Edge-to-Edge Hero */}
        <View style={styles.heroContainer}>
          <View style={[styles.heroPhotoStage, { height: heroPhotoHeight }]}>
            {visiblePhotos.length === 0 ? (
              <View style={[styles.heroFallback, { width, height: heroPhotoHeight }]}>
                <View style={styles.heroFallbackRing}>
                  <Text style={styles.heroFallbackInitial}>
                    {profile.name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.heroFallbackCaption}>Verified Profile</Text>
              </View>
            ) : (
              <FlatList
                ref={photoScrollRef}
                data={visiblePhotos}
                keyExtractor={(item, idx) => `${item}-${idx}`}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                initialNumToRender={2}
                maxToRenderPerBatch={2}
                windowSize={3}
                getItemLayout={(_data, index) => ({
                  length: width,
                  offset: width * index,
                  index,
                })}
                onMomentumScrollEnd={onMomentumScrollEnd}
                renderItem={({ item: photoUrl, index }) => (
                  <TouchableOpacity
                    activeOpacity={0.92}
                    onPress={() => {
                      setViewerIndex(index);
                      setViewerVisible(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`View photo ${index + 1} of ${visiblePhotos.length}`}
                    style={{ width, height: heroPhotoHeight }}
                  >
                    {!loadedPhotoUrls[photoUrl] && (
                      <View style={[styles.heroFallback, StyleSheet.absoluteFill]}>
                        <View style={styles.heroFallbackRing}>
                          <Text style={styles.heroFallbackInitial}>
                            {profile.name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <Text style={styles.heroFallbackCaption}>Verified Profile</Text>
                      </View>
                    )}
                    <Image
                      source={{ uri: photoUrl }}
                      onLoad={() =>
                        setLoadedPhotoUrls((prev) =>
                          prev[photoUrl] ? prev : { ...prev, [photoUrl]: true },
                        )
                      }
                      onError={() =>
                        setFailedPhotoUrls((prev) =>
                          prev[photoUrl] ? prev : { ...prev, [photoUrl]: true },
                        )
                      }
                      style={[
                        styles.heroImage,
                        { width, height: heroPhotoHeight },
                        !loadedPhotoUrls[photoUrl] && styles.heroImageHidden,
                      ]}
                    />
                  </TouchableOpacity>
                )}
              />
            )}

            {visiblePhotos.length > 0 && (
              <>
                <View pointerEvents="none" style={styles.heroTopScrim} />
                <View pointerEvents="none" style={styles.heroBottomScrim} />
              </>
            )}

            {visiblePhotos.length > 1 && (
              <View
                style={[
                  styles.paginationContainer,
                  { left: insets.left + 16, right: insets.right + 16 },
                ]}
                pointerEvents="none"
              >
                <View style={styles.paginationDotsPill}>
                  {visiblePhotos.map((u: string, i: number) => (
                    <View
                      key={`${u}-${i}`}
                      style={[styles.dot, activePhotoIndex === i && styles.paginationActiveDot]}
                    />
                  ))}
                </View>
                <View style={styles.photoCounterPill}>
                  <Icon name="image-multiple-outline" size={12} color="#FFF" />
                  <Text style={styles.photoCounterText}>
                    {activePhotoIndex + 1}/{visiblePhotos.length}
                  </Text>
                </View>
              </View>
            )}
          </View>

          <View
            style={[
              styles.heroOverlay,
              {
                paddingLeft: insets.left + (compactLayout ? 16 : 24),
                paddingRight: insets.right + (compactLayout ? 16 : 24),
              },
            ]}
          >
            <View style={styles.heroDetails}>
              <View style={styles.nameRow}>
                <Text style={[styles.heroName, styles.profileName]} numberOfLines={2}>
                  {profile.age ? `${profile.name}, ${profile.age}` : profile.name}
                </Text>
                {profile.trustScore !== null && (
                  <View style={styles.trustBadge}>
                    <Icon name="shield-check" size={15} color={_tc.onPrimary} />
                    <Text style={styles.trustScore}>{profile.trustScore}</Text>
                  </View>
                )}
              </View>

              {Boolean(profile.tagline) && (
                <Text style={styles.taglineText} numberOfLines={2}>
                  {profile.tagline}
                </Text>
              )}

              {[profile.location, profile.distance].filter(Boolean).length > 0 && (
                <View style={styles.locationMetaRow}>
                  <Icon name="map-marker-outline" size={15} color={_tc.primary} />
                  <Text style={styles.heroSubtitle} numberOfLines={1}>
                    {[profile.location, profile.distance].filter(Boolean).join(' • ')}
                  </Text>
                </View>
              )}

              {!profile.isBookable ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 8,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: _tc.warningSubtle,
                    borderWidth: 1,
                    borderColor: _tc.warning,
                  }}
                  accessibilityRole="alert"
                >
                  <Icon name="clock-alert-outline" size={16} color={_tc.warning} />
                  <Text style={{ flex: 1, fontSize: 12, fontWeight: '600', color: _tc.textPrimary }}>
                    {profile.unavailableReason === 'vacation_mode'
                      ? 'Companion is currently on vacation and unavailable for new bookings.'
                      : profile.unavailableReason === 'no_upcoming_slots'
                        ? 'No upcoming slots available in the next 7 days. Explore other companions.'
                        : profile.unavailableReason === 'scheduled_disabled'
                          ? 'Companion is offline and not accepting scheduled bookings right now.'
                          : 'Companion currently unavailable. New bookings are paused while offline.'}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Browse alternatives"
                    onPress={() => smartGoBack()}
                    style={{ paddingHorizontal: 8, paddingVertical: 4 }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: _tc.primary }}>
                      Browse Alternatives
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : !profile.isOnline && profile.acceptsScheduled ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 8,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: _tc.warningSubtle,
                    borderWidth: 1,
                    borderColor: _tc.primary,
                  }}
                  accessibilityRole="text"
                >
                  <Icon name="calendar-clock-outline" size={16} color={_tc.primary} />
                  <Text style={{ flex: 1, fontSize: 12, fontWeight: '600', color: _tc.textPrimary }}>
                    Offline right now — available for scheduled bookings in the next 7 days.
                  </Text>
                </View>
              ) : null}

              <View style={styles.metaRow}>
                {Boolean(profile.pronouns) && (
                  <Text style={[styles.heroSubtitle, styles.pronouns]}>{profile.pronouns}</Text>
                )}
                <View style={styles.activeStatusRow}>
                  <View
                    style={[
                      styles.activeDot,
                      !profile.isOnline && { backgroundColor: _tc.textSecondary },
                    ]}
                  />
                  <Text
                    style={[
                      styles.activeStatusText,
                      !profile.isOnline && { color: _tc.textSecondary },
                    ]}
                  >
                    {profile.lastActive || (profile.isOnline ? 'Online' : 'Offline')}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        <Modal
          visible={viewerVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setViewerVisible(false)}
        >
          <View style={styles.viewerBackdrop}>
            <View style={[styles.viewerTopBar, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
              <Text style={styles.viewerCounter}>
                {visiblePhotos.length > 0 ? `${viewerIndex + 1} / ${visiblePhotos.length}` : ''}
              </Text>
              <TouchableOpacity
                onPress={() => setViewerVisible(false)}
                style={styles.viewerCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close photo viewer"
              >
                <Icon name="close" size={24} color="#FFF" />
              </TouchableOpacity>
            </View>

            <FlatList
              ref={viewerScrollRef}
              data={visiblePhotos}
              keyExtractor={(item, idx) => `viewer-${item}-${idx}`}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              initialScrollIndex={Math.min(viewerIndex, Math.max(0, visiblePhotos.length - 1))}
              getItemLayout={(_data, index) => ({
                length: width,
                offset: width * index,
                index,
              })}
              onMomentumScrollEnd={(e) => {
                const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
                if (next >= 0 && next < visiblePhotos.length) {
                  setViewerIndex(next);
                  setActivePhotoIndex(next);
                  photoScrollRef.current?.scrollToOffset({ offset: next * width, animated: false });
                }
              }}
              renderItem={({ item: photoUrl }) => (
                <View style={[styles.viewerSlide, { width, height: height * 0.78 }]}>
                  <Image
                    source={{ uri: photoUrl }}
                    resizeMode="contain"
                    style={{ width, height: height * 0.78 }}
                  />
                </View>
              )}
            />

            {visiblePhotos.length > 1 && (
              <View style={[styles.viewerDotsRow, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
                {visiblePhotos.map((u: string, i: number) => (
                  <View
                    key={`vdot-${u}-${i}`}
                    style={[styles.dot, viewerIndex === i && styles.paginationActiveDot]}
                  />
                ))}
              </View>
            )}
          </View>
        </Modal>

        {/* Content Body */}
        <View
          style={[
            styles.contentBody,
            { paddingLeft: insets.left + 16, paddingRight: insets.right + 16 },
          ]}
        >
          {/* Quick Stats Row */}
          <View style={[styles.statsRow, compactLayout && styles.stackedRow]}>
            <View style={styles.statItem}>
              <Icon name="star" size={22} color={_tc.primary} />
              <Text style={styles.statValue}>
                {profile.reviews.count > 0 ? profile.reviews.average : 'New'}
              </Text>
              <Text style={styles.statLabel}>
                {profile.reviews.count} {t('statReviews', 'Reviews')}
              </Text>
            </View>
            <View style={[styles.statDivider, compactLayout && styles.stackedDivider]} />
            <View style={styles.statItem}>
              <Icon name="check-decagram" size={22} color={_tc.success} />
              <Text style={styles.statValue}>{profile.completedSessions}</Text>
              <Text style={styles.statLabel}>{t('statSessions', 'Sessions')}</Text>
            </View>
            <View style={[styles.statDivider, compactLayout && styles.stackedDivider]} />
            <View style={styles.statItem}>
              <Icon
                name={profile.isOnline ? 'lightning-bolt' : 'clock-outline'}
                size={22}
                color={profile.isOnline ? _tc.primary : _tc.textSecondary}
              />
              <Text style={styles.statValue}>
                {profile.responseRate !== null
                  ? `${profile.responseRate}%`
                  : profile.isOnline
                    ? 'Active'
                    : 'Away'}
              </Text>
              <Text style={styles.statLabel}>
                {profile.responseRate !== null ? t('statResponse', 'Response') : 'Status'}
              </Text>
            </View>
          </View>

          {/* About Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>
              {t('aboutName', 'About {{name}}', { name: profile.name })}
            </Text>
            {profile.bio ? (
              <Text style={styles.bioText}>{profile.bio}</Text>
            ) : (
              <Text style={styles.emptySectionText}>Bio has not been added yet.</Text>
            )}

            {profile.languages.length + profile.hobbies.length + profile.personality.length > 0 && (
              <View style={styles.tagsContainer}>
                {profile.languages.map((lang) => (
                  <View key={`lang-${lang}`} style={styles.tag}>
                    <Icon name="translate" size={14} color={_tc.primary} />
                    <Text style={styles.tagText}>{lang}</Text>
                  </View>
                ))}
                {profile.hobbies.map((hobby) => (
                  <View key={`hobby-${hobby}`} style={styles.tag}>
                    <Icon name="star-four-points-outline" size={14} color={_tc.primary} />
                    <Text style={styles.tagText}>{hobby}</Text>
                  </View>
                ))}
                {profile.personality.map((trait) => (
                  <View key={`trait-${trait}`} style={styles.tag}>
                    <Icon name="account-star-outline" size={14} color={_tc.primary} />
                    <Text style={styles.tagText}>{trait}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Services & Pricing Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>{t('servicesPricing', 'Services & Pricing')}</Text>
            {profile.services.length > 0 ? (
              <>
                <Text style={styles.cardHelperText}>
                  Tap a service below to pre-select it for booking.
                </Text>
                {profile.services.map((service) => {
                  const isSelected = selectedService?.activityId === service.activityId;
                  return (
                    <TouchableOpacity
                      key={service.activityId}
                      style={[
                        styles.pricingRow,
                        isSelected && styles.pricingRowSelected,
                      ]}
                      activeOpacity={0.75}
                      onPress={() =>
                        setSelectedServiceId((prev) =>
                          prev === service.activityId ? null : service.activityId,
                        )
                      }
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`${service.activity}, ${service.price}`}
                    >
                      <View style={styles.pricingLeft}>
                        <View
                          style={[
                            styles.pricingIconBox,
                            isSelected && styles.pricingIconBoxSelected,
                          ]}
                        >
                          <Icon
                            name={service.icon}
                            size={19}
                            color={isSelected ? _tc.onPrimary : _tc.primary}
                          />
                        </View>
                        <View style={styles.pricingTextCol}>
                          <Text style={styles.pricingActivity} numberOfLines={2}>
                            {service.activity}
                          </Text>
                          {service.durationMinutes ? (
                            <Text style={styles.pricingSubMeta}>
                              {service.durationMinutes} min standard session
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <View style={styles.pricingRightCol}>
                        <Text style={styles.pricingAmount}>{service.price}</Text>
                        {isSelected && (
                          <Icon name="check-circle" size={16} color={_tc.primary} />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </>
            ) : profile.rawHourlyRate && profile.rawHourlyRate > 0 ? (
              <View style={styles.emptyNoticeBox}>
                <Icon name="tag-off-outline" size={18} color={_tc.textSecondary} />
                <Text style={styles.emptySectionText}>
                  Specific activity categories are not listed yet. Base rate recorded: ₹
                  {profile.rawHourlyRate.toLocaleString('en-IN')}/hr.
                </Text>
              </View>
            ) : (
              <View style={styles.emptyNoticeBox}>
                <Icon name="currency-inr" size={18} color={_tc.textSecondary} />
                <Text style={styles.emptySectionText}>
                  Services and pricing are not published yet.
                </Text>
              </View>
            )}

            {Boolean(profile.travelPreference) && (
              <View style={styles.infoRow}>
                <Icon name="map-marker-distance" size={18} color={_tc.primary} />
                <Text style={styles.infoText}>{profile.travelPreference}</Text>
              </View>
            )}
          </View>

          {/* Compact Availability & Booking Rules Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>{t('availabilityRules', 'Availability & Rules')}</Text>

            {profile.vacationMode.enabled ? (
              <View style={styles.vacationBanner}>
                <Icon name="beach" size={18} color={_tc.primary} />
                <Text style={styles.vacationBannerText}>
                  {profile.scheduleSummary || 'Companion is currently away on scheduled break.'}
                </Text>
              </View>
            ) : null}

            {profile.weeklySchedule.length > 0 ? (
              <View style={styles.scheduleWrap}>
                {profile.weeklySchedule.map((slot) => (
                  <View
                    key={`${slot.day}-${slot.times}`}
                    style={[
                      styles.scheduleRow,
                      !slot.active && styles.scheduleRowInactive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.scheduleDay,
                        !slot.active && styles.scheduleTextMuted,
                      ]}
                    >
                      {slot.day}
                    </Text>
                    <Text
                      style={[
                        styles.scheduleTime,
                        !slot.active && styles.scheduleTextMuted,
                      ]}
                    >
                      {slot.active ? slot.times : 'Unavailable'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : profile.scheduleSummary ? (
              <View style={styles.infoRowCompact}>
                <Icon name="calendar-clock" size={18} color={_tc.primary} />
                <Text style={styles.scheduleSummaryText}>{profile.scheduleSummary}</Text>
              </View>
            ) : (
              <View style={styles.emptyNoticeBox}>
                <Icon name="calendar-blank-outline" size={18} color={_tc.textSecondary} />
                <Text style={styles.emptySectionText}>Availability not shared yet.</Text>
              </View>
            )}

            {profile.rules.length > 0 && (
              <View style={styles.rulesList}>
                {profile.rules.map((rule, idx) => (
                  <View key={`rule-${idx}`} style={styles.ruleRow}>
                    <Icon name="check-circle-outline" size={18} color={_tc.primary} />
                    <Text style={styles.ruleText}>{rule}</Text>
                  </View>
                ))}
              </View>
            )}

            {Boolean(profile.cancellationPolicy) && (
              <View style={[styles.ruleRow, styles.policyRow]}>
                <Icon name="information-outline" size={18} color={_tc.primary} />
                <Text style={styles.policyText}>{profile.cancellationPolicy}</Text>
              </View>
            )}
          </View>

          {/* Trust & Verifications Card */}
          {(profile.verifications.length > 0 || Boolean(profile.memberSince)) && (
            <View style={[styles.card, compactLayout && styles.compactCard]}>
              <Text style={styles.cardTitle}>
                {t('trustVerifications', 'Trust & Verifications')}
              </Text>
              {Boolean(profile.memberSince) && (
                <Text style={styles.mutedText}>
                  {t('memberSince', 'Member since')} {profile.memberSince}
                </Text>
              )}
              {profile.verifications.length > 0 && (
                <View style={styles.verificationList}>
                  {profile.verifications.map((v) => (
                    <View key={v.label} style={styles.verifyItem}>
                      <Icon name={v.icon} size={20} color={v.color} />
                      <Text style={styles.verifyLabel}>
                        {t(VERIFICATION_LABEL_KEYS[v.label] || v.label, v.label)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Reviews Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <View style={styles.reviewHeader}>
              <Text style={[styles.cardTitle, styles.reviewTitle]}>
                {t('reviewsCount', 'Reviews ({{count}})', { count: profile.reviews.count })}
              </Text>
              {profile.reviews.items.length > 3 && (
                <TouchableOpacity
                  onPress={() => setExpandedReviews((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={expandedReviews ? 'Show fewer reviews' : 'Show all reviews'}
                >
                  <Text style={styles.reviewSeeAll}>
                    {expandedReviews ? 'Show Less' : t('reviewSeeAll', 'See All')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {profile.reviews.count === 0 || displayedReviewItems.length === 0 ? (
              <Text style={styles.emptySectionText}>
                No customer reviews yet. Verified reviews appear here after completed sessions.
              </Text>
            ) : (
              displayedReviewItems.map((rev, idx) => (
                <View
                  key={rev.id}
                  style={[
                    styles.reviewBox,
                    idx === displayedReviewItems.length - 1 && {
                      borderBottomWidth: 0,
                      paddingBottom: 0,
                    },
                  ]}
                >
                  <View style={styles.reviewAuthorRow}>
                    <View style={styles.reviewAvatar}>
                      <Text style={styles.reviewAvatarText}>{rev.author.charAt(0)}</Text>
                    </View>
                    <View style={styles.reviewAuthorDetails}>
                      <Text style={styles.reviewAuthor}>{rev.author}</Text>
                      <Text style={styles.reviewDate}>
                        {[rev.date, rev.activity].filter(Boolean).join(' • ')}
                      </Text>
                    </View>
                    {typeof rev.rating === 'number' && (
                      <View style={styles.reviewRatingPill}>
                        <Icon name="star" size={13} color={_tc.primary} />
                        <Text style={styles.reviewRatingText}>{rev.rating}</Text>
                      </View>
                    )}
                  </View>

                  {rev.text ? <Text style={styles.reviewText}>{rev.text}</Text> : null}

                  {rev.highlights.length > 0 && (
                    <View style={styles.reviewHighlightRow}>
                      {rev.highlights.map((tag) => (
                        <View key={`${rev.id}-${tag}`} style={styles.reviewHighlightChip}>
                          <Text style={styles.reviewHighlightText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ))
            )}
          </View>
        </View>
      </Animated.ScrollView>

      {/* Sticky Header */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.stickyHeader,
          {
            height: insets.top + headerContentHeight,
            paddingTop: insets.top,
            paddingLeft: insets.left + 72,
            paddingRight: insets.right + 124,
            opacity: headerOpacity,
          },
        ]}
      >
        <Text style={styles.stickyHeaderTitle} numberOfLines={1} ellipsizeMode="tail">
          {profile.name}
        </Text>
      </Animated.View>

      {/* Floating Header Actions */}
      <View
        style={[
          styles.floatingActions,
          {
            top: insets.top + Math.max(6, (headerContentHeight - 44) / 2),
            left: insets.left + 16,
            right: insets.right + 16,
          },
        ]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={styles.iconCircle}
          onPress={() => smartGoBack('DiscoverTab')}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <TouchableOpacity
            style={styles.iconCircle}
            onPress={handleToggleFavorite}
            accessibilityRole="button"
            accessibilityState={{ selected: isFavorite }}
            accessibilityLabel={
              isFavorite ? 'Remove from favorites' : t('a11yLike', 'Save to favorites')
            }
          >
            <Icon
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={22}
              color={isFavorite ? _tc.error : _tc.textPrimary}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconCircle}
            onPress={() => setShowMenuSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={t('a11yMoreOptions', 'More options')}
          >
            <Icon name="dots-vertical" size={22} color={_tc.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Bottom Sticky Booking Bar */}
      <View
        onLayout={(e) => setBottomBarHeight(e.nativeEvent.layout.height)}
        style={[
          styles.bottomBar,
          compactLayout && styles.stackedRow,
          {
            paddingBottom: Math.max(insets.bottom + 14, 20),
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 16,
          },
        ]}
      >
        <View style={styles.bottomBarLeft}>
          {profile.hasBookableRates && footerRateValue ? (
            <>
              <Text style={styles.bottomPriceLabel} numberOfLines={1}>
                {selectedService ? selectedService.activity : t('starts_from', 'Starts from')}
              </Text>
              <Text style={styles.bottomPriceValue} numberOfLines={1}>
                ₹{footerRateValue.toLocaleString('en-IN')}{' '}
                <Text style={styles.bottomPriceUnit}>{t('hr', '/ hr')}</Text>
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.bottomPriceLabel}>Booking Rate</Text>
              <Text style={styles.bottomUnavailableText}>Pricing unavailable</Text>
            </>
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.requestBtn,
            styles.footerRequestBtn,
            (!profile.hasBookableRates || !profile.isBookable) && styles.requestBtnDisabled,
          ]}
          disabled={!profile.hasBookableRates || !profile.isBookable}
          onPress={handleRequestBooking}
          accessibilityRole="button"
          accessibilityState={{ disabled: !profile.hasBookableRates || !profile.isBookable }}
          accessibilityLabel={t('a11yRequestBooking', 'Request Booking')}
        >
          <Text
            style={[
              styles.requestBtnText,
              (!profile.hasBookableRates || !profile.isBookable) && styles.requestBtnTextDisabled,
            ]}
          >
            {!profile.isBookable
              ? profile.unavailableReason === 'no_upcoming_slots'
                ? 'No Upcoming Slots'
                : 'Unavailable'
              : !profile.isOnline && profile.acceptsScheduled
                ? 'Schedule Booking'
                : t('btn_request', 'Request Booking')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Options Sheet */}
      <AppBottomSheet
        visible={showMenuSheet}
        onClose={() => setShowMenuSheet(false)}
        title={t('title.Options', 'Options')}
        style={{
          maxHeight: height - insets.top - 16,
          paddingLeft: insets.left + 20,
          paddingRight: insets.right + 20,
        }}
      >
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
          <TouchableOpacity
            style={styles.sheetRow}
            activeOpacity={0.7}
            onPress={handleShareProfile}
            accessibilityRole="button"
            accessibilityLabel={t('a11yShareProfile', 'Share Profile')}
          >
            <View style={styles.sheetIconWrap}>
              <Icon name="share-variant-outline" size={20} color={_tc.textPrimary} />
            </View>
            <Text style={styles.sheetRowText}>{t('shareProfile', 'Share Profile')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.sheetRow}
            activeOpacity={0.7}
            onPress={handleReportProfile}
            accessibilityRole="button"
            accessibilityLabel={t('a11yReportName', 'Report {{name}}', { name: profile.name })}
          >
            <View style={styles.sheetIconWrap}>
              <Icon name="flag-outline" size={20} color={_tc.textPrimary} />
            </View>
            <Text style={styles.sheetRowText}>
              {t('reportName', 'Report {{name}}', { name: profile.name })}
            </Text>
          </TouchableOpacity>

          <View style={styles.sheetDivider} />

          <TouchableOpacity
            style={styles.sheetRow}
            activeOpacity={0.7}
            onPress={handleBlockProfile}
            accessibilityRole="button"
            accessibilityLabel={t('a11yBlockName', 'Block {{name}}', { name: profile.name })}
          >
            <View style={[styles.sheetIconWrap, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}>
              <Icon name="block-helper" size={20} color={_tc.error} />
            </View>
            <Text style={[styles.sheetRowText, { color: _tc.error }]}>
              {t('blockName', 'Block {{name}}', { name: profile.name })}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </AppBottomSheet>
    </View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          centerState: {
            justifyContent: 'center',
            alignItems: 'center',
            gap: 12,
          },
          stateMuted: {
            color: _tc.textSecondary,
            fontSize: 15,
            marginTop: 8,
          },
          errorIconCircle: {
            width: 84,
            height: 84,
            borderRadius: 42,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.25)',
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 6,
          },
          errorTitle: {
            color: _tc.textPrimary,
            fontSize: 21,
            fontWeight: '800',
            textAlign: 'center',
          },
          errorBody: {
            color: _tc.textSecondary,
            fontSize: 14,
            lineHeight: 21,
            textAlign: 'center',
            maxWidth: 320,
            marginBottom: 8,
          },
          errorActionsRow: {
            flexDirection: 'row',
            gap: 12,
            marginTop: 8,
          },
          secondaryActionBtn: {
            height: 48,
            paddingHorizontal: 22,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: _tc.hairline,
            justifyContent: 'center',
            alignItems: 'center',
          },
          secondaryActionText: {
            color: _tc.textPrimary,
            fontSize: 15,
            fontWeight: '700',
          },
          scrollView: {
            flex: 1,
          },
          scrollContent: {
            paddingBottom: 140,
          },
          heroContainer: {
            width: '100%',
            minHeight: 350,
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: '#101326',
          },
          heroPhotoStage: {
            width: '100%',
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: '#101326',
          },
          heroImage: {
            resizeMode: 'cover',
          },
          heroImageHidden: {
            opacity: 0,
          },
          heroFallback: {
            backgroundColor: '#12152A',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          },
          heroFallbackRing: {
            width: 108,
            height: 108,
            borderRadius: 54,
            backgroundColor: 'rgba(212, 175, 55, 0.14)',
            borderWidth: 2,
            borderColor: _tc.primary,
            alignItems: 'center',
            justifyContent: 'center',
          },
          heroFallbackInitial: {
            fontSize: 42,
            fontWeight: '800',
            color: _tc.primary,
          },
          heroFallbackCaption: {
            fontSize: 12,
            letterSpacing: 1.2,
            textTransform: 'uppercase',
            color: 'rgba(212, 175, 55, 0.8)',
            fontWeight: '700',
          },
          heroTopScrim: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 96,
            backgroundColor: 'rgba(7,17,31,0.42)',
          },
          heroBottomScrim: {
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: 76,
            backgroundColor: 'rgba(7,17,31,0.58)',
          },
          heroOverlay: {
            position: 'relative',
            width: '100%',
            minHeight: 150,
            backgroundColor: _tc.background,
            justifyContent: 'flex-end',
            paddingTop: 16,
            paddingBottom: 28,
          },
          heroDetails: {
            gap: 6,
          },
          nameRow: {
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          },
          profileName: {
            flexShrink: 1,
          },
          heroName: {
            fontSize: 30,
            fontWeight: '800',
            color: _tc.textPrimary,
            letterSpacing: 0.3,
          },
          taglineText: {
            color: _tc.primary,
            fontSize: 15,
            fontWeight: '600',
          },
          locationMetaRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
          },
          heroSubtitle: {
            color: _tc.textSecondary,
            fontSize: 15,
            fontWeight: '500',
            flexShrink: 1,
          },
          pronouns: {
            fontSize: 14,
            opacity: 0.85,
            marginRight: 10,
          },
          metaRow: {
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 4,
            flexWrap: 'wrap',
          },
          activeStatusRow: {
            flexDirection: 'row',
            alignItems: 'center',
          },
          activeDot: {
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: _tc.success,
            marginRight: 6,
          },
          activeStatusText: {
            color: _tc.success,
            fontSize: 13,
            fontWeight: '600',
          },
          trustBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: _tc.primary,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 16,
          },
          trustScore: {
            color: _tc.onPrimary,
            fontWeight: 'bold',
            fontSize: 13,
            marginLeft: 4,
          },
          paginationContainer: {
            position: 'absolute',
            bottom: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          },
          paginationDotsPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 14,
            backgroundColor: 'rgba(7,17,31,0.72)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.16)',
          },
          photoCounterPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 14,
            backgroundColor: 'rgba(7,17,31,0.72)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.16)',
          },
          photoCounterText: {
            color: '#FFF',
            fontSize: 12,
            fontWeight: '700',
          },
          viewerBackdrop: {
            flex: 1,
            backgroundColor: '#05070E',
            justifyContent: 'space-between',
          },
          viewerTopBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingBottom: 8,
          },
          viewerCounter: {
            color: '#FFF',
            fontSize: 15,
            fontWeight: '700',
          },
          viewerCloseBtn: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: _tc.subtleTint,
            alignItems: 'center',
            justifyContent: 'center',
          },
          viewerSlide: {
            alignItems: 'center',
            justifyContent: 'center',
          },
          viewerDotsRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            paddingTop: 12,
          },
          dot: {
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: 'rgba(255,255,255,0.45)',
          },
          paginationActiveDot: {
            backgroundColor: _tc.primary,
            width: 20,
          },
          contentBody: {
            padding: 16,
            marginTop: -16,
          },
          statsRow: {
            flexDirection: 'row',
            backgroundColor: _tc.surface,
            borderRadius: 20,
            padding: 16,
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.2)',
            elevation: 6,
          },
          stackedRow: {
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: 12,
          },
          stackedDivider: {
            width: '100%',
            height: 1,
          },
          statItem: {
            alignItems: 'center',
            flex: 1,
            paddingHorizontal: 4,
          },
          statDivider: {
            width: 1,
            height: 40,
            backgroundColor: _tc.subtleTint,
          },
          statValue: {
            fontSize: 18,
            fontWeight: '800',
            color: _tc.textPrimary,
            marginTop: 5,
            textAlign: 'center',
          },
          statLabel: {
            fontSize: 11,
            color: _tc.textSecondary,
            marginTop: 3,
            textTransform: 'uppercase',
            letterSpacing: 0.8,
            fontWeight: '600',
            textAlign: 'center',
          },
          card: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            padding: 20,
            marginBottom: 16,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.14)',
            elevation: 4,
          },
          compactCard: {
            padding: 16,
          },
          cardTitle: {
            fontSize: 19,
            fontWeight: '800',
            color: _tc.textPrimary,
            marginBottom: 12,
          },
          cardHelperText: {
            color: _tc.textSecondary,
            fontSize: 12,
            marginBottom: 10,
          },
          bioText: {
            fontSize: 15,
            lineHeight: 23,
            color: _tc.textSecondary,
            marginBottom: 14,
          },
          emptySectionText: {
            color: _tc.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            flexShrink: 1,
          },
          emptyNoticeBox: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: _tc.subtleTint,
            padding: 12,
            borderRadius: 12,
          },
          tagsContainer: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
          },
          tag: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(212, 175, 55, 0.08)',
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.2)',
            gap: 6,
          },
          tagText: {
            color: _tc.textPrimary,
            fontSize: 13,
            fontWeight: '500',
          },
          pricingRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            padding: 12,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: _tc.hairline,
            backgroundColor: _tc.subtleTint,
            marginBottom: 10,
          },
          pricingRowSelected: {
            borderColor: _tc.primary,
            backgroundColor: 'rgba(212, 175, 55, 0.09)',
          },
          pricingLeft: {
            flexDirection: 'row',
            alignItems: 'center',
            flex: 1,
            paddingRight: 8,
          },
          pricingIconBox: {
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: 'rgba(212, 175, 55, 0.12)',
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 12,
            flexShrink: 0,
          },
          pricingIconBoxSelected: {
            backgroundColor: _tc.primary,
          },
          pricingTextCol: {
            flex: 1,
          },
          pricingActivity: {
            fontSize: 15,
            color: _tc.textPrimary,
            fontWeight: '600',
          },
          pricingSubMeta: {
            fontSize: 12,
            color: _tc.textSecondary,
            marginTop: 2,
          },
          pricingRightCol: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
          },
          pricingAmount: {
            fontSize: 15,
            fontWeight: '800',
            color: _tc.primary,
          },
          infoRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            marginTop: 10,
            gap: 8,
          },
          infoRowCompact: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            marginBottom: 8,
          },
          infoText: {
            color: _tc.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            flex: 1,
          },
          vacationBanner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: 'rgba(212, 175, 55, 0.12)',
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.35)',
            borderRadius: 12,
            padding: 12,
            marginBottom: 12,
          },
          vacationBannerText: {
            color: _tc.primary,
            fontSize: 13,
            fontWeight: '600',
            flex: 1,
          },
          scheduleWrap: {
            gap: 8,
            marginBottom: 12,
          },
          scheduleRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: _tc.subtleTint,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 10,
          },
          scheduleRowInactive: {
            opacity: 0.55,
          },
          scheduleDay: {
            color: _tc.textPrimary,
            fontWeight: '700',
            fontSize: 14,
          },
          scheduleTime: {
            color: _tc.primary,
            fontWeight: '600',
            fontSize: 13,
          },
          scheduleTextMuted: {
            color: _tc.textSecondary,
          },
          scheduleSummaryText: {
            color: _tc.textPrimary,
            fontSize: 14,
            fontWeight: '600',
            flex: 1,
          },
          rulesList: {
            marginTop: 10,
            gap: 10,
          },
          ruleRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 10,
          },
          ruleText: {
            color: _tc.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            flex: 1,
          },
          policyRow: {
            marginTop: 12,
            paddingTop: 12,
            borderTopWidth: 1,
            borderTopColor: _tc.hairline,
          },
          policyText: {
            color: _tc.textSecondary,
            fontSize: 13,
            lineHeight: 19,
            flex: 1,
          },
          mutedText: {
            color: _tc.textSecondary,
            fontSize: 13,
            marginBottom: 12,
          },
          verificationList: {
            gap: 10,
          },
          verifyItem: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          },
          verifyLabel: {
            color: _tc.textPrimary,
            fontSize: 14,
            fontWeight: '500',
          },
          reviewHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          },
          reviewTitle: {
            flex: 1,
            marginBottom: 0,
            marginRight: 12,
          },
          reviewSeeAll: {
            color: _tc.primary,
            fontWeight: '700',
            fontSize: 14,
          },
          reviewBox: {
            paddingVertical: 14,
            borderBottomWidth: 1,
            borderBottomColor: _tc.hairline,
          },
          reviewAuthorRow: {
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 8,
          },
          reviewAvatar: {
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: 'rgba(212, 175, 55, 0.14)',
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 10,
          },
          reviewAvatarText: {
            color: _tc.primary,
            fontSize: 15,
            fontWeight: 'bold',
          },
          reviewAuthorDetails: {
            flex: 1,
          },
          reviewAuthor: {
            color: _tc.textPrimary,
            fontWeight: '700',
            fontSize: 14,
          },
          reviewDate: {
            color: _tc.textSecondary,
            fontSize: 12,
            marginTop: 2,
          },
          reviewRatingPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: 'rgba(212, 175, 55, 0.12)',
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 10,
          },
          reviewRatingText: {
            color: _tc.primary,
            fontWeight: '700',
            fontSize: 12,
          },
          reviewText: {
            color: _tc.textSecondary,
            fontSize: 14,
            lineHeight: 21,
          },
          reviewHighlightRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
            marginTop: 8,
          },
          reviewHighlightChip: {
            backgroundColor: _tc.subtleTint,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 10,
          },
          reviewHighlightText: {
            color: _tc.textSecondary,
            fontSize: 12,
          },
          sheetScroll: {
            maxHeight: 420,
          },
          sheetContent: {
            paddingBottom: 24,
          },
          sheetRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 14,
          },
          sheetIconWrap: {
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: _tc.subtleTint,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 16,
          },
          sheetRowText: {
            fontSize: 16,
            color: _tc.textPrimary,
            fontWeight: '500',
          },
          sheetDivider: {
            height: 1,
            backgroundColor: _tc.border,
            marginVertical: 8,
          },
          stickyHeader: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            backgroundColor: _tc.surface,
            justifyContent: 'center',
            alignItems: 'center',
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
            zIndex: 10,
          },
          stickyHeaderTitle: {
            color: _tc.textPrimary,
            fontSize: 17,
            fontWeight: 'bold',
          },
          floatingActions: {
            position: 'absolute',
            left: 16,
            right: 16,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            zIndex: 20,
          },
          iconCircle: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: _tc.glassBg,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.25)',
            justifyContent: 'center',
            alignItems: 'center',
          },
          bottomBar: {
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: _tc.surface,
            borderTopWidth: 1,
            borderTopColor: 'rgba(212, 175, 55, 0.28)',
            flexDirection: 'row',
            alignItems: 'center',
            paddingTop: 14,
            elevation: 24,
          },
          bottomBarLeft: {
            flex: 1,
            paddingRight: 12,
          },
          bottomPriceLabel: {
            color: _tc.textSecondary,
            fontSize: 12,
            fontWeight: '600',
            letterSpacing: 0.4,
            textTransform: 'uppercase',
          },
          bottomPriceValue: {
            color: _tc.primary,
            fontSize: 22,
            fontWeight: '800',
            marginTop: 2,
          },
          bottomPriceUnit: {
            fontSize: 14,
            color: _tc.textSecondary,
            fontWeight: '500',
          },
          bottomUnavailableText: {
            color: _tc.textSecondary,
            fontSize: 15,
            fontWeight: '700',
            marginTop: 2,
          },
          footerRequestBtn: {
            flexShrink: 0,
          },
          requestBtn: {
            backgroundColor: _tc.primary,
            paddingHorizontal: 26,
            height: 50,
            borderRadius: 25,
            justifyContent: 'center',
            alignItems: 'center',
            elevation: 6,
          },
          requestBtnDisabled: {
            backgroundColor: _tc.subtleTint,
            elevation: 0,
          },
          requestBtnText: {
            color: _tc.onPrimary,
            fontSize: 16,
            fontWeight: '800',
            letterSpacing: 0.3,
          },
          requestBtnTextDisabled: {
            color: 'rgba(255,255,255,0.45)',
          },
        });
