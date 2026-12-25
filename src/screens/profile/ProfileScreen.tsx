import React, { useState } from 'react';
import { 
  View, Text, StyleSheet, ScrollView, TouchableOpacity, 
  StatusBar, Alert, Share, Image 
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { profileApi, CustomerProfile, walletApi, CUSTOMER_BASE_URL } from '../../services/api';
import { resolveMediaUrl } from '../../utils/chatMedia';
import { useAuthStore } from '../../store/slices/authStore';
import { ResumeSessionBanner } from '../../components/session/ResumeSessionBanner';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

// Ring constants for CSS-based ring
const RING_SIZE = 110;

export const ProfileScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('profile.main');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const authUser = useAuthStore(state => state.user);
  const authKyc = useAuthStore(state => state.kycStatus);

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [completionPercentage, setCompletionPercentage] = useState<number | null>(null);
  const [walletBal, setWalletBal] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      let isMounted = true;
      profileApi.getProfile().then(p => {
        if (isMounted && p) {
          setProfile(p);
          const nextAvatar = resolveMediaUrl(
            p.avatar || (p as any).photoUrl || (p as any).avatarUrl,
            CUSTOMER_BASE_URL,
          );
          useAuthStore.getState().updateUser({
            ...(p.name ? { name: p.name } : {}),
            ...(p.bio !== undefined ? { bio: p.bio } : {}),
            ...(p.city !== undefined ? { city: p.city } : {}),
            avatar: nextAvatar,
          });
        }
      }).catch(() => {});

      profileApi.getProfileCompletion().then(c => {
        if (isMounted && typeof c?.percentage === 'number') setCompletionPercentage(c.percentage);
      }).catch(() => {});

      walletApi.getWalletBalance().then(wb => {
        if (isMounted && wb?.balance !== undefined) setWalletBal(`₹${wb.balance.toLocaleString()}`);
      }).catch(() => {});

      return () => { isMounted = false; };
    }, [])
  );

  const user = {
    name: profile?.name || authUser?.name || t('member', 'Member'),
    age: profile?.age ?? null,
    bio: profile?.bio || null,
    location: profile?.city ? `${profile.city}, India` : null,
    languages: profile?.spokenLanguages ?? [],
    memberSince: profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : null,
    phone: authUser?.phone || profile?.phone || null,
    email: profile?.email || null,
    profileCompleteness: typeof profile?.profileCompleteness === 'number' ? profile.profileCompleteness : completionPercentage,
    trustScore: typeof profile?.trustScore === 'number' ? profile.trustScore : null,
    kycStatus: profile?.kycStatus || authKyc || 'unverified',
    walletBalance: walletBal,
    reviewsCount: typeof profile?.reviewsCount === 'number' ? profile.reviewsCount : null,
    totalMeetups: typeof profile?.totalSessions === 'number' ? profile.totalSessions : null,
    hasActiveBooking: false,
  };

  const [isBioExpanded, setIsBioExpanded] = useState(false);
  const resolvedAvatarUri = resolveMediaUrl(
    profile?.avatar || (profile as any)?.photoUrl || (profile as any)?.avatarUrl || authUser?.avatar,
    CUSTOMER_BASE_URL,
  );
  React.useEffect(() => {
    setAvatarFailed(false);
  }, [resolvedAvatarUri]);

  const handleShareProfile = async () => {
    try {
      await Share.share({
        message: t('shareMessage', "Check out {{name}}'s profile on CoBuddy! A great companion from {{location}}. Join CoBuddy today.", { name: user.name, location: user.location }),
      });
    } catch (error: unknown) {
      Alert.alert(t('errorTitle', 'Error'), (error as Error).message);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      t('logOutAlertTitle', 'Log Out'),
      t('logOutAlertMessage', 'Are you sure you want to log out of CoBuddy?'),
      [
        { text: t('cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('logOut', 'Log Out'),
          style: 'destructive',
          onPress: async () => {
            try {
              await useAuthStore.getState().logout();
            } catch (err) {
              console.warn('Logout error:', err);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      {/* ── Polished Theme Header ── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('headerTitle', 'My Profile')}</Text>
        <TouchableOpacity style={styles.headerIconBtn} activeOpacity={0.7} onPress={() => navigation.navigate('SettingsHubScreen')} accessibilityRole="button" accessibilityLabel={t('a11ySettings', 'Settings')}>
          <Icon name="cog-outline" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <ResumeSessionBanner />

        {/* ── Cinematic Hero Banner ── */}
        <View style={styles.heroShadow}>
          <View style={styles.heroCard}>
            
            {/* Portrait Background */}
            <View style={styles.heroImgBg}>
              {resolvedAvatarUri && !avatarFailed ? (
                <Image
                  source={{ uri: resolvedAvatarUri }}
                  onError={() => setAvatarFailed(true)}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.heroAvatarPlaceholder}>
                  <Icon name="account" size={44} color={_tc.primary} />
                </View>
              )}
            </View>
            
            <View pointerEvents="none" style={styles.heroScrimWrap}>
              <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                <Defs>
                  <LinearGradient id="profileHeroScrim" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#07111F" stopOpacity="0.18" />
                    <Stop offset="0.38" stopColor="#07111F" stopOpacity="0.36" />
                    <Stop offset="0.68" stopColor="#07111F" stopOpacity="0.74" />
                    <Stop offset="1" stopColor="#07111F" stopOpacity="0.93" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100" height="100" fill="url(#profileHeroScrim)" />
              </Svg>
            </View>

            {/* Top Right Actions */}
            <View style={styles.heroActions}>
              <TouchableOpacity style={styles.heroBtn} activeOpacity={0.7} onPress={handleShareProfile} accessibilityRole="button" accessibilityLabel={t('a11yShare', 'Share')}>
                <Icon name="share-variant" size={16} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.heroBtn} activeOpacity={0.7} onPress={() => navigation.navigate('EditProfileScreen')} accessibilityRole="button" accessibilityLabel={t('a11yEdit', 'Edit')}>
                <Icon name="pencil" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* Bottom Overlay Content */}
            <View style={styles.heroBottom}>
              <Text style={styles.heroName}>{user.age ? `${user.name}, ${user.age}` : user.name}</Text>
              
              <View style={styles.heroBadgesRow}>
                {user.kycStatus === 'verified' && (
                  <View style={styles.kycBadge}>
                    <Icon name="check-decagram" size={12} color="#D4AF37" />
                    <Text style={styles.kycBadgeText}>{t('kycVerified', 'Identity Verified')}</Text>
                  </View>
                )}
                <View style={styles.locationBadge}>
                  <Icon name="map-marker" size={12} color="rgba(248,243,232,0.88)" />
                  <Text style={styles.locationText}>{user.location || t('locationUnavailable', 'Location not set')}</Text>
                </View>
              </View>

              {user.languages.length > 0 ? (
                <View style={styles.langTagsRow}>
                  {user.languages.map((language) => (
                    <View key={language} style={styles.langTag}>
                      <Text style={styles.langTagText}>{language}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              
              {/* Added Bio in Hero Banner */}
              {user.bio ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.heroBio} numberOfLines={isBioExpanded ? undefined : 1}>
                    {user.bio}
                  </Text>
                  {user.bio.length > 42 ? (
                    <TouchableOpacity activeOpacity={0.7} onPress={() => setIsBioExpanded(!isBioExpanded)} accessibilityRole="button" accessibilityLabel={isBioExpanded ? t('actions.showLess', 'Show less') : t('actions.showMore', 'Show more')}>
                      <Text style={styles.readMoreText}>{isBioExpanded ? t('actions.showLess', 'Show less') : t('actions.readMore', 'Read more')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {/* ── Trust Score CSS Card (Native-Safe) ── */}
        <View style={styles.trustCard}>
          <View style={styles.trustGlow} />
          <View style={styles.trustHeader}>
            <Text style={styles.cardTitle}>{t('trustScoreTitle', 'Trust Score')}</Text>
            <Icon name="shield-star" size={20} color={_tc.primary} />
          </View>
          {user.trustScore !== null ? (
            <View style={styles.scoreTextWrapper}>
              <Text style={styles.scoreNumber}>{user.trustScore}</Text>
              <Text style={styles.scoreMax}>/100</Text>
            </View>
          ) : (
            <Text style={styles.trustStatLabel}>{t('trustScoreUnavailable', 'Trust score is not available from the service.')}</Text>
          )}
        </View>

        {/* ── Identity & Contact Card (KYC Checklist) ── */}
        <View style={styles.infoCard}>
          <Text style={styles.cardTitle}>{t('identityContactTitle', 'Identity & Contact')}</Text>
          
          {/* Completeness Bar */}
          {user.profileCompleteness !== null ? <View style={styles.completenessBox}>
            <View style={styles.completenessHeader}>
              <Text style={styles.completenessTitle}>{t('profileCompleteness', 'Profile Completeness')}</Text>
              <Text style={styles.completenessValue}>{user.profileCompleteness}%</Text>
            </View>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${user.profileCompleteness}%` }]} />
            </View>
          </View> : <Text style={styles.contactEmailText}>{t('profileCompletenessUnavailable', 'Profile completeness is not available.')}</Text>}

          {/* Contact Details Overview */}
          <View style={styles.contactInfoBox}>
            {user.memberSince ? <Text style={styles.memberSinceText}>{t('memberSince', 'Member since')} {user.memberSince}</Text> : null}
            {user.email ? <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Text style={styles.contactEmailText}>{user.email}</Text>
            </View> : null}
          </View>

          {/* KYC Checklist Flow */}
          <View style={styles.checklistContainer}>
            {/* Phone (Always Verified) */}
            {user.phone ? <View style={styles.verifyItem}>
              <View style={styles.verifyIconBox}>
                <Icon name="check" size={16} color={_tc.primary} />
              </View>
              <View style={styles.verifyMeta}>
                <Text style={styles.verifyTitle}>{t('phoneNumber', 'Phone Number')}</Text>
                <Text style={styles.verifySub}>{user.phone} • {t('statusVerified', 'Verified')}</Text>
              </View>
            </View> : null}

            {/* Govt ID (Conditional) */}
            <View style={[
              styles.verifyItem,
              user.kycStatus === 'verified' && { borderColor: 'rgba(16, 185, 129, 0.3)', backgroundColor: 'rgba(16, 185, 129, 0.05)' },
              user.kycStatus === 'pending' && { borderColor: 'rgba(245, 158, 11, 0.3)', backgroundColor: 'rgba(245, 158, 11, 0.05)' },
              (user.kycStatus === 'unverified' || user.kycStatus === 'rejected') && { borderColor: 'rgba(239, 68, 68, 0.3)', backgroundColor: 'rgba(239, 68, 68, 0.05)' },
            ]}>
              <View style={[
                styles.verifyIconBox,
                user.kycStatus === 'verified' && { backgroundColor: 'rgba(16, 185, 129, 0.1)' },
                user.kycStatus === 'pending' && { backgroundColor: 'rgba(245, 158, 11, 0.1)' },
                (user.kycStatus === 'unverified' || user.kycStatus === 'rejected') && { backgroundColor: 'rgba(239, 68, 68, 0.1)' },
              ]}>
                <Icon 
                  name={
                    user.kycStatus === 'verified' ? 'check-decagram' :
                    user.kycStatus === 'pending' ? 'clock-outline' : 'alert-circle-outline'
                  } 
                  size={18} 
                  color={
                    user.kycStatus === 'verified' ? _tc.primary :
                    user.kycStatus === 'pending' ? '#F59E0B' : _tc.error
                  } 
                />
              </View>
              <View style={styles.verifyMeta}>
                <Text style={styles.verifyTitle}>{t('govId', 'Government ID')}</Text>
                <Text style={[
                  styles.verifySub,
                  user.kycStatus === 'verified' && { color: _tc.primary },
                  user.kycStatus === 'pending' && { color: '#F59E0B' },
                  (user.kycStatus === 'unverified' || user.kycStatus === 'rejected') && { color: _tc.error },
                ]}>
                  {user.kycStatus === 'verified'
                    ? t('kycDocumentsReviewed', 'Identity verified • Confirmed by CoBuddy')
                    : user.kycStatus === 'pending'
                    ? t('kycUnderReview', 'Under review • Submitted documents being verified')
                    : user.kycStatus === 'rejected'
                    ? t('kycRejected', 'Verification rejected • Resubmission required')
                    : t('kycPending', 'Required for booking • Not verified yet')}
                </Text>
              </View>
            </View>

          </View>

          {/* KYC Contextual CTA */}
          <TouchableOpacity 
            style={[
              styles.kycBtn,
              user.kycStatus === 'verified' && { borderColor: _tc.primary, borderWidth: 1 },
              user.kycStatus === 'pending' && { borderColor: '#F59E0B', borderWidth: 1, backgroundColor: 'rgba(245, 158, 11, 0.1)' },
              (user.kycStatus === 'unverified' || user.kycStatus === 'rejected') && styles.kycBtnPrimary,
            ]}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('KYCStack')}
            accessibilityRole="button"
            accessibilityLabel={
              user.kycStatus === 'verified' ? t('a11yKycVerified', 'KYC Verified') :
              user.kycStatus === 'pending' ? t('a11yKycPending', 'Verification under review') :
              t('a11yKycUnverified', 'Complete KYC verification')
            }
          >
            <Icon 
              name={
                user.kycStatus === 'verified' ? 'shield-check' :
                user.kycStatus === 'pending' ? 'shield-sync-outline' :
                user.kycStatus === 'rejected' ? 'refresh' : 'shield-account'
              } 
              size={18} 
              color={
                user.kycStatus === 'verified' ? _tc.primary :
                user.kycStatus === 'pending' ? '#F59E0B' :
                _tc.onPrimary
              } 
            />
            <Text style={[
              styles.kycBtnText,
              user.kycStatus === 'verified' && { color: _tc.primary },
              user.kycStatus === 'pending' && { color: '#F59E0B' },
              (user.kycStatus === 'unverified' || user.kycStatus === 'rejected') && { color: _tc.onPrimary },
            ]}>
              {user.kycStatus === 'verified' ? t('kycViewDetails', 'View Identity Details') :
               user.kycStatus === 'pending' ? t('kycCheckStatus', 'Verification Under Review') :
               user.kycStatus === 'rejected' ? t('kycResubmit', 'Resubmit Verification') :
               t('kycComplete', 'Complete KYC Verification')}
            </Text>
            <Icon 
              name="chevron-right" 
              size={20} 
              color={
                user.kycStatus === 'verified' ? _tc.primary :
                user.kycStatus === 'pending' ? '#F59E0B' :
                _tc.onPrimary
              } 
            />
          </TouchableOpacity>
        </View>

        {/* ── Quick Access Links ── */}
        <View style={styles.infoCard}>
          <Text style={styles.cardTitle}>{t('walletActivityTitle', 'Wallet & Activity')}</Text>
          {[
            { id: 'wallet', icon: 'wallet-outline', label: t('stats.myWallet', 'My Wallet'), sub: t('walletBalance', 'Balance: {{balance}}', { balance: user.walletBalance ?? t('valueUnavailable', 'Unavailable') }), action: () => navigation.navigate('WalletScreen') },
            { id: 'reviews', icon: 'star-circle-outline', label: t('stats.myReviews', 'My Reviews'), sub: user.reviewsCount !== null ? t('reviewsCountLabel', '{{count}} reviews submitted', { count: user.reviewsCount }) : t('stats.myReviewsSub', 'View your submitted ratings'), action: () => navigation.navigate('MyReviewsScreen') },
            { id: 'saved', icon: 'bookmark-outline', label: t('stats.savedChecklists', 'Saved Companions'), sub: t('stats.savedChecklistsSub', 'Your favorite companions'), action: () => navigation.navigate('SavedProfilesScreen') },
            { id: 'refer', icon: 'account-multiple-plus-outline', label: t('stats.referAFriend', 'Refer a Friend'), sub: t('stats.referAFriendSub', 'Invite trusted members'), action: () => navigation.navigate('ReferFriendScreen') },
          ].map((item, i, arr) => (
            <TouchableOpacity key={item.id} style={[styles.linkRow, i < arr.length - 1 && styles.linkRowBorder]} onPress={item.action} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={/^open\s/i.test(item.label) ? item.label : t('a11yOpenItem', 'Open {{label}}', { label: item.label })}>
              <View style={styles.linkIconBox}>
                <Icon name={item.icon} size={18} color={_tc.primary} />
              </View>
              <View style={styles.linkMeta}>
                <Text style={styles.linkLabel}>{item.label}</Text>
                <Text style={styles.linkSub}>{item.sub}</Text>
              </View>
              <Icon name="chevron-right" size={18} color={_tc.textSecondary} />
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Settings & Safety (consolidated — no duplicates) ── */}
        <View style={styles.infoCard}>
          <Text style={styles.cardTitle}>{t('prefsLegalTitle', 'Settings & Safety')}</Text>
          {[
            { id: 'settings', icon: 'cog-outline', label: t('profile.settingsHub', 'Settings'), sub: 'Appearance, Security, App Lock, Language & Legal', action: () => navigation.navigate('SettingsHubScreen') },
            { id: 'safety', icon: 'shield-check-outline', label: t('openSafetyHub', 'Safety Hub'), sub: 'SOS emergency trigger, incidents & trusted contacts', action: () => navigation.navigate('SafetySupportStack', { screen: 'SafetyHubScreen' }) },
          ].map((item, i, arr) => (
            <TouchableOpacity key={item.id} style={[styles.linkRow, i < arr.length - 1 && styles.linkRowBorder]} onPress={item.action} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={/^open\s/i.test(item.label) ? item.label : t('a11yOpenItem', 'Open {{label}}', { label: item.label })}>
              <View style={styles.linkIconBox}>
                <Icon name={item.icon} size={18} color={_tc.primary} />
              </View>
              <View style={styles.linkMeta}>
                <Text style={styles.linkLabel}>{item.label}</Text>
                <Text style={styles.linkSub}>{item.sub}</Text>
              </View>
              <Icon name="chevron-right" size={18} color={_tc.textSecondary} />
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Logout Button ── */}
        <TouchableOpacity
          style={styles.logoutBtn}
          activeOpacity={0.8}
          onPress={handleLogout}
          accessibilityRole="button"
          accessibilityLabel={t('a11yLogOut', 'Log Out')}
        >
          <Icon name="logout-variant" size={20} color={_tc.error} />
          <Text style={styles.logoutText}>{t('logOut', 'Log Out')}</Text>
        </TouchableOpacity>

        <Text style={styles.versionText}>{t('appName', 'CoBuddy')}</Text>

      </ScrollView>
    </View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          
          // ── Polished App Theme Header ──
          header: {
            height: 60,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            backgroundColor: _tc.background,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: _tc.border,
          },
          headerTitle: { fontSize: 24, fontWeight: 'bold', color: _tc.textPrimary },
          headerIconBtn: {
            padding: 8,
          },

          scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40, gap: 16 },

          // Active Booking
          activeBookingBanner: {
            flexDirection: 'row', alignItems: 'center', 
            backgroundColor: _tc.primary, 
            borderRadius: 16, padding: 16,
            shadowColor: _tc.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5
          },
          bannerIconBox: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
          bannerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.onPrimary, marginBottom: 2 },
          bannerSubtitle: { fontSize: 12, color: 'rgba(20, 20, 15, 0.7)' },

          // Cinematic Hero Banner
          heroShadow: {
            aspectRatio: 4 / 3, borderRadius: 24,
            backgroundColor: _tc.surface,
            shadowColor: _tc.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 5,
          },
          heroCard: {
            flex: 1, borderRadius: 24, overflow: 'hidden',
            backgroundColor: _tc.surface,
            borderWidth: 1, borderColor: _tc.hairline,
          },
          heroImgBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'flex-start', backgroundColor: '#121528' },
          heroAvatarPlaceholder: { marginTop: 28, width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(212,175,55,0.14)', borderWidth: 1.5, borderColor: 'rgba(212,175,55,0.45)', alignItems: 'center', justifyContent: 'center' },
          heroScrimWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
          heroActions: { position: 'absolute', top: 16, right: 16, flexDirection: 'row', gap: 10, zIndex: 2 },
          heroBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(11,13,26,0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
          heroBottom: { position: 'absolute', bottom: 20, left: 20, right: 20, gap: 8, zIndex: 2 },
          heroName: { fontSize: 28, fontWeight: 'bold', color: '#F8F3E8', letterSpacing: 0.5 },
          
          heroBadgesRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
          kycBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(11,13,26,0.68)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(212,175,55,0.55)' },
          kycBadgeText: { fontSize: 11, fontWeight: 'bold', color: '#D4AF37', textTransform: 'uppercase' },
          locationBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
          locationText: { fontSize: 12, color: 'rgba(248,243,232,0.88)' },

          langTagsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
          langTag: { backgroundColor: 'rgba(11,13,26,0.62)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
          langTagText: { fontSize: 11, color: '#F8F3E8', fontWeight: '600' },
          
          heroBio: { fontSize: 13, color: 'rgba(248,243,232,0.9)', lineHeight: 18 },
          readMoreText: { fontSize: 12, color: '#D4AF37', fontWeight: 'bold', marginTop: 2 },

          // Trust Score Card
          trustCard: {
            backgroundColor: _tc.surface, borderRadius: 24, padding: 20,
            borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.15)', overflow: 'hidden', position: 'relative'
          },
          trustGlow: { position: 'absolute', top: -40, right: -40, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(212,175,55,0.1)' },
          trustHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
          cardTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 8 },
          
          // Pure CSS Ring
          circleWrapper: { alignItems: 'center', justifyContent: 'center', paddingVertical: 10, height: RING_SIZE + 20 },
          cssRingBase: {
            width: RING_SIZE, height: RING_SIZE, borderRadius: RING_SIZE / 2,
            borderWidth: 6, borderColor: _tc.hairline,
            alignItems: 'center', justifyContent: 'center', position: 'absolute'
          },
          cssRingProgress: {
            width: RING_SIZE, height: RING_SIZE, borderRadius: RING_SIZE / 2,
            borderWidth: 6, borderColor: 'transparent',
            borderTopColor: _tc.primary, borderRightColor: _tc.primary, borderBottomColor: _tc.primary,
            position: 'absolute', transform: [{ rotate: '-45deg' }]
          },

          scoreTextWrapper: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 4 },
          scoreNumber: { fontSize: 34, fontWeight: 'bold', color: _tc.textPrimary },
          scoreMax: { fontSize: 13, color: _tc.textSecondary, fontWeight: 'bold', letterSpacing: 1 },

          trustStats: { gap: 12, marginTop: 10 },
          trustStatRow: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: _tc.border },
          trustStatLabel: { fontSize: 13, color: _tc.textSecondary },
          trustStatValue: { fontSize: 13, fontWeight: 'bold', color: _tc.textPrimary },

          // General Info Card
          infoCard: { backgroundColor: _tc.surface, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: _tc.border, gap: 12 },
          
          completenessBox: { marginBottom: 8 },
          completenessHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
          completenessTitle: { fontSize: 13, color: _tc.textSecondary, fontWeight: '600' },
          completenessValue: { fontSize: 13, color: _tc.primary, fontWeight: 'bold' },
          progressBarBg: { height: 6, backgroundColor: _tc.subtleTint, borderRadius: 3, overflow: 'hidden' },
          progressBarFill: { height: '100%', backgroundColor: _tc.primary, borderRadius: 3 },

          contactInfoBox: { paddingVertical: 8, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: _tc.border },
          contactEmailText: { fontSize: 12, color: _tc.textPrimary, fontWeight: '500' },
          memberSinceText: { fontSize: 12, color: _tc.textSecondary },

          // KYC Checklist
          checklistContainer: { gap: 12, marginBottom: 8 },
          verifyItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, backgroundColor: _tc.subtleTint, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          verifyIconBox: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(212,175,55,0.1)', justifyContent: 'center', alignItems: 'center' },
          verifyMeta: { flex: 1, justifyContent: 'center' },
          verifyTitle: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary, marginBottom: 2 },
          verifySub: { fontSize: 12, color: _tc.textSecondary },

          kycBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, marginTop: 4 },
          kycBtnPrimary: { backgroundColor: _tc.primary, borderColor: _tc.primary },
          kycBtnText: { flex: 1, fontSize: 14, fontWeight: 'bold', color: _tc.primary },
          
          hubBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, marginTop: 4 },
          hubBtnText: { flex: 1, fontSize: 14, fontWeight: 'bold', color: _tc.primary },

          // Links List
          linkRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
          linkRowBorder: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          linkIconBox: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(212,175,55,0.1)', borderWidth: 1, borderColor: 'rgba(212,175,55,0.2)', alignItems: 'center', justifyContent: 'center' },
          linkMeta: { flex: 1 },
          linkLabel: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary, marginBottom: 2 },
          linkSub: { fontSize: 12, color: _tc.textSecondary },

          // Inline Safety Toggles
          safetyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
          safetyMeta: { flex: 1, marginRight: 12 },
          safetyTitle: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary, marginBottom: 2 },
          safetySub: { fontSize: 12, color: _tc.textSecondary },
          toggleTrack: { width: 48, height: 26, borderRadius: 13, backgroundColor: _tc.subtleTint, justifyContent: 'center', paddingHorizontal: 3 },
          toggleTrackOn: { backgroundColor: _tc.primary },
          toggleThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF', alignSelf: 'flex-start', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 2, elevation: 2 },
          toggleThumbOn: { alignSelf: 'flex-end' },

          logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(239, 68, 68, 0.1)', paddingVertical: 16, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)', marginTop: 8 },
          logoutText: { color: _tc.error, fontSize: 15, fontWeight: 'bold', marginLeft: 8 },
          versionText: { textAlign: 'center', color: _tc.textSecondary, fontSize: 11, marginTop: 16, marginBottom: 16 }
        });
