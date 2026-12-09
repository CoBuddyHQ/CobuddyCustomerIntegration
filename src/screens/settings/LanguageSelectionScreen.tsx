import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { accountApi } from '../../services/api';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { extractErrorMessage } from '../../utils/errorHandler';
import i18n from '../../i18n';

const APP_LANGUAGE_KEY = '@cobuddy_app_language';

export const LanguageSelectionScreen = () => { 
  const { t } = useTranslation('settings.languageSelection');
  const { smartGoBack } = useSmartNavigation();
  const admin = useAdminValues();
  const [selectedLang, setSelectedLang] = useState(i18n.language || 'en');

  React.useEffect(() => {
    let active = true;
    syncRemoteConfigAndMasterData(true).catch(() => {});
    Promise.all([
      AsyncStorage.getItem(APP_LANGUAGE_KEY).catch(() => null),
      accountApi.getLanguages().catch(() => null),
    ]).then(([stored, remote]) => {
      if (!active) return;
      const resolved = remote?.appLanguage || stored || i18n.language || 'en';
      setSelectedLang(resolved);
    });
    return () => { active = false; };
  }, []);

  const LANGUAGES = React.useMemo(
    () =>
      admin.appLanguages.length > 0
        ? admin.appLanguages.map((al) => ({
            id: al.code,
            name: al.name,
            sub: al.code.toUpperCase(),
          }))
        : [
            { id: 'en', name: 'English', sub: 'EN' },
            { id: 'hi', name: 'Hindi', sub: 'HI' },
          ],
    [admin.appLanguages],
  );

  const handleSelectLanguage = async (langId: string) => {
    const prevLang = selectedLang;
    setSelectedLang(langId);
    try {
      await i18n.changeLanguage(langId);
      await AsyncStorage.setItem(APP_LANGUAGE_KEY, langId);
      await accountApi.updateLanguages({ appLanguage: langId });
    } catch (err) {
      setSelectedLang(prevLang);
      Alert.alert(t('errorTitle', 'Language Update Failed'), extractErrorMessage(err));
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Language')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        <View style={styles.infoBanner}>
            <Icon name="translate" size={24} color={theme.colors.primary} style={{marginBottom: 8}} />
            <Text style={styles.infoText}>{t('infoText', 'Select your preferred language. This will change the text across the CoBuddy app.')}</Text>
        </View>

        <View style={styles.card}>
            {LANGUAGES.map((lang, index) => {
                const isSelected = selectedLang === lang.id;
                return (
                    <TouchableOpacity 
                        key={lang.id} 
                        style={[styles.row, index !== LANGUAGES.length - 1 && styles.borderBottom]}
                        activeOpacity={0.7}
                        onPress={() => handleSelectLanguage(lang.id)} accessibilityRole="button" accessibilityLabel={t('a11ySelectLanguage', 'Select {{lang}}', { lang: lang.name })}
                    >
                        <View style={styles.meta}>
                            <Text style={styles.title}>{lang.name}</Text>
                            <Text style={styles.sub}>{lang.sub}</Text>
                        </View>
                        <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                            {isSelected && <View style={styles.radioInner} />}
                        </View>
                    </TouchableOpacity>
                )
            })}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.textPrimary },
  
  scrollContent: { padding: 16, paddingBottom: 40 },
  
  infoBanner: { backgroundColor: 'rgba(212, 175, 55, 0.05)', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.2)', marginBottom: 24, alignItems: 'center' },
  infoText: { fontSize: 14, color: theme.colors.textPrimary, textAlign: 'center', lineHeight: 22 },

  card: { backgroundColor: theme.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  borderBottom: { borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  meta: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 4 },
  sub: { fontSize: 13, color: theme.colors.textSecondary },
  
  radioOuter: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.colors.textSecondary, justifyContent: 'center', alignItems: 'center' },
  radioOuterSelected: { borderColor: theme.colors.primary },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary }
});
