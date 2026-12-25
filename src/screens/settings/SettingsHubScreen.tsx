import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Alert, Switch } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';
import { useThemeStore, type ThemePreference } from '../../theme/themeStore';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAuthStore } from '../../store/slices/authStore';
import { accountApi } from '../../services/api';
import i18n from '../../i18n';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

interface MenuItem {
  id: string;
  icon: string;
  title: string;
  sub?: string;
  route?: string;
  action?: () => void;
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

export const SettingsHubScreen = () => {
  const { t } = useTranslation('settings.hub');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors, isDark, preference } = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const setPreference = useThemeStore((s) => s.setPreference);
  const [appLangCode, setAppLangCode] = useState(i18n.language || 'en');

  const APPEARANCE_OPTIONS: Array<{ key: ThemePreference; label: string; icon: string }> = [
    { key: 'light', label: 'Light', icon: 'white-balance-sunny' },
    { key: 'dark', label: 'Dark', icon: 'weather-night' },
    { key: 'system', label: 'System', icon: 'cellphone-cog' },
  ];

  useFocusEffect(
    useCallback(() => {
      let active = true;
      AsyncStorage.getItem('@cobuddy_app_language')
        .then((stored) => {
          if (active && stored) setAppLangCode(stored);
        })
        .catch(() => {});
      accountApi
        .getLanguages()
        .then((res) => {
          if (active && res?.appLanguage) setAppLangCode(res.appLanguage);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, []),
  );

  const activeLang = (i18n.language || 'en').toLowerCase();
  const savedIsHindi = appLangCode.toLowerCase().startsWith('hi');
  const langLabel = activeLang.startsWith('hi')
    ? 'Hindi (IN)'
    : savedIsHindi
      ? 'English (Hindi coming soon)'
      : 'English (US)';

  // Organized with zero duplicates: all security & privacy controls stay together.
  const SETTING_SECTIONS: MenuSection[] = [
    {
      title: t('sections.security___privacy', 'SECURITY & PRIVACY'),
      items: [
        { id: 'applock', icon: 'fingerprint', title: t('items.applock.title', 'App Lock & Fingerprint'), sub: 'Biometric / screen lock & auto-lock timeout', route: 'AppLockScreen' },
        { id: 'sessions', icon: 'devices', title: t('items.sessions.title', 'Active Sessions'), sub: t('items.sessions.sub', 'Manage logged-in devices'), route: 'ActiveSessionsScreen' },
        { id: 'perms', icon: 'shield-account-outline', title: t('items.perms.title', 'App Permissions'), sub: 'Camera, Microphone, Location & Bluetooth', route: 'AppPermissionsScreen' },
        { id: 'safety', icon: 'shield-check-outline', title: t('items.safety.title', 'Safety & SOS Settings'), sub: t('items.safety.sub', 'Incognito, Location & Trusted Contacts'), route: 'SafetySettingsScreen' },
        { id: 'blocked', icon: 'account-cancel-outline', title: t('items.blocked.title', 'Blocked Users'), sub: t('items.blocked.sub', 'Manage your blocked list'), route: 'BlockedUsersScreen' },
      ],
    },
    {
      title: t('sections.account', 'ACCOUNT'),
      items: [
        { id: 'acc', icon: 'account-cog-outline', title: t('items.acc.title', 'Account Settings'), sub: t('items.acc.sub', 'Phone, Receipt Email & Data Export'), route: 'AccountSettingsScreen' },
      ],
    },
    {
      title: t('sections.preferences', 'PREFERENCES'),
      items: [
        { id: 'notif', icon: 'bell-outline', title: t('items.notif.title', 'Notifications'), sub: t('items.notif.sub', 'Push & Alert preferences'), route: 'NotificationPreferencesScreen' },
        { id: 'lang', icon: 'translate', title: t('items.lang.title', 'App Language'), sub: langLabel, route: 'LanguageSelectionScreen' },
        { id: 'data', icon: 'database-outline', title: t('items.data.title', 'Data & Cache'), sub: t('items.data.sub', 'Manage cache & media preferences'), route: 'DataCacheScreen' },
      ],
    },
    {
      title: t('sections.support', 'SUPPORT & LEGAL'),
      items: [
        { id: 'help', icon: 'help-circle-outline', title: t('items.help.title', 'Help Center'), sub: t('items.help.sub', 'FAQs & Guides'), action: () => navigation.navigate('SafetySupportStack', { screen: 'HelpCenterScreen' }) },
        { id: 'contact', icon: 'headset', title: t('items.contact.title', 'Contact Support'), sub: t('items.contact.sub', 'Support chat'), action: () => navigation.navigate('ChatTab', { screen: 'ConciergeChatScreen', initial: false }) },
        { id: 'report', icon: 'alert-circle-outline', title: t('items.report.title', 'Report a Problem'), sub: t('items.report.sub', 'Flag an issue or bug'), action: () => navigation.navigate('SafetySupportStack', { screen: 'CreateSupportTicketScreen' }) },
        { id: 'legal', icon: 'file-document-outline', title: 'Legal Agreements', sub: 'Terms of Service & Privacy Policy', route: 'LegalAgreementsScreen' },
      ],
    },
  ];

  const DANGER_ZONE: MenuItem[] = [
    { id: 'deactivate', icon: 'pause-circle-outline', title: t('items.deactivate.title', 'Deactivate Account'), sub: t('items.deactivate.sub', 'Temporarily hide your profile'), route: 'DeactivateAccountScreen' },
    { id: 'delete', icon: 'delete-forever-outline', title: t('items.delete.title', 'Delete Account'), sub: t('items.delete.sub', 'Permanently remove all data'), route: 'DeleteAccountScreen' },
  ];

  const { smartGoBack } = useSmartNavigation();

  const handleLogout = () => {
    Alert.alert(
      t('logOutAlert.title', 'Log Out'),
      t('logOutAlert.message', 'Are you sure you want to log out of KoBuddy?'),
      [
        { text: t('logOutAlert.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('logOutAlert.confirm', 'Log Out'),
          style: 'destructive',
          onPress: async () => {
            try {
              await useAuthStore.getState().logout();
            } catch (err) {
              console.warn('Logout error:', err);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Settings')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>APPEARANCE</Text>
          <View style={[styles.card, { padding: 14 }]}>
            <Text style={[styles.sub, { marginBottom: 10 }]}>
              {preference === 'system'
                ? `System Default — following device (${isDark ? 'Dark' : 'Light'})`
                : preference === 'dark'
                  ? 'Dark Mode active across app'
                  : 'Light Mode active across app'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {APPEARANCE_OPTIONS.map((opt) => {
                const selected = preference === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => setPreference(opt.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${opt.label} theme`}
                    style={{
                      flex: 1,
                      paddingVertical: 11,
                      paddingHorizontal: 8,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primarySubtle : colors.surfaceMuted,
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Icon
                      name={opt.icon}
                      size={20}
                      color={selected ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: selected ? '700' : '600',
                        color: selected ? colors.primary : colors.textPrimary,
                        textAlign: 'center',
                      }}
                    >
                      {opt.label === 'System' ? 'System Default' : `${opt.label} Mode`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <View style={styles.privacyBanner}>
          <View style={styles.privacyHeader}>
            <Icon name="shield-lock-outline" size={24} color={colors.success} />
            <View style={styles.privacyMeta}>
              <Text style={styles.privacyTitle}>{t('privacyTitle', 'Your Privacy, Our Priority')}</Text>
              <Text style={styles.privacySub}>{t('privacySub', 'KoBuddy is built on a privacy-first architecture.')}</Text>
            </View>
          </View>
          <View style={styles.privacyPillars}>
            <View style={styles.pillar}>
              <Icon name="database-lock-outline" size={16} color={colors.primary} />
              <Text style={styles.pillarText}>{t('pillar1', 'Data Sovereignty')}</Text>
            </View>
            <View style={styles.pillarDivider} />
            <View style={styles.pillar}>
              <Icon name="incognito-circle-off" size={16} color={colors.primary} />
              <Text style={styles.pillarText}>{t('pillar2', 'Zero-Share')}</Text>
            </View>
            <View style={styles.pillarDivider} />
            <View style={styles.pillar}>
              <Icon name="key-outline" size={16} color={colors.primary} />
              <Text style={styles.pillarText}>{t('pillar3', 'Account Security')}</Text>
            </View>
          </View>
        </View>

        {SETTING_SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.card}>
              {section.items.map((item, index) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.row, index !== section.items.length - 1 && styles.borderBottom]}
                  activeOpacity={0.7}
                  onPress={() => (item.action ? item.action() : item.route ? navigation.navigate(item.route as never) : null)}
                  disabled={!item.route && !item.action}
                  accessibilityRole="button"
                  accessibilityLabel={item.title}
                >
                  <View style={styles.iconWrap}>
                    <Icon name={item.icon} size={22} color={colors.primary} />
                  </View>
                  <View style={styles.meta}>
                    <Text style={styles.title}>{item.title}</Text>
                    {item.sub ? <Text style={styles.sub}>{item.sub}</Text> : null}
                  </View>
                  <Icon name="chevron-right" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.error }]}>{t('dangerZone', 'DANGER ZONE')}</Text>
          <View style={[styles.card, { borderColor: colors.errorSubtle }]}>
            {DANGER_ZONE.map((item, index) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.row, index !== DANGER_ZONE.length - 1 && styles.dangerBorder]}
                activeOpacity={0.7}
                onPress={() => (item.action ? item.action() : item.route ? navigation.navigate(item.route as never) : null)}
                accessibilityRole="button"
                accessibilityLabel={item.title}
              >
                <View style={[styles.iconWrap, { backgroundColor: colors.errorSubtle }]}>
                  <Icon name={item.icon} size={22} color={colors.error} />
                </View>
                <View style={styles.meta}>
                  <Text style={[styles.title, { color: colors.error }]}>{item.title}</Text>
                  {item.sub ? <Text style={[styles.sub, { color: colors.error, opacity: 0.78 }]}>{item.sub}</Text> : null}
                </View>
                <Icon name="chevron-right" size={20} color={colors.error} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.8} onPress={handleLogout} accessibilityRole="button" accessibilityLabel={t('a11yLogOut', 'Log Out')}>
          <Icon name="logout-variant" size={20} color={colors.error} />
          <Text style={styles.logoutText}>{t('logOut', 'Log Out')}</Text>
        </TouchableOpacity>

        <View style={styles.footerBrand}>
          <Text style={styles.brandText}>KoBuddy</Text>
          <Text style={styles.copyrightText}>{t('copyright', '© 2026 KoBuddy Technologies')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: colors.border },
    backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
    headerTitle: { fontSize: 18, fontWeight: 'bold', color: colors.textPrimary },
    scrollContent: { padding: 16, paddingBottom: 40 },

    privacyBanner: { backgroundColor: colors.successSubtle, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 24 },
    privacyHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
    privacyMeta: { flex: 1 },
    privacyTitle: { fontSize: 14, fontWeight: 'bold', color: colors.success, marginBottom: 2 },
    privacySub: { fontSize: 12, color: colors.textSecondary, lineHeight: 16 },
    privacyPillars: { flexDirection: 'row', backgroundColor: colors.subtleTint, borderRadius: 12, overflow: 'hidden' },
    pillar: { flex: 1, paddingVertical: 10, alignItems: 'center', gap: 4 },
    pillarText: { fontSize: 10, fontWeight: 'bold', color: colors.textPrimary },
    pillarDivider: { width: 1, backgroundColor: colors.hairline, marginVertical: 8 },

    section: { marginBottom: 24 },
    sectionTitle: { fontSize: 11, fontWeight: 'bold', color: colors.textSecondary, letterSpacing: 1, marginBottom: 12, marginLeft: 8 },
    card: { backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
    borderBottom: { borderBottomWidth: 1, borderBottomColor: colors.border },
    dangerBorder: { borderBottomWidth: 1, borderBottomColor: colors.errorSubtle },
    iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySubtle, justifyContent: 'center', alignItems: 'center' },
    meta: { flex: 1 },
    title: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 2 },
    sub: { fontSize: 12, color: colors.textSecondary },

    logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.errorSubtle, paddingVertical: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginTop: 8 },
    logoutText: { fontSize: 15, fontWeight: 'bold', color: colors.error },

    footerBrand: { alignItems: 'center', marginTop: 32, opacity: 0.6 },
    brandText: { fontSize: 14, fontWeight: 'bold', color: colors.textSecondary, letterSpacing: 1 },
    copyrightText: { fontSize: 10, color: colors.textSecondary, marginTop: 4 },
  });
