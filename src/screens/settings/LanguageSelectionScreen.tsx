import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import i18n from '../../i18n';

export const LanguageSelectionScreen = () => { 
  const { t } = useTranslation('settings.languageSelection');
  const { smartGoBack } = useSmartNavigation();
  const admin = useAdminValues();
  const [selectedLang, setSelectedLang] = useState(i18n.language || 'en');

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const LANGUAGES = React.useMemo(
    () =>
      admin.appLanguages.map((al) => ({
        id: al.code,
        name: al.name,
        sub: al.code.toUpperCase(),
      })),
    [admin.appLanguages],
  );

  const handleSelectLanguage = (langId: string) => {
    setSelectedLang(langId);
    i18n.changeLanguage(langId);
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
