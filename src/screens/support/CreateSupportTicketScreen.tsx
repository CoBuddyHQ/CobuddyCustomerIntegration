import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, StatusBar, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { supportApi } from '../../services/api';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const TICKET_ICONS: Record<string, string> = {
  payment: 'credit-card-outline',
  payout: 'credit-card-outline',
  booking: 'calendar-check-outline',
  session: 'calendar-check-outline',
  safety: 'shield-alert-outline',
  incident: 'shield-alert-outline',
  verification: 'card-account-details-outline',
  account: 'account-cog-outline',
  dispute: 'scale-balance',
  marketing: 'bullhorn-outline',
  promo: 'tag-outline',
  feedback: 'message-draw',
};

function resolveTicketIcon(code: string): string {
  const lower = code.toLowerCase();
  const hit = Object.keys(TICKET_ICONS).find((k) => lower.includes(k));
  return hit ? TICKET_ICONS[hit] : 'help-circle-outline';
}

export const CreateSupportTicketScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('support.createTicket');
  const admin = useAdminValues();

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const CATEGORIES = React.useMemo(
    () =>
      admin.ticketCategoryOptions.map((item) => ({
        id: item.code,
        label: item.label,
        icon: resolveTicketIcon(item.code),
      })),
    [admin.ticketCategoryOptions],
  );

  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<any>();
  const initialCategoryParam = String(route.params?.category || '').trim().toLowerCase();
  const matchedCategoryId = initialCategoryParam
    ? (admin.ticketCategoryOptions.find(
        (item) =>
          item.code.toLowerCase() === initialCategoryParam ||
          item.label.toLowerCase().includes(initialCategoryParam),
      )?.code ?? null)
    : null;
  const [selectedCategory, setSelectedCategory] = useState<string | null>(matchedCategoryId);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!selectedCategory || !subject.trim() || !description.trim()) {
      Alert.alert(t('alertTitleIncomplete', 'Incomplete'), t('alertMsgPleaseselectacategor', 'Please select a category and fill out all fields.'));
      return;
    }
    
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const ticket = await supportApi.createTicket({
        category: selectedCategory,
        subject: subject.trim(),
        message: description.trim(),
      });
      if (!ticket?.id) throw new Error('The Customer Backend did not confirm the ticket.');
      Alert.alert(
        t('alertTitleTicketSubmitted', 'Ticket recorded'),
        t('alertMsgTicketRecorded', 'The Customer Backend saved your ticket. Response timing is not guaranteed.'),
        [{ text: t('okBtn', 'OK'), onPress: () => smartGoBack() }],
      );
    } catch {
      setSubmitError(t('alertMsgTicketFailed', 'The Customer Backend did not confirm ticket creation. The ticket has not been marked as submitted.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Create Ticket')}</Text>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          
          <Text style={styles.sectionTitle}>{t('whatDoYouNeedHelpWith', 'WHAT DO YOU NEED HELP WITH?')}</Text>
          <View style={styles.categoriesContainer}>
            {CATEGORIES.map(cat => (
              <TouchableOpacity 
                key={cat.id} 
                style={[styles.categoryCard, selectedCategory === cat.id && styles.categoryCardActive]}
                onPress={() => setSelectedCategory(cat.id)}
                activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={cat.label}
              >
                <Icon 
                  name={cat.icon} 
                  size={24} 
                  color={selectedCategory === cat.id ? _tc.primary : _tc.textSecondary} 
                />
                <Text style={[styles.categoryLabel, selectedCategory === cat.id && styles.categoryLabelActive]}>
                  {cat.label}
                </Text>
                {selectedCategory === cat.id && (
                  <View style={styles.checkBadge}>
                    <Icon name="check" size={14} color={_tc.background} />
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>{t('subject', 'SUBJECT')}</Text>
            <View style={styles.inputContainer}>
              <TextInput 
                style={styles.input}
                placeholder={t('placeholder.BrieflyDescribe', 'Briefly describe the issue')}
                placeholderTextColor={_tc.textSecondary}
                value={subject}
                onChangeText={setSubject}
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>{t('description', 'DESCRIPTION')}</Text>
            <View style={[styles.inputContainer, styles.textAreaContainer]}>
              <TextInput 
                style={styles.textArea}
                placeholder={t('placeholder.ProvideAsManyDe', 'Provide as many details as possible so we can help you faster...')}
                placeholderTextColor={_tc.textSecondary}
                value={description}
                onChangeText={setDescription}
                multiline
                textAlignVertical="top"
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>{t('attachmentsOptional', 'ATTACHMENTS')}</Text>
            <View style={styles.attachmentBtn}>
              <Icon name="camera-off-outline" size={24} color={_tc.textSecondary} />
              <Text style={styles.attachmentText}>{t('attachmentsUnavailable', 'File attachments are unavailable in this app build. No file will be added.')}</Text>
            </View>
          </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        {submitError ? <Text accessibilityRole="alert" style={styles.submitError}>{submitError}</Text> : null}
        <TouchableOpacity 
          style={[styles.submitBtn, (!selectedCategory || !subject || !description || isSubmitting) && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={!selectedCategory || !subject || !description || isSubmitting}
          activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11ySubmitTicket', 'Submit Ticket')}
        >
          <Text style={styles.submitBtnText}>
            {isSubmitting ? 'Submitting...' : t('submitTicket', 'Submit Ticket')}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 20, paddingBottom: 40 },
          
          sectionTitle: { fontSize: 12, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1.5, marginBottom: 16 },
          
          categoriesContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 32 },
          categoryCard: { width: '48%', backgroundColor: _tc.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: _tc.border, position: 'relative' },
          categoryCardActive: { borderColor: _tc.primary, backgroundColor: 'rgba(212, 175, 55, 0.05)' },
          categoryLabel: { fontSize: 13, fontWeight: '600', color: _tc.textPrimary, marginTop: 12, lineHeight: 18 },
          categoryLabelActive: { color: _tc.primary },
          checkBadge: { position: 'absolute', top: 12, right: 12, width: 20, height: 20, borderRadius: 10, backgroundColor: _tc.primary, justifyContent: 'center', alignItems: 'center' },

          formGroup: { marginBottom: 24 },
          inputLabel: { fontSize: 12, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1.5, marginBottom: 8 },
          inputContainer: { backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          input: { height: 50, paddingHorizontal: 16, color: _tc.textPrimary, fontSize: 15 },
          
          textAreaContainer: { height: 120 },
          textArea: { flex: 1, padding: 16, color: _tc.textPrimary, fontSize: 15 },

          attachmentBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: _tc.surface, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: _tc.border, borderStyle: 'dashed', gap: 12 },
          attachmentBtnActive: { borderColor: _tc.primary, backgroundColor: 'rgba(212, 175, 55, 0.05)', borderStyle: 'solid' },
          attachmentText: { flex: 1, fontSize: 14, fontWeight: '500', color: _tc.textSecondary, lineHeight: 20 },
          submitError: { color: _tc.error, fontSize: 13, textAlign: 'center', marginBottom: 12 },

          footer: { padding: 20, paddingBottom: 32, borderTopWidth: 1, borderTopColor: _tc.border, backgroundColor: _tc.background },
          submitBtn: { backgroundColor: _tc.primary, paddingVertical: 16, borderRadius: 16, alignItems: 'center' },
          submitBtnDisabled: { opacity: 0.5 },
          submitBtnText: { fontSize: 16, fontWeight: 'bold', color: _tc.background }
        });
