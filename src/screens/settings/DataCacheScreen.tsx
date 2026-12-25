import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Animated, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { queryClient } from '../../services/serverState/queryClient';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

// Reusable Custom Switch
const CustomSwitch = ({ value, onValueChange, disabled = false, label }: { value: boolean, onValueChange?: (val: boolean) => void, disabled?: boolean, label?: string }) => {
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
            activeOpacity={disabled ? 1 : 0.8}
            onPress={() => !disabled && onValueChange && onValueChange(!value)}
            style={[
                styles.switchContainer, 
                { backgroundColor: value ? (disabled ? 'rgba(212,175,55,0.5)' : _tc.primary) : (_isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.18)') }
            ]} accessibilityRole="button" accessibilityLabel={label || 'Toggle switch'}
        >
            <Animated.View style={[styles.switchThumb, { transform: [{ translateX }] }]} />
        </TouchableOpacity>
    );
};

const AUTO_DOWNLOAD_KEY = '@cobuddy_media_autodownload';
const UPLOAD_QUALITY_KEY = '@cobuddy_media_quality';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DataCacheScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('settings.dataCache');
  const { smartGoBack } = useSmartNavigation();
  
  const [cacheSize, setCacheSize] = useState('Calculating...');
  const [mediaSize, setMediaSize] = useState('0 B');
  const [totalSize, setTotalSize] = useState('0 B');
  const [cacheBytesCount, setCacheBytesCount] = useState(0);
  const [mediaBytesCount, setMediaBytesCount] = useState(0);
  const [autoDownload, setAutoDownload] = useState(true);
  const [uploadQuality, setUploadQuality] = useState('Standard');
  const [showQualitySheet, setShowQualitySheet] = useState(false);

  const measureStorage = useCallback(async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      if (keys.length === 0) {
        setCacheBytesCount(0);
        setMediaBytesCount(0);
        setCacheSize('0 B');
        setMediaSize('0 B');
        setTotalSize('0 B');
        return;
      }
      const vals = await Promise.all(keys.map((key) => AsyncStorage.getItem(key).then((value) => [key, value] as const)));
      let cacheBytes = 0;
      let mediaBytes = 0;
      for (const [key, value] of vals) {
        const size = (key?.length || 0) + (value?.length || 0);
        if (key.includes('media') || key.includes('avatar') || key.includes('photo')) {
          mediaBytes += size;
        } else {
          cacheBytes += size;
        }
      }
      setCacheBytesCount(cacheBytes);
      setMediaBytesCount(mediaBytes);
      setCacheSize(formatBytes(cacheBytes));
      setMediaSize(formatBytes(mediaBytes));
      setTotalSize(formatBytes(cacheBytes + mediaBytes));
    } catch {
      setCacheBytesCount(0);
      setMediaBytesCount(0);
      setCacheSize('0 B');
      setMediaSize('0 B');
      setTotalSize('0 B');
    }
  }, []);

  useEffect(() => {
    void measureStorage();
    Promise.all([
      AsyncStorage.getItem(AUTO_DOWNLOAD_KEY),
      AsyncStorage.getItem(UPLOAD_QUALITY_KEY),
    ])
      .then(([dlVal, qualVal]) => {
        if (dlVal !== null && dlVal !== undefined) {
          setAutoDownload(dlVal === 'true');
        }
        if (qualVal) {
          setUploadQuality(qualVal);
        }
      })
      .catch(() => {});
  }, [measureStorage]);

  const handleToggleAutoDownload = (nextVal: boolean) => {
    setAutoDownload(nextVal);
    AsyncStorage.setItem(AUTO_DOWNLOAD_KEY, String(nextVal)).catch(() => {});
  };

  const handleSelectQuality = (quality: string) => {
    setUploadQuality(quality);
    setShowQualitySheet(false);
    AsyncStorage.setItem(UPLOAD_QUALITY_KEY, quality).catch(() => {});
  };

  const handleClearCache = () => {
      Alert.alert(
          t('alertTitleClearCache', "Clear Cache"),
          t('alertMsgClearCache', "This will clear temporary app cache while keeping you logged in."),
          [
              { text: t('cancelBtn', 'Cancel'), style: "cancel" },
              {
                text: t('clearBtn', 'Clear'),
                style: "destructive",
                onPress: async () => {
                  try {
                    const keys = await AsyncStorage.getAllKeys();
                    const removable = keys.filter(
                      (k) =>
                        k.includes('cache') ||
                        k.includes('discovery') ||
                        k.includes('remote_config') ||
                        k.includes('admin_values'),
                    );
                    if (removable.length > 0) {
                      await Promise.all(removable.map((k) => AsyncStorage.removeItem(k)));
                    }
                    await queryClient.clearAll();
                    await measureStorage();
                  } catch {
                    setCacheSize('0 B');
                  }
                },
              }
          ]
      );
  };

  const handleClearMedia = () => {
    Alert.alert(
        t('alertTitleClearMedia', "Clear Media"),
        t('alertMsgClearMedia', "This clears cached image metadata so companion photos reload fresh."),
        [
            { text: t('cancelBtn', 'Cancel'), style: "cancel" },
            {
              text: t('clearMediaBtn', 'Clear Media'),
              style: "destructive",
              onPress: async () => {
                try {
                  const keys = await AsyncStorage.getAllKeys();
                  const removable = keys.filter(
                    (k) => k.includes('media') || k.includes('avatar') || k.includes('photo'),
                  );
                  if (removable.length > 0) {
                    await Promise.all(removable.map((k) => AsyncStorage.removeItem(k)));
                  }
                  await measureStorage();
                } catch {
                  setMediaSize('0 B');
                }
              },
            }
        ]
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('dataStorage', 'Data & Storage')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Storage Visualizer Section */}
        <View style={styles.storageCard}>
            <Text style={styles.storageCardTitle}>{t('storageUsage', 'Storage Usage')}</Text>
            
            <View style={styles.barContainer}>
                {(() => {
                  const total = Math.max(0, cacheBytesCount + mediaBytesCount);
                  if (total === 0) {
                    return <View style={[styles.barSegment, { flex: 1, backgroundColor: _isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)' }]} />;
                  }
                  const cacheFlex = cacheBytesCount > 0 ? Math.max(0.04, cacheBytesCount / total) : 0;
                  const mediaFlex = mediaBytesCount > 0 ? Math.max(0.04, mediaBytesCount / total) : 0;
                  return (
                    <>
                      {cacheFlex > 0 && <View style={[styles.barSegment, { flex: cacheFlex, backgroundColor: _tc.primary }]} />}
                      {mediaFlex > 0 && <View style={[styles.barSegment, { flex: mediaFlex, backgroundColor: _tc.warning }]} />}
                    </>
                  );
                })()}
            </View>

            <View style={styles.legendContainer}>
                <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: _tc.primary }]} />
                    <View>
                        <Text style={styles.legendLabel}>{t('cacheLegend', 'Cache')}</Text>
                        <Text style={styles.legendValue}>{cacheSize}</Text>
                    </View>
                </View>
                <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: _tc.warning }]} />
                    <View>
                        <Text style={styles.legendLabel}>{t('mediaLegend', 'Media')}</Text>
                        <Text style={styles.legendValue}>{mediaSize}</Text>
                    </View>
                </View>
                <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: 'rgba(255,255,255,0.2)' }]} />
                    <View>
                        <Text style={styles.legendLabel}>{t('totalLegend', 'Stored')}</Text>
                        <Text style={styles.legendValue}>{totalSize}</Text>
                    </View>
                </View>
            </View>
        </View>

        {/* Storage Management */}
        <Text style={styles.sectionTitle}>{t('manageStorage', 'MANAGE STORAGE')}</Text>
        <View style={styles.card}>
            <TouchableOpacity style={[styles.row, styles.borderBottom]} activeOpacity={0.7} onPress={handleClearCache} accessibilityRole="button" accessibilityLabel={t('a11yCachesize', 'cacheSize')}>
                <View style={styles.iconBox}>
                    <Icon name="broom" size={20} color={_tc.textPrimary} />
                </View>
                <View style={styles.meta}>
                    <Text style={styles.title}>{t('clearCache', 'Clear Cache')}</Text>
                    <Text style={styles.sub}>{t('clearCacheSub', 'Free up space by removing temp files')}</Text>
                </View>
                <Text style={styles.sizeText}>{cacheSize}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={handleClearMedia} accessibilityRole="button" accessibilityLabel={t('a11yMediasize', 'mediaSize')}>
                <View style={styles.iconBox}>
                    <Icon name="image-multiple-outline" size={20} color={_tc.textPrimary} />
                </View>
                <View style={styles.meta}>
                    <Text style={styles.title}>{t('clearMedia', 'Clear Downloaded Media')}</Text>
                    <Text style={styles.sub}>{t('clearMediaSub', 'Remove saved photos and chat files')}</Text>
                </View>
                <Text style={styles.sizeText}>{mediaSize}</Text>
            </TouchableOpacity>
        </View>

        {/* Media & Quality Preferences */}
        <Text style={styles.sectionTitle}>{t('mediaPrefs', 'MEDIA PREFERENCES (THIS DEVICE ONLY)')}</Text>
        <View style={styles.card}>
            <View style={[styles.row, styles.borderBottom]}>
                <View style={styles.meta}>
                    <Text style={styles.title}>{t('autoDownload', 'Auto-Download Media')}</Text>
                    <Text style={styles.sub}>Preference saved on this device only — Wi-Fi-only image caching is not active yet.</Text>
                </View>
                <CustomSwitch value={autoDownload} onValueChange={handleToggleAutoDownload} label={t('a11yAutoDownloadToggle', 'Toggle auto-download media on Wi-Fi')} />
            </View>

            <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={() => setShowQualitySheet(true)} accessibilityRole="button" accessibilityLabel={t('a11yPhotoUploadQuality', 'Change photo upload quality')}>
                <View style={styles.meta}>
                    <Text style={styles.title}>{t('uploadQuality', 'Photo Upload Quality')}</Text>
                    <Text style={styles.sub}>{t('uploadQualitySub', 'Adjust quality for profile & chat uploads')}</Text>
                </View>
                <View style={styles.rightAction}>
                    <Text style={styles.actionText}>{uploadQuality}</Text>
                    <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
                </View>
            </TouchableOpacity>
        </View>

      </ScrollView>

      {/* Quality Selection Bottom Sheet */}
      <AppBottomSheet
        visible={showQualitySheet}
        onClose={() => setShowQualitySheet(false)}
        title={t('title.UploadQuality', 'Upload Quality')}
      >
        <View style={styles.sheetContent}>
            {['Data Saver', 'Standard', 'High Quality'].map((quality, index) => (
                <TouchableOpacity 
                    key={quality}
                    style={[styles.sheetRow, index > 0 && styles.sheetRowBorder]} 
                    activeOpacity={0.7} 
                    onPress={() => handleSelectQuality(quality)} accessibilityRole="button" accessibilityLabel={t('a11yQuality', 'quality')}
                >
                    <Text style={[styles.sheetRowText, uploadQuality === quality && { color: _tc.primary, fontWeight: 'bold' }]}>
                        {t(`quality.${quality.replace(/\s+/g, '')}`, quality)}
                    </Text>
                    {uploadQuality === quality && <Icon name="check" size={20} color={_tc.primary} />}
                </TouchableOpacity>
            ))}
            <Text style={styles.sheetHelper}>{t('qualityHelper', 'High Quality uses more mobile data and storage.')}</Text>
        </View>
      </AppBottomSheet>

    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 16, paddingBottom: 40 },
          
          // Storage Visualizer
          storageCard: { backgroundColor: _tc.surface, borderRadius: 20, padding: 20, marginBottom: 32, borderWidth: 1, borderColor: _tc.border },
          storageCardTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 20 },
          barContainer: { flexDirection: 'row', height: 8, width: '100%', marginBottom: 24, borderRadius: 4, overflow: 'hidden', gap: 2, backgroundColor: _tc.background },
          barSegment: { height: '100%' }, 
          legendContainer: { flexDirection: 'row', justifyContent: 'space-between' },
          legendItem: { flexDirection: 'row', alignItems: 'flex-start', flex: 1 },
          legendDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4, marginRight: 8 },
          legendLabel: { fontSize: 12, color: _tc.textSecondary, marginBottom: 2 },
          legendValue: { fontSize: 14, fontWeight: 'bold', color: _tc.textPrimary },

          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 12, marginLeft: 8 },
          card: { backgroundColor: _tc.surface, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden', marginBottom: 24 },
          row: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 14 },
          borderBottom: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: _tc.border },
          
          iconBox: { width: 36, height: 36, borderRadius: 18, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center' },
          meta: { flex: 1 },
          title: { fontSize: 15, fontWeight: '600', color: _tc.textPrimary, marginBottom: 4 },
          sub: { fontSize: 13, color: _tc.textSecondary, lineHeight: 18 },
          sizeText: { fontSize: 14, fontWeight: 'bold', color: _tc.primary },
          
          rightAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
          actionText: { fontSize: 14, color: _tc.textSecondary, fontWeight: '500' },

          switchContainer: { width: 46, height: 26, borderRadius: 13, padding: 2, justifyContent: 'center' },
          switchThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 2, elevation: 2 },

          // Sheet
          sheetContent: { paddingBottom: 24, paddingHorizontal: 8 },
          sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 18, paddingHorizontal: 16 },
          sheetRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: _tc.border },
          sheetRowText: { fontSize: 16, color: _tc.textPrimary },
          sheetHelper: { fontSize: 13, color: _tc.textSecondary, textAlign: 'center', marginTop: 24, paddingHorizontal: 20 }
        });
