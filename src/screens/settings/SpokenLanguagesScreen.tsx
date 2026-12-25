import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { returnToEditProfile, setEditProfilePickerResult } from '../../services/editProfilePickerBridge';
import { useAuthStore } from '../../store/slices/authStore';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const SpokenLanguagesScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('settings.spokenLanguages');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'SpokenLanguagesScreen'>>();
  const insets = useSafeAreaInsets();
  const admin = useAdminValues();

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const spokenList = React.useMemo(
    () =>
      admin.spokenLanguageOptions.map((item) => ({
        id: item.code,
        label: item.name,
        native: item.native || item.name,
      })),
    [admin.spokenLanguageOptions],
  );
  
  const initialLanguages = route.params?.initialLanguages || ['en', 'hi'];
  const [selected, setSelected] = useState<Set<string>>(new Set(initialLanguages));

  const toggleLang = (id: string) => {
      setSelected(prev => {
          const next = new Set(prev);
          if (next.has(id)) {
              if (next.size > 1) next.delete(id);
          } else {
              if (next.size < 5) next.add(id);
          }
          return next;
      });
  };

  const handleSave = () => {
      // Map IDs back to Labels for simple display in EditProfile
      const selectedLabels = Array.from(selected).map(
          id => spokenList.find(l => l.id === id)?.label || id
      );
      
      const currentUserId = useAuthStore.getState?.()?.user?.id ?? null;
      setEditProfilePickerResult(currentUserId, {
          languages: selectedLabels,
          langIds: Array.from(selected),
      });
      returnToEditProfile(navigation);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => smartGoBack()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Spoken Languages')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.subtitle}>{t('subtitle', 'Select up to 5 languages you are comfortable speaking.')}</Text>

        <View style={styles.listContainer}>
            {spokenList.map(lang => {
                const isSelected = selected.has(lang.id);
                return (
                    <TouchableOpacity 
                        key={lang.id} 
                        style={[styles.row, isSelected && styles.rowActive]}
                        onPress={() => toggleLang(lang.id)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={t('a11yToggleLang', 'Toggle {{label}}', { label: lang.label })}
                    >
                        <View>
                            <Text style={[styles.langLabel, isSelected && styles.langLabelActive]}>{lang.label}</Text>
                            <Text style={styles.langNative}>{lang.native}</Text>
                        </View>
                        <View style={[styles.checkbox, isSelected && styles.checkboxActive]}>
                            {isSelected && <Icon name="check" size={16} color={_tc.onPrimary} />}
                        </View>
                    </TouchableOpacity>
                );
            })}
        </View>
      </ScrollView>

      {/* Sticky Save CTA */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <TouchableOpacity style={styles.saveBtn} onPress={handleSave} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11ySavePreferences', 'Save Preferences')}>
            <Text style={styles.saveBtnText}>{t('saveBtn', 'Save Preferences ({{count}}/5)', { count: selected.size })}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 56,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          iconBtn: {
            width: 40,
            height: 40,
            justifyContent: 'center',
            alignItems: 'center',
          },
          headerTitle: {
            fontSize: 18,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          scrollContent: {
            padding: 20,
            paddingBottom: 40,
          },
          subtitle: {
            fontSize: 14,
            color: _tc.textSecondary,
            marginBottom: 20,
            lineHeight: 20,
          },
          listContainer: {
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            overflow: 'hidden',
          },
          row: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          rowActive: {
            backgroundColor: 'rgba(217, 119, 6, 0.05)',
          },
          langLabel: {
            fontSize: 15,
            fontWeight: '600',
            color: _tc.textPrimary,
            marginBottom: 2,
          },
          langLabelActive: {
            color: _tc.primary,
          },
          langNative: {
            fontSize: 13,
            color: _tc.textSecondary,
          },
          checkbox: {
            width: 24,
            height: 24,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: _tc.border,
            justifyContent: 'center',
            alignItems: 'center',
          },
          checkboxActive: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
          },
          bottomBar: {
            backgroundColor: _tc.surface,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: 24,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
          },
          saveBtn: {
            backgroundColor: _tc.primary,
            height: 52,
            borderRadius: 26,
            justifyContent: 'center',
            alignItems: 'center',
          },
          saveBtnText: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.onPrimary,
          },
        });
