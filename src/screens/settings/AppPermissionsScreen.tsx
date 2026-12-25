import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Alert, Animated, Linking, PermissionsAndroid, Platform, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const CustomSwitch = ({ value, onValueChange, label }: { value: boolean, onValueChange: (val: boolean) => void, label?: string }) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
    const translateX = useRef(new Animated.Value(value ? 20 : 0)).current;

    useEffect(() => {
        Animated.timing(translateX, {
            toValue: value ? 20 : 0,
            duration: 200,
            useNativeDriver: true,
        }).start();
    }, [value, translateX]);

    return (
        <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => onValueChange(!value)}
            style={[
                styles.switchContainer, 
                { backgroundColor: value ? _tc.primary : (_isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.18)') }
            ]} accessibilityRole="button" accessibilityLabel={label || 'Toggle switch'}
        >
            <Animated.View style={[
                styles.switchThumb,
                { transform: [{ translateX }] }
            ]} />
        </TouchableOpacity>
    );
};

interface PermissionItemProps {
    icon: string;
    title: string;
    description: string;
    isGranted: boolean;
    onToggle: (val: boolean) => void;
    isRequired?: boolean;
}

const PermissionItem: React.FC<PermissionItemProps> = ({ icon, title, description, isGranted, onToggle, isRequired }) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
    const { t } = useTranslation('settings.appPermissions');
    return (
    <View style={styles.permissionCard}>
        <View style={styles.permissionHeader}>
            <View style={[styles.iconWrap, { backgroundColor: isGranted ? 'rgba(16, 185, 129, 0.12)' : (_isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)') }]}>
                <Icon name={icon} size={22} color={isGranted ? _tc.success : _tc.textPrimary} />
            </View>
            <View style={styles.permissionTextContent}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.permissionTitle}>{title}</Text>
                    {isRequired && <Text style={styles.requiredBadge}>{t('requiredBadge', 'REQUIRED')}</Text>}
                </View>
                <Text style={styles.permissionDesc}>{description}</Text>
            </View>
            <CustomSwitch value={isGranted} onValueChange={onToggle} label={t('a11yTogglePermission', 'Toggle {{permission}} permission', { permission: title })} />
        </View>
    </View>
)};

export const AppPermissionsScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('settings.appPermissions');
  const { smartGoBack } = useSmartNavigation();
  
  const [permissions, setPermissions] = useState({
      location: false,
      camera: false,
      microphone: false,
      photos: false,
      notifications: Platform.OS === 'android' && Number(Platform.Version) < 33,
  });

  const getAndroidPermission = useCallback((key: keyof typeof permissions): any => {
      const P = PermissionsAndroid.PERMISSIONS as Record<string, any>;
      switch (key) {
          case 'location':
              return P.ACCESS_FINE_LOCATION;
          case 'camera':
              return P.CAMERA;
          case 'microphone':
              return P.RECORD_AUDIO;
          case 'photos':
              return Number(Platform.Version) >= 33 ? P.READ_MEDIA_IMAGES : P.READ_EXTERNAL_STORAGE;
          case 'notifications':
              return Number(Platform.Version) >= 33 ? P.POST_NOTIFICATIONS : null;
          default:
              return null;
      }
  }, []);

  const refreshPermissions = useCallback(async () => {
      if (Platform.OS !== 'android') return;
      const P = PermissionsAndroid.PERMISSIONS as Record<string, any>;
      const keys: (keyof typeof permissions)[] = ['location', 'camera', 'microphone', 'photos', 'notifications'];
      const entries = await Promise.all(
          keys.map(async (key) => {
              const perm = getAndroidPermission(key);
              if (!perm) {
                  return [key, key === 'notifications' && Number(Platform.Version) < 33] as const;
              }
              try {
                  let granted = await PermissionsAndroid.check(perm);
                  if (!granted && key === 'photos' && Number(Platform.Version) >= 34 && P.READ_MEDIA_VISUAL_USER_SELECTED) {
                      granted = await PermissionsAndroid.check(P.READ_MEDIA_VISUAL_USER_SELECTED);
                  }
                  return [key, granted] as const;
              } catch {
                  return [key, false] as const;
              }
          }),
      );
      setPermissions((prev) => ({
          ...prev,
          ...Object.fromEntries(entries),
      }));
  }, [getAndroidPermission]);

  useEffect(() => {
      void refreshPermissions();
      const sub = AppState.addEventListener('change', (state) => {
          if (state === 'active') {
              void refreshPermissions();
          }
      });
      return () => sub.remove();
  }, [refreshPermissions]);

  const handleToggle = async (key: keyof typeof permissions, newValue: boolean) => {
      if (!newValue) {
          Alert.alert(t('alertTitleRevokePermissio', 'Revoke Permission'), t('alertMsgTodisablethispermiss', 'To disable this permission, please go to your device Settings.'),
              [
                  { text: t('cancelBtn', 'Cancel'), style: 'cancel' },
                  { text: t('openSettingsBtn', 'Open Settings'), style: 'default', onPress: () => Linking.openSettings().catch(() => {}) }
              ]
          );
          return;
      }

      if (Platform.OS !== 'android') {
          Linking.openSettings().catch(() => {});
          return;
      }

      const perm = getAndroidPermission(key);
      if (!perm) {
          Alert.alert(
              t('openSettingsBtn', 'Open Settings'),
              t('alertMsgManageInSettings', 'Manage this permission directly in your device Settings.'),
              [
                  { text: t('cancelBtn', 'Cancel'), style: 'cancel' },
                  { text: t('openSettingsBtn', 'Open Settings'), onPress: () => Linking.openSettings().catch(() => {}) },
              ],
          );
          return;
      }

      try {
          const result = await PermissionsAndroid.request(perm);
          const granted = result === PermissionsAndroid.RESULTS.GRANTED;
          setPermissions(prev => ({ ...prev, [key]: granted }));
          if (!granted) {
              Alert.alert(
                  t('permissionRequiredTitle', 'Permission Needed'),
                  t('permissionRequiredMsg', 'Please enable this permission in Android Settings to continue.'),
                  [
                      { text: t('cancelBtn', 'Cancel'), style: 'cancel' },
                      { text: t('openSettingsBtn', 'Open Settings'), onPress: () => Linking.openSettings().catch(() => {}) },
                  ],
              );
          }
      } catch {
          void refreshPermissions();
      }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('appPermissions', 'App Permissions')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        <View style={styles.heroSection}>
            <View style={styles.shieldIconWrap}>
                <Icon name="shield-lock-outline" size={32} color={_tc.primary} />
            </View>
            <Text style={styles.heroTitle}>{t('privacyControl', 'Privacy Control')}</Text>
            <Text style={styles.heroSub}>{t('manageWhatDataCobuddyCan', 'Manage what data CoBuddy can access. We only ask for permissions that are essential to providing you a safe and seamless experience.')}</Text>
        </View>

        <Text style={styles.sectionTitle}>{t('corePermissions', 'CORE PERMISSIONS')}</Text>
        
        <PermissionItem 
            icon="map-marker-outline"
            title={t('title.LocationAccess', 'Location Access')}
            description={t('desc.LocationAccess', 'Used to find nearby buddies and track active sessions for safety.')}
            isGranted={permissions.location}
            isRequired={true}
            onToggle={(val) => handleToggle('location', val)}
        />

        <PermissionItem 
            icon="bell-outline"
            title={t('title.PushNotificatio', 'Push Notifications')}
            description={t('desc.PushNotificatio', 'Stay updated on booking requests, messages, and safety alerts.')}
            isGranted={permissions.notifications}
            isRequired={true}
            onToggle={(val) => handleToggle('notifications', val)}
        />

        <Text style={styles.sectionTitle}>{t('mediaComm', 'MEDIA & COMMUNICATION')}</Text>

        <PermissionItem 
            icon="camera-outline"
            title={t('title.Camera', 'Camera')}
            description={t('desc.Camera', 'Needed for live verification and capturing photos during sessions.')}
            isGranted={permissions.camera}
            onToggle={(val) => handleToggle('camera', val)}
        />

        <PermissionItem 
            icon="image-outline"
            title={t('title.PhotoLibrary', 'Photo Library')}
            description={t('desc.PhotoLibrary', 'Required to upload profile pictures and share photos in chat.')}
            isGranted={permissions.photos}
            onToggle={(val) => handleToggle('photos', val)}
        />

        <PermissionItem 
            icon="microphone-outline"
            title={t('title.Microphone', 'Microphone')}
            description={t('desc.Microphone', 'Used for voice messages and in-app secure calls.')}
            isGranted={permissions.microphone}
            onToggle={(val) => handleToggle('microphone', val)}
        />

        <View style={styles.footerNote}>
            <Icon name="information-outline" size={16} color={_tc.textSecondary} />
            <Text style={styles.footerText}>{t('revokingRequiredPermissionsMayLimit', 'Revoking required permissions may limit app functionality.')}</Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 16, paddingBottom: 40 },
          
          heroSection: { alignItems: 'center', marginBottom: 32, marginTop: 10 },
          shieldIconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(212,175,55,0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
          heroTitle: { fontSize: 22, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 8 },
          heroSub: { fontSize: 14, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22, paddingHorizontal: 10 },

          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 12, marginTop: 24, marginLeft: 8 },
          
          permissionCard: { backgroundColor: _tc.surface, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, padding: 16, marginBottom: 12 },
          permissionHeader: { flexDirection: 'row', alignItems: 'center' },
          iconWrap: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
          permissionTextContent: { flex: 1, marginRight: 12 },
          permissionTitle: { fontSize: 16, fontWeight: '600', color: _tc.textPrimary, marginBottom: 4 },
          requiredBadge: { fontSize: 9, fontWeight: 'bold', color: _tc.onPrimary, backgroundColor: _tc.textSecondary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
          permissionDesc: { fontSize: 13, color: _tc.textSecondary, lineHeight: 18 },

          footerNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 32, opacity: 0.7 },
          footerText: { fontSize: 12, color: _tc.textSecondary },

          switchContainer: {
              width: 46,
              height: 26,
              borderRadius: 13,
              padding: 2,
              justifyContent: 'center',
          },
          switchThumb: {
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: '#fff',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.2,
              shadowRadius: 2,
              elevation: 2,
          }
        });
