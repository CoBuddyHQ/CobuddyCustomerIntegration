import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, StatusBar, KeyboardAvoidingView, Platform, Alert, Image, ScrollView as RNScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { safetyApi } from '../../services/api';
import apiClient from '../../services/api/apiClient';
import { resolveChatMediaUrl } from '../../utils/chatMedia';
import { pickMedia } from '../../utils/mediaPicker';
import { extractErrorDetails } from '../../utils/errorHandler';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const IncidentReportScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('safety.report');
  const admin = useAdminValues();
  const INCIDENT_TYPES = admin.incidentTypeOptions;
  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);
  const route = useRoute<any>();
  const { smartGoBack } = useSmartNavigation();

  const companionId = route.params?.companionId;
  const companionName = route.params?.companionName;
  const bookingId = route.params?.bookingId;
  
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [bookingRef, setBookingRef] = useState(companionName ? `Companion: ${companionName}` : '');
  const [description, setDescription] = useState('');
  const [evidenceUris, setEvidenceUris] = useState<string[]>([]);
  const [isUploadingEvidence, setIsUploadingEvidence] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const uploadEvidenceAsset = async (source: 'gallery' | 'camera') => {
    setSubmitError(null);
    setIsUploadingEvidence(true);
    try {
      const picked = await pickMedia(source, { mediaType: 'photo', quality: 0.8 });
      if (!picked?.uri) return;
      const rawMime = String(picked.type || 'image/jpeg').trim().toLowerCase();
      const safeMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const ext = safeMime === 'image/png' ? '.png' : safeMime === 'image/webp' ? '.webp' : '.jpg';
      const safeName = /\.(jpg|jpeg|jfif|png|webp)$/i.test(picked.name || '')
        ? picked.name!
        : `incident_${Date.now()}${ext}`;
      const formData = new FormData();
      formData.append('file', {
        uri: picked.uri,
        name: safeName,
        type: safeMime,
      } as any);
      const res = await apiClient.post<{ url?: string; filename?: string }>('/uploads', formData, {
        timeout: 60_000,
      });
      const uploadedPath =
        res?.data?.url || (res?.data?.filename ? `/uploads/public/${res.data.filename}` : null);
      if (!uploadedPath) {
        throw new Error('Server did not return an uploaded evidence URL.');
      }
      setEvidenceUris((prev) => [...prev, uploadedPath]);
    } catch (err) {
      setSubmitError(extractErrorDetails(err).displayText);
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  const handleAddEvidence = () => {
    if (isUploadingEvidence || isSubmitting) return;
    Alert.alert('Attach Evidence', 'Select an image source to upload evidence:', [
      { text: 'Choose from Gallery', onPress: () => uploadEvidenceAsset('gallery') },
      { text: 'Take Photo', onPress: () => uploadEvidenceAsset('camera') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleRemoveEvidence = (index: number) => {
    setEvidenceUris(evidenceUris.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || isUploadingEvidence) return;
    setSubmitError(null);
    if (!selectedType || description.trim().length < 5) {
      setSubmitError('Please select an incident type and enter at least 5 characters explaining what happened.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      await safetyApi.createIncidentReport({
        companionId: companionId,
        bookingId: bookingId,
        incidentType: selectedType,
        description: [
          `[${selectedType.toUpperCase()}] ${description.trim()}`,
          bookingRef.trim() ? `Reference: ${bookingRef.trim()}` : (companionName ? `Reported Companion: ${companionName}` : ''),
        ].filter(Boolean).join('\n'),
        evidenceUrls: evidenceUris,
      });
      Alert.alert(
        'Report Submitted',
        'Your report has been submitted to the CoBuddy Trust & Safety team. Our moderation team will review it shortly.',
        [{ text: t('okBtn', 'OK'), onPress: () => smartGoBack() }],
      );
    } catch (err) {
      const details = extractErrorDetails(err);
      setSubmitError(details.displayText);
      Alert.alert('Report not submitted', details.displayText);
    } finally {
      submitLockRef.current = false;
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
        <Text style={styles.headerTitle}>{t('headerTitle', 'Report Incident')}</Text>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          
          <View style={styles.alertBanner}>
            <Icon name="shield-alert" size={20} color={_tc.error} />
            <Text style={styles.alertText}>
              {t('confidentialAlert', 'All reports are strictly confidential. In case of immediate physical danger, please contact local authorities (112) first.')}
            </Text>
          </View>

          {companionName ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A2332', borderWidth: 1, borderColor: '#2A3B50', borderRadius: 12, padding: 12, marginBottom: 16 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(239, 68, 68, 0.15)', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                <Icon name="flag-outline" size={22} color="#EF4444" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: _tc.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' }}>
                  Reporting Companion
                </Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: _tc.textPrimary, marginTop: 2 }}>
                  {companionName}
                </Text>
              </View>
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>{t('whatHappened', 'WHAT HAPPENED?')}</Text>
          <View style={styles.typeContainer}>
            {INCIDENT_TYPES.map(item => {
              const type = item.code;
              const label = item.label || type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
              return (
                <TouchableOpacity 
                  key={type} 
                  style={[styles.typeItem, selectedType === type && styles.typeItemActive]}
                  onPress={() => setSelectedType(type)}
                  activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11ySelectIncidentType', 'Select {{type}}', { type: label })}
                >
                  <View style={[styles.radioBox, selectedType === type && styles.radioBoxActive]}>
                    {selectedType === type && <View style={styles.radioDot} />}
                  </View>
                  <Text style={[styles.typeLabel, selectedType === type && styles.typeLabelActive]}>
                    {t(`incident.${type}`, label)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>{t('refLabel', 'BOOKING REFERENCE OR USERNAME (OPTIONAL)')}</Text>
            <View style={styles.inputContainer}>
              <TextInput 
                style={styles.input}
                placeholder={t('placeholder.eGBooking4412Or', 'e.g., Booking #4412 or Companion name')}
                placeholderTextColor={_tc.textSecondary}
                value={bookingRef}
                onChangeText={setBookingRef}
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>{t('detailsLabel', 'INCIDENT DETAILS (REQUIRED)')}</Text>
            <View style={[styles.inputContainer, styles.textAreaContainer]}>
              <TextInput 
                style={styles.textArea}
                placeholder={t('placeholder.PleaseDescribeE', 'Please describe exactly what happened...')}
                placeholderTextColor={_tc.textSecondary}
                value={description}
                onChangeText={setDescription}
                multiline
                textAlignVertical="top"
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>{t('evidenceLabel', 'EVIDENCE (OPTIONAL)')}</Text>
            
            {evidenceUris.length > 0 && (
              <RNScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                {evidenceUris.map((uri, index) => (
                  <View key={index} style={styles.thumbnailContainer}>
                    <Image source={{ uri: resolveChatMediaUrl(uri, String(apiClient.defaults.baseURL || '')) || uri }} style={styles.thumbnail} />
                    <TouchableOpacity 
                      style={styles.removeThumbnailBtn} 
                      onPress={() => handleRemoveEvidence(index)}
                      accessibilityRole="button" 
                      accessibilityLabel={t('a11yRemoveEvidence', 'Remove evidence')}
                    >
                      <Icon name="close" size={12} color={_tc.background} />
                    </TouchableOpacity>
                  </View>
                ))}
              </RNScrollView>
            )}

            <TouchableOpacity 
              style={styles.attachmentBtn}
              onPress={handleAddEvidence}
              disabled={isUploadingEvidence || isSubmitting}
              activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yUploadEvidence', 'Upload Evidence')}
            >
              {isUploadingEvidence ? (
                <ActivityIndicator color={_tc.primary} />
              ) : (
                <Icon 
                  name="camera-plus" 
                  size={24} 
                  color={_tc.textSecondary} 
                />
              )}
              <Text style={styles.attachmentText}>
                {isUploadingEvidence
                  ? 'Uploading evidence...'
                  : t('uploadScreenshots', 'Upload Screenshots or Photos')}
              </Text>
            </TouchableOpacity>
            <Text style={styles.helperText}>{t('maxFile', 'Max file size: 10MB')}</Text>
          </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        {submitError ? (
          <Text accessibilityRole="alert" style={{ color: _tc.error, fontSize: 13, marginBottom: 8, textAlign: 'center' }}>
            {submitError}
          </Text>
        ) : null}
        <TouchableOpacity 
          style={[styles.submitBtn, (!selectedType || description.trim().length < 5 || isSubmitting || isUploadingEvidence) && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={isSubmitting || isUploadingEvidence}
          activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11ySubmitConfidentialReport', 'Submit Confidential Report')}
        >
          <Icon name="alert-octagon" size={20} color={_tc.background} />
          <Text style={styles.submitBtnText}>{t('submitBtn', 'Submit Confidential Report')}</Text>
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
          scrollContent: { padding: 20 },
          alertBanner: { flexDirection: 'row', backgroundColor: 'rgba(239, 68, 68, 0.1)', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.2)', marginBottom: 24 },
          alertText: { flex: 1, fontSize: 13, color: _tc.error, marginLeft: 12, lineHeight: 18 },
          sectionTitle: { fontSize: 12, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 16 },
          typeContainer: { gap: 12, marginBottom: 24 },
          typeItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.surface, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          typeItemActive: { borderColor: _tc.primary, backgroundColor: 'rgba(217, 119, 6, 0.05)' },
          radioBox: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: _tc.textSecondary, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
          radioBoxActive: { borderColor: _tc.primary },
          radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: _tc.primary },
          typeLabel: { fontSize: 15, color: _tc.textSecondary, fontWeight: '500' },
          typeLabelActive: { color: _tc.textPrimary, fontWeight: 'bold' },
          formGroup: { marginBottom: 24 },
          inputLabel: { fontSize: 12, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 0.5, marginBottom: 8 },
          inputContainer: { backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, paddingHorizontal: 16 },
          textAreaContainer: { paddingVertical: 12, minHeight: 120 },
          input: { height: 48, color: _tc.textPrimary, fontSize: 15 },
          textArea: { color: _tc.textPrimary, fontSize: 15, height: 100 },
          thumbnailContainer: { position: 'relative', marginRight: 12 },
          thumbnail: { width: 80, height: 80, borderRadius: 8, borderWidth: 1, borderColor: _tc.border },
          removeThumbnailBtn: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: _tc.textPrimary, justifyContent: 'center', alignItems: 'center' },
          attachmentBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: _tc.surface, borderWidth: 1, borderColor: _tc.border, borderStyle: 'dashed', padding: 16, borderRadius: 12, gap: 8 },
          attachmentText: { fontSize: 14, color: _tc.textSecondary, fontWeight: '500' },
          helperText: { fontSize: 11, color: _tc.textSecondary, marginTop: 6 },
          footer: { padding: 20, paddingBottom: 32, backgroundColor: _tc.background, borderTopWidth: 1, borderTopColor: _tc.border },
          submitBtn: { flexDirection: 'row', backgroundColor: _tc.error, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center', gap: 8 },
          submitBtnDisabled: { opacity: 0.5 },
          submitBtnText: { color: _tc.background, fontSize: 16, fontWeight: 'bold' }
        });
