import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, useWindowDimensions, Animated, Alert, ActivityIndicator, Share, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import { discoveryApi, accountApi, CompanionDetail as CompanionDetailType } from '../../services/api';

import { NativeStackNavigationProp } from '@react-navigation/native-stack';

const VERIFICATION_LABEL_KEYS: Record<string, string> = {
  'ID Verified': 'badges.id_verified',
  'Phone Verified': 'badges.phone_verified',
  'Background Checked': 'badges.background_checked',
};

import { RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../types/navigation';

const EMPTY_REVIEWS = { average: 5.0, count: 0, categories: { punctuality: 5.0, communication: 5.0, behavior: 5.0 }, items: [] };

export const CompanionProfileScreen = ({ route }: { route: RouteProp<RootStackParamList, 'CompanionProfileScreen'> }) => {
  const { companionId } = route?.params || {};
  const { t } = useTranslation(['companionProfile']);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const availableWidth = width - insets.left - insets.right;
  const compactLayout = availableWidth / Math.max(fontScale, 1) < 360;
  const heroPhotoHeight = Math.max(200, Math.min(height * 0.3, 360));
  const headerContentHeight = Math.max(60, 28 * fontScale + 16);
  const [heroHeight, setHeroHeight] = useState(heroPhotoHeight + 175);
  const photoScrollRef = useRef<ScrollView>(null);
  const [loading, setLoading] = useState(true);
  const [apiProfile, setApiProfile] = useState<CompanionDetailType | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<Record<number, boolean>>({});
  const [showMenuSheet, setShowMenuSheet] = useState(false);

  const profile = apiProfile
    ? {
        ...apiProfile,
        name: apiProfile.name || apiProfile.displayName || 'Companion',
        age: (apiProfile as any).age ?? '',
        location: apiProfile.location || apiProfile.city || '',
        distance: apiProfile.distance || '',
        pronouns: apiProfile.pronouns || '',
        lastActive: apiProfile.lastActive || (apiProfile.isOnline ? 'Online' : 'Recently active'),
        responseTime: apiProfile.responseTime || 'Under 1 hr',
        completedSessions: (apiProfile as any).completedSessions ?? (apiProfile as any).totalSessions ?? 0,
        trustScore: (apiProfile as any).trustScore ?? (apiProfile.rating ? Math.round(apiProfile.rating * 20) : 95),
        photos: (() => {
          const candidates = [
            apiProfile.photoUrl,
            ...(Array.isArray(apiProfile.photos) ? apiProfile.photos : []),
            ...(Array.isArray((apiProfile as any).galleryPhotos) ? (apiProfile as any).galleryPhotos : []),
          ];
          const seen = new Set<string>();
          const extracted: string[] = [];
          for (const p of candidates) {
            const url = typeof p === 'string' ? p.trim() : String(p?.url || '').trim();
            if (url && !seen.has(url)) {
              seen.add(url);
              extracted.push(url);
            }
          }
          return extracted;
        })(),
        languages: (apiProfile.languages || []).map((l: any) => (typeof l === 'string' ? l : l?.language || '')).filter(Boolean),
        personality: (apiProfile.personality || []).map((p: any) => (typeof p === 'string' ? p : p?.name || p?.label || '')).filter(Boolean),
        hobbies: (apiProfile.hobbies || []).map((h: any) => (typeof h === 'string' ? h : h?.name || h?.label || '')).filter(Boolean),
        rules: apiProfile.rules || [],
        pricing:
          apiProfile.pricing && apiProfile.pricing.length > 0
            ? apiProfile.pricing
            : [
                {
                  activity: 'Experience',
                  price: `₹${(apiProfile as any).hourlyRate || (apiProfile as any).rate || '750'}`,
                  icon: 'coffee-outline',
                },
              ],
        verifications: apiProfile.verifications || [
          { label: 'ID Verified', icon: 'badge-account-horizontal-outline', color: '#10B981' },
          { label: 'Phone Verified', icon: 'phone-check-outline', color: '#10B981' },
        ],
        reviews: apiProfile.reviews || EMPTY_REVIEWS,
      }
    : null;

  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    photoScrollRef.current?.scrollTo({ x: activePhotoIndex * width, animated: false });
  }, [activePhotoIndex, width]);

  const handleToggleFavorite = async () => {
    if (!companionId) return;
    const nextState = !isFavorite;
    setIsFavorite(nextState);
    try {
      if (nextState) {
        await discoveryApi.addFavorite(companionId);
      } else {
        await discoveryApi.removeFavorite(companionId);
      }
    } catch {
      setIsFavorite(!nextState);
    }
  };

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setApiProfile(null);
    setActivePhotoIndex(0);
    setFailedPhotos({});
    const fetchDetail = async () => {
      if (!companionId) {
        setLoading(false);
        return;
      }
      try {
        const [dataRes, favsRes] = await Promise.allSettled([
          discoveryApi.getCompanionDetail(companionId),
          discoveryApi.getFavorites(),
        ]);
        if (isMounted && dataRes.status === 'fulfilled' && dataRes.value) {
          setApiProfile(dataRes.value);
        } else if (isMounted) {
          // Never keep a previous profile visible after a blocked/removed profile returns 404.
          setApiProfile(null);
        }
        if (isMounted && favsRes.status === 'fulfilled' && Array.isArray(favsRes.value)) {
          setIsFavorite(favsRes.value.some((f: any) => f.id === companionId));
        }
      } catch {
        // Fallback to mock profile
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchDetail();
    return () => {
      isMounted = false;
    };
  }, [companionId]);

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: false } // Need false for backgroundColor/opacity interpolation if used on non-transform
  );

  const headerOpacity = scrollY.interpolate({
    inputRange: [0, Math.max(1, heroHeight - 100), Math.max(2, heroHeight - 50)],
    outputRange: [0, 0, 1],
    extrapolate: 'clamp',
  });

  const onMomentumScrollEnd = (event: import('react-native').NativeSyntheticEvent<import('react-native').NativeScrollEvent>) => {
    const index = Math.max(0, Math.min((profile?.photos.length || 1) - 1, Math.round(event.nativeEvent.contentOffset.x / width)));
    setActivePhotoIndex(index);
  };

  // Instant render — no fake skeleton blocking screen

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Icon name="account-search-outline" size={64} color={theme.colors.textSecondary} style={{ marginBottom: 16 }} />
        <Text style={[styles.heroName, { fontSize: 20, textAlign: 'center', marginBottom: 8 }]}>Companion Not Found</Text>
        <Text style={{ color: theme.colors.textSecondary, textAlign: 'center', marginBottom: 24 }}>
          This companion profile is currently unavailable or does not exist.
        </Text>
        <TouchableOpacity
          style={styles.requestBtn}
          onPress={() => smartGoBack('DiscoverTab')}>
          <Text style={styles.requestBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      
      {/* Edge-to-Edge Hero Image */}
      <Animated.ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 120 + insets.bottom }]}
      >
        <View style={styles.heroContainer} onLayout={event => setHeroHeight(event.nativeEvent.layout.height)}>
          <Animated.ScrollView
            ref={photoScrollRef}
            style={StyleSheet.absoluteFill}
            horizontal 
            pagingEnabled 
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onMomentumScrollEnd}
          >
            {profile.photos.length === 0 ? (
              <View style={[styles.heroFallback, { width, height: heroHeight }]}>
                <View style={styles.heroFallbackRing}>
                  <Text style={styles.heroFallbackInitial}>{profile.name.charAt(0).toUpperCase()}</Text>
                </View>
              </View>
            ) : (
              profile.photos.map((photo: string, index: number) =>
                failedPhotos[index] ? (
                  <View key={index} style={[styles.heroFallback, { width, height: heroHeight }]}>
                    <View style={styles.heroFallbackRing}>
                      <Text style={styles.heroFallbackInitial}>{profile.name.charAt(0).toUpperCase()}</Text>
                    </View>
                  </View>
                ) : (
                  <Image
                    key={index}
                    source={{ uri: photo }}
                    onError={() => setFailedPhotos(prev => ({ ...prev, [index]: true }))}
                    style={[styles.heroImage, { width, height: heroHeight }]}
                  />
                ),
              )
            )}
          </Animated.ScrollView>
          
          {/* Layered scrims for smooth top/bottom transition and high contrast */}
          <View pointerEvents="none" style={styles.heroTopScrim} />
          <View pointerEvents="none" style={styles.heroScrimUpper} />
          <View pointerEvents="none" style={styles.heroScrimMid} />
          <View style={[styles.heroOverlay, {
            marginTop: heroPhotoHeight,
            paddingLeft: insets.left + (compactLayout ? 16 : 24),
            paddingRight: insets.right + (compactLayout ? 16 : 24),
          }]}>
            <View style={styles.heroDetails}>
              <View style={styles.nameRow}>
                <Text style={[styles.heroName, styles.profileName]}>
                  {profile.age ? `${profile.name}, ${profile.age}` : profile.name}
                </Text>
                <View style={styles.trustBadge}>
                  <Icon name="shield-check" size={16} color={theme.colors.background} />
                  <Text style={styles.trustScore}>{profile.trustScore}</Text>
                </View>
              </View>
              {[profile.location, profile.distance].map(v => String(v || '').trim()).filter(Boolean).length > 0 && (
                <Text style={styles.heroSubtitle}>
                  {[profile.location, profile.distance].map(v => String(v || '').trim()).filter(Boolean).join(' • ')}
                </Text>
              )}
              
              <View style={styles.metaRow}>
                {Boolean(profile.pronouns) && (
                  <Text style={[styles.heroSubtitle, styles.pronouns]}>{profile.pronouns}</Text>
                )}
                <View style={styles.activeStatusRow}>
                  <View style={styles.activeDot} />
                  <Text style={styles.activeStatusText}>{profile.lastActive}</Text>
                </View>
              </View>
            </View>
          </View>

          {profile.photos.length > 1 && (
            <View style={[styles.paginationContainer, { left: insets.left + 24, right: insets.right + 24 }]} pointerEvents="none">
              {profile.photos.map((_: string, i: number) => (
                <View key={i} style={[styles.dot, activePhotoIndex === i && styles.paginationActiveDot]} />
              ))}
            </View>
          )}
        </View>

        {/* Content Body */}
        <View style={[styles.contentBody, { paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
          
          {/* Quick Stats Row */}
          <View style={[styles.statsRow, compactLayout && styles.stackedRow]}>
            <View style={styles.statItem}>
              <Icon name="star" size={24} color={theme.colors.primary} />
              <Text style={styles.statValue}>{profile.reviews.average}</Text>
              <Text style={styles.statLabel}>{profile.reviews.count} {t('statReviews', 'Reviews')}</Text>
            </View>
            <View style={[styles.statDivider, compactLayout && styles.stackedDivider]} />
            <View style={styles.statItem}>
              <Icon name="check-decagram" size={24} color={theme.colors.success} />
              <Text style={styles.statValue}>{profile.completedSessions}</Text>
              <Text style={styles.statLabel}>{t('statSessions', 'Sessions')}</Text>
            </View>
            <View style={[styles.statDivider, compactLayout && styles.stackedDivider]} />
            <View style={styles.statItem}>
              <Icon name="clock-fast" size={24} color={theme.colors.textSecondary} />
              <Text style={styles.statValue}>{profile.responseTime}</Text>
              <Text style={styles.statLabel}>{t('statResponse', 'Response')}</Text>
            </View>
          </View>

          {/* About Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>{t('aboutName', 'About {{name}}', { name: profile.name })}</Text>
            <Text style={styles.bioText}>{profile.bio}</Text>
            
            <View style={styles.tagsContainer}>
              {profile.languages.map(lang => (
                <View key={lang} style={styles.tag}>
                  <Icon name="translate" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.tagText}>{lang}</Text>
                </View>
              ))}
              {profile.hobbies.map(hobby => (
                <View key={hobby} style={styles.tag}>
                  <Icon name="heart-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.tagText}>{hobby}</Text>
                </View>
              ))}
              {profile.personality.map(trait => (
                <View key={trait} style={styles.tag}>
                  <Icon name="account-star-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.tagText}>{trait}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Services & Pricing Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>{t('servicesPricing', 'Services & Pricing')}</Text>
            {profile.pricing.map((p, idx) => (
              <View key={idx} style={styles.pricingRow}>
                <View style={styles.pricingLeft}>
                  <View style={styles.pricingIconBox}>
                    <Icon name={p.icon} size={20} color={theme.colors.primary} />
                  </View>
                  <Text style={styles.pricingActivity}>{p.activity}</Text>
                </View>
                <Text style={styles.pricingAmount}>{p.price}</Text>
              </View>
            ))}
            <View style={styles.infoRow}>
              <Icon name="map-marker-distance" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.infoText}>{profile.travelPreference}</Text>
            </View>
          </View>

          {/* Availability & Rules Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>{t('availabilityRules', 'Availability & Rules')}</Text>
            <View style={[styles.infoRow, { marginBottom: 16 }]}>
              <Icon name="calendar-clock" size={20} color={theme.colors.textSecondary} />
              <Text style={[styles.infoText, { color: theme.colors.textPrimary, fontWeight: 'bold' }]}>
                {profile.schedule}
              </Text>
            </View>
            
            {profile.rules.map((rule, idx) => (
              <View key={idx} style={styles.ruleRow}>
                <Icon name="check-circle-outline" size={18} color={theme.colors.textSecondary} />
                <Text style={styles.ruleText}>{rule}</Text>
              </View>
            ))}

            <View style={[styles.ruleRow, { marginTop: 8 }]}>
              <Icon name="information-outline" size={18} color={theme.colors.error} />
              <Text style={[styles.ruleText, { color: theme.colors.error }]}>{profile.cancellationPolicy}</Text>
            </View>
          </View>

          {/* Verifications Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <Text style={styles.cardTitle}>{t('trustVerifications', 'Trust & Verifications')}</Text>
            <Text style={styles.mutedText}>{t('memberSince', 'Member since')} {profile.memberSince}</Text>
            <View style={styles.verificationList}>
              {profile.verifications.map((v, idx) => (
                <View key={idx} style={styles.verifyItem}>
                  <Icon name={v.icon} size={20} color={v.color} />
                  <Text style={styles.verifyLabel}>{t(VERIFICATION_LABEL_KEYS[v.label] || v.label, v.label)}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Reviews Card */}
          <View style={[styles.card, compactLayout && styles.compactCard]}>
            <View style={styles.reviewHeader}>
              <Text style={[styles.cardTitle, styles.reviewTitle]}>{t('reviewsCount', 'Reviews ({{count}})', { count: profile.reviews.count })}</Text>
              <Text style={styles.reviewSeeAll}>{t('reviewSeeAll', 'See All')}</Text>
            </View>
            
            <View style={[styles.reviewScoresGrid, compactLayout && styles.stackedRow]}>
              <View style={styles.reviewScoreItem}>
                <Text style={styles.reviewScoreLabel}>{t('punctuality', 'Punctuality')}</Text>
                <Text style={styles.reviewScoreValue}>{profile.reviews.categories?.punctuality ?? 4.9}</Text>
              </View>
              <View style={styles.reviewScoreItem}>
                <Text style={styles.reviewScoreLabel}>{t('communication', 'Communication')}</Text>
                <Text style={styles.reviewScoreValue}>{profile.reviews.categories?.communication ?? 5.0}</Text>
              </View>
              <View style={styles.reviewScoreItem}>
                <Text style={styles.reviewScoreLabel}>{t('behavior', 'Behavior')}</Text>
                <Text style={styles.reviewScoreValue}>{profile.reviews.categories?.behavior ?? 4.8}</Text>
              </View>
            </View>

            {(profile.reviews.items || []).map((rev, idx) => (
              <View key={rev.id} style={[styles.reviewBox, idx === (profile.reviews.items?.length || 1) - 1 && { borderBottomWidth: 0, paddingBottom: 0 }]}>
                <View style={styles.reviewAuthorRow}>
                  <View style={styles.reviewAvatar}>
                    <Text style={styles.reviewAvatarText}>{rev.author.charAt(0)}</Text>
                  </View>
                  <View style={styles.reviewAuthorDetails}>
                    <Text style={styles.reviewAuthor}>{rev.author}</Text>
                    <Text style={styles.reviewDate}>{[rev.date, rev.activity].filter(Boolean).join(' • ')}</Text>
                  </View>
                </View>
                <Text style={styles.reviewText}>{rev.text}</Text>
              </View>
            ))}
          </View>
        </View>
      </Animated.ScrollView>

      {/* Glassmorphism Sticky Header */}
      <Animated.View pointerEvents="none" style={[styles.stickyHeader, {
        height: insets.top + headerContentHeight,
        paddingTop: insets.top,
        paddingLeft: insets.left + 76,
        paddingRight: insets.right + 132,
        opacity: headerOpacity,
      }]}>
        <Text style={styles.stickyHeaderTitle} numberOfLines={1} ellipsizeMode="tail">{profile.name}</Text>
      </Animated.View>

      {/* Floating Header Actions */}
      <View style={[styles.floatingActions, {
        top: insets.top + (headerContentHeight - 44) / 2,
        left: insets.left + 16,
        right: insets.right + 16,
      }]} pointerEvents="box-none">
        <TouchableOpacity style={styles.iconCircle} onPress={() => smartGoBack('DiscoverTab')} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <TouchableOpacity style={styles.iconCircle} onPress={handleToggleFavorite} accessibilityRole="button" accessibilityLabel={t('a11yLike', 'Like')}>
            <Icon name={isFavorite ? "heart" : "heart-outline"} size={22} color={isFavorite ? theme.colors.error : theme.colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconCircle} onPress={() => setShowMenuSheet(true)} accessibilityRole="button" accessibilityLabel={t('a11yMoreOptions', 'More options')}>
            <Icon name="dots-vertical" size={22} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Premium Bottom Action Bar */}
      <View style={[styles.bottomBar, compactLayout && styles.stackedRow, {
        paddingBottom: Math.max(insets.bottom + 14, 24),
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
      }]}>
        <View style={styles.bottomBarLeft}>
          <Text style={styles.bottomPriceLabel}>{t('starts_from', 'Starts from')}</Text>
          <Text style={styles.bottomPriceValue}>₹{Math.round(Number((profile as any)?.hourlyRate) || 750).toLocaleString('en-IN')} <Text style={styles.bottomPriceUnit}>{t('hr', '/ hr')}</Text></Text>
        </View>
        
        <TouchableOpacity 
          style={[styles.requestBtn, styles.footerRequestBtn]}
          onPress={() => navigation.navigate('BookingFlowStack', {
                screen: 'BookingActivitySelectScreen',
                params: { companionId, companionName: profile.name },
              })} accessibilityRole="button" accessibilityLabel={t('a11yRequestBooking', 'Request Booking')}
        >
          <Text style={styles.requestBtnText}>{t('btn_request', 'Request Booking')}</Text>
        </TouchableOpacity>
      </View>

      {/* Options Bottom Sheet */}
      <AppBottomSheet
        visible={showMenuSheet}
        onClose={() => setShowMenuSheet(false)}
        title={t('title.Options', 'Options')}
        style={{ maxHeight: height - insets.top - 16, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }}
      >
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
          <TouchableOpacity
            style={styles.sheetRow}
            activeOpacity={0.7}
            onPress={async () => {
              setShowMenuSheet(false);
              try {
                await Share.share({
                  message: `Check out ${profile.name}'s profile on CoBuddy!`,
                });
              } catch {
                // Ignored
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={t('a11yShareProfile', 'Share Profile')}
          >
            <View style={styles.sheetIconWrap}>
              <Icon name="share-variant-outline" size={20} color={theme.colors.textPrimary} />
            </View>
            <Text style={styles.sheetRowText}>{t('shareProfile', 'Share Profile')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.sheetRow}
            activeOpacity={0.7}
            onPress={() => {
              setShowMenuSheet(false);
              (navigation as any).navigate('SafetySupportStack', {
                screen: 'IncidentReportScreen',
                params: {
                  companionId,
                  companionName: profile.name,
                },
              });
            }}
            accessibilityRole="button"
            accessibilityLabel={t('a11yReportName', 'Report {{name}}', { name: profile.name })}
          >
            <View style={styles.sheetIconWrap}>
              <Icon name="flag-outline" size={20} color={theme.colors.textPrimary} />
            </View>
            <Text style={styles.sheetRowText}>{t('reportName', 'Report {{name}}', { name: profile.name })}</Text>
          </TouchableOpacity>

          <View style={styles.sheetDivider} />

          <TouchableOpacity 
            style={styles.sheetRow} 
            activeOpacity={0.7}
            onPress={() => {
              setShowMenuSheet(false);
              setTimeout(() => {
                  Alert.alert(
                    t('blockUserTitle', 'Block User'),
                    t('blockUserConfirm', "Are you sure you want to block {{name}}? You won't be able to request bookings or send messages to them.", { name: profile.name }),
                    [
                      { text: t('cancel', 'Cancel'), style: "cancel" },
                      { 
                        text: t('block', 'Block'), 
                        style: "destructive",
                        onPress: async () => {
                          if (!companionId) {
                            Alert.alert(t('blockFailedTitle', 'Block failed'), t('blockFailedMessage', 'This profile is unavailable. Please return to Discover and try again.'));
                            return;
                          }
                          try {
                            await accountApi.blockUser(companionId);
                            Alert.alert(
                              t('blockedTitle', 'Blocked'),
                              t('blockedMessage', '{{name}} has been blocked.', { name: profile.name }),
                              [{ text: t('okBtn', 'OK'), onPress: () => smartGoBack('DiscoverTab') }],
                            );
                          } catch {
                            Alert.alert(
                              t('blockFailedTitle', 'Block failed'),
                              t('blockFailedMessage', 'We could not block this profile. Check your connection and try again.'),
                            );
                          }
                        }
                      }
                    ]
                  );
              }, 300);
            }} accessibilityRole="button" accessibilityLabel={t('a11yBlockName', 'Block {{name}}', { name: profile.name })}
          >
            <View style={[styles.sheetIconWrap, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}>
              <Icon name="block-helper" size={20} color={theme.colors.error} />
            </View>
            <Text style={[styles.sheetRowText, { color: theme.colors.error }]}>{t('blockName', 'Block {{name}}', { name: profile.name })}</Text>
          </TouchableOpacity>
        </ScrollView>
      </AppBottomSheet>

    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background, // Fixed to use V2 theme
  },
  headerBar: {
    height: 56,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  backBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 120,
  },
  heroContainer: {
    width: '100%',
    minHeight: 360,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#101326',
  },
  heroImage: {
    resizeMode: 'cover',
  },
  heroFallback: {
    backgroundColor: '#12152A',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 88,
  },
  heroFallbackRing: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: 'rgba(212, 175, 55, 0.14)',
    borderWidth: 2,
    borderColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroFallbackInitial: {
    fontSize: 44,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  heroTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 112,
    backgroundColor: 'rgba(11, 13, 26, 0.56)',
  },
  heroScrimUpper: {
    position: 'absolute',
    bottom: 190,
    left: 0,
    right: 0,
    height: 110,
    backgroundColor: 'rgba(11, 13, 26, 0.45)',
  },
  heroScrimMid: {
    position: 'absolute',
    bottom: 110,
    left: 0,
    right: 0,
    height: 130,
    backgroundColor: 'rgba(11, 13, 26, 0.78)',
  },
  heroOverlay: {
    position: 'relative',
    width: '100%',
    minHeight: 175,
    backgroundColor: 'rgba(11, 13, 26, 0.94)',
    justifyContent: 'flex-end',
    paddingTop: 24,
    paddingBottom: 24,
  },
  heroDetails: {
    marginBottom: 16,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  profileName: {
    flexShrink: 1,
  },
  pronouns: {
    fontSize: 14,
    opacity: 0.85,
    marginRight: 10,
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
  compactCard: {
    padding: 16,
  },
  reviewTitle: {
    flex: 1,
    marginBottom: 0,
    marginRight: 12,
  },
  reviewAuthorDetails: {
    flex: 1,
  },
  footerRequestBtn: {
    flexShrink: 0,
  },
  sheetScroll: {
    maxHeight: 420,
  },
  heroName: {
    fontSize: 34,
    fontWeight: '800',
    color: '#FFF',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  trustBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    marginLeft: 12,
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  trustScore: {
    color: theme.colors.background,
    fontWeight: 'bold',
    fontSize: 13,
    marginLeft: 4,
    letterSpacing: 0.5,
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  dotSeparator: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.5)',
    marginHorizontal: 8,
  },
  activeStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.success,
    marginRight: 6,
  },
  activeStatusText: {
    color: theme.colors.success,
    fontSize: 14,
    fontWeight: '600',
  },
  paginationContainer: {
    position: 'absolute',
    bottom: 16,
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  paginationActiveDot: {
    backgroundColor: '#FFF',
    width: 20,
  },
  contentBody: {
    padding: 16,
    marginTop: -20, // More overlap for depth
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    padding: 18,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.15)', // Subtle gold border
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statDivider: {
    width: 1,
    height: 44,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  statValue: {
    fontSize: 19,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginTop: 6,
    letterSpacing: 0.5,
  },
  statLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontWeight: '600',
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    padding: 24,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginBottom: 16,
    letterSpacing: 0.5,
  },
  bioText: {
    fontSize: 15,
    lineHeight: 24,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 20,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(212, 175, 55, 0.06)', // Very faint gold
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.15)',
    gap: 6,
  },
  tagText: {
    color: theme.colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  pricingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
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
    backgroundColor: 'rgba(212, 175, 55, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  pricingActivity: {
    fontSize: 16,
    color: theme.colors.textPrimary,
    fontWeight: '500',
    flexShrink: 1,
  },
  pricingAmount: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.primary,
    flexShrink: 0,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    gap: 8,
  },
  infoText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 12,
  },
  ruleText: {
    color: theme.colors.textSecondary,
    fontSize: 15,
  },
  mutedText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    marginBottom: 16,
    marginTop: -8,
  },
  verificationList: {
    gap: 12,
  },
  verifyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  verifyLabel: {
    color: theme.colors.textPrimary,
    fontSize: 15,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  reviewSeeAll: {
    color: theme.colors.primary,
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  reviewScoresGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
    backgroundColor: 'rgba(212, 175, 55, 0.04)',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.1)',
  },
  reviewScoreItem: {
    alignItems: 'center',
  },
  reviewScoreLabel: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginBottom: 6,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  reviewScoreValue: {
    color: theme.colors.primary,
    fontSize: 18,
    fontWeight: '800',
  },
  reviewBox: {
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  reviewAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  reviewAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  reviewAvatarText: {
    color: theme.colors.textPrimary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  reviewAuthor: {
    color: theme.colors.textPrimary,
    fontWeight: 'bold',
    fontSize: 15,
  },
  reviewDate: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  reviewText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 22,
  },
  
  // Sheet Styles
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
    backgroundColor: 'rgba(255,255,255,0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  sheetRowText: {
    fontSize: 16,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  sheetDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: 8,
  },

  stickyHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    zIndex: 10,
  },
  stickyHeaderTitle: {
    color: theme.colors.textPrimary,
    fontSize: 18,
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
    backgroundColor: 'rgba(11, 13, 26, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: 'rgba(212, 175, 55, 0.2)', // Gold accent border
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 24,
  },
  bottomBarLeft: {
    flex: 1,
    paddingRight: 12,
  },
  bottomPriceLabel: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  bottomPriceValue: {
    color: theme.colors.primary,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  bottomPriceUnit: {
    fontSize: 15,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  requestBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 32,
    height: 52, // Slightly taller for premium feel
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  requestBtnText: {
    color: theme.colors.background,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
