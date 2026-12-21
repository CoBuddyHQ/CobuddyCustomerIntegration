import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, TextInput, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSessionPreview } from '../booking/testMode/previewSession';
import { theme } from '../../theme';
import { useAdminValues } from '../../config/adminValues';
import { reviewsApi } from '../../services/api';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const CompanionReviewScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const preview = useSessionPreview();
  const { t } = useTranslation('session.companionReview');
  const admin = useAdminValues();
  React.useEffect(() => {
    if (!preview) syncRemoteConfigAndMasterData(true).catch(() => {});
  }, [preview]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [rating, setRating] = useState(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [publicReview, setPublicReview] = useState('');
  const [privateFeedback, setPrivateFeedback] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const route = useRoute<any>();
  const { companionId, companionName, bookingId, sessionId } = route.params || {};

  const toggleTag = (id: string) => {
    setSelectedTags(prev => 
      prev.includes(id) ? prev.filter(tag => tag !== id) : [...prev, id]
    );
  };

  const handleFinish = async () => {
    setIsSubmitting(true);
    try {
      if (preview) {
        preview.rate(rating);
      } else if (rating > 0) {
        await reviewsApi.createReview({
          companionId: companionId || 'c1',
          bookingId: bookingId || sessionId,
          sessionId,
          rating,
          text: publicReview,
          tags: selectedTags,
          ...(privateFeedback.trim() ? { privateFeedback: privateFeedback.trim() } : {}),
        });
      }
      navigation.reset({
        index: 0,
        routes: [{ name: 'MainTabNavigator' }],
      });
    } catch (err: any) {
      Alert.alert(
        t('reviewErrorTitle', 'Review not submitted'),
        err?.response?.data?.message || err?.message || 'Unable to submit review right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.header}>
        <TouchableOpacity 
          onPress={() => navigation.reset({ index: 0, routes: [{ name: 'MainTabNavigator' }] })} 
          style={styles.iconBtn} 
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Icon name="close" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Leave a Review')}</Text>
        <TouchableOpacity 
          onPress={() => navigation.reset({ index: 0, routes: [{ name: 'MainTabNavigator' }] })} 
          accessibilityRole="button"
          accessibilityLabel="Skip"
        >
          <Text style={styles.skipBtn}>{t('skipBtn', 'Skip')}</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          
          {/* Rating Section */}
          <View style={styles.ratingSection}>
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitials}>{(companionName || 'Companion').charAt(0)}</Text>
            </View>
            <Text style={styles.question}>{t('questionRate', 'Rate your time with {{name}}', { name: (companionName || 'Companion') })}</Text>
            
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map(star => (
                <TouchableOpacity key={star} onPress={() => setRating(star)} style={styles.starBtn} accessibilityRole="button" accessibilityLabel={t('a11yReview', 'Review')}>
                  <Icon 
                    name={rating >= star ? 'star' : 'star-outline'} 
                    size={48} 
                    color={rating >= star ? _tc.primary : _tc.textSecondary} 
                  />
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Review Tags */}
          <View style={styles.tagsSection}>
            <Text style={styles.tagsHeader}>{t('tagsPraiseHeader', 'Praise')}</Text>
            <View style={styles.tagsContainer}>
              {admin.reviewTagOptions.praise.map(item => {
                const tag = item.code;
                const isSelected = selectedTags.includes(tag);
                const label = item.label || tag.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                return (
                  <TouchableOpacity 
                    key={tag} 
                    style={[styles.tagBadge, isSelected && styles.tagBadgeSelectedPraise]}
                    onPress={() => toggleTag(tag)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.tagText, isSelected && styles.tagTextSelected]}>{t(`tag.${tag}`, label)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.tagsHeader}>{t('tagsConcernHeader', 'Concerns')}</Text>
            <View style={styles.tagsContainer}>
              {admin.reviewTagOptions.concern.map(item => {
                const tag = item.code;
                const isSelected = selectedTags.includes(tag);
                const label = item.label || tag.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                return (
                  <TouchableOpacity 
                    key={tag} 
                    style={[styles.tagBadge, isSelected && styles.tagBadgeSelectedConcern]}
                    onPress={() => toggleTag(tag)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.tagText, isSelected && styles.tagTextSelected]}>{t(`tag.${tag}`, label)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Public Review */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{preview ? 'TEST REVIEW · NOT POSTED' : t('publicReviewLabel', 'PUBLIC REVIEW (OPTIONAL)')}</Text>
            <TextInput
              style={styles.textArea}
              placeholder={t('placeholder.PublicReview', 'Share your experience to help the community...')}
              placeholderTextColor={_tc.textSecondary}
              multiline
              numberOfLines={4}
              value={publicReview}
              onChangeText={setPublicReview}
              textAlignVertical="top"
            />
          </View>

          {/* Private Feedback */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{preview ? 'TEST FEEDBACK · NOT SENT' : t('privateFeedbackLabel', 'PRIVATE FEEDBACK TO COBUDDY TEAM (OPTIONAL)')}</Text>
            <TextInput
              style={styles.textArea}
              placeholder={t('placeholder.PrivateFeedback', 'Any private comments or safety concerns...')}
              placeholderTextColor={_tc.textSecondary}
              multiline
              numberOfLines={3}
              value={privateFeedback}
              onChangeText={setPrivateFeedback}
              textAlignVertical="top"
            />
          </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        <TouchableOpacity 
          style={[styles.submitBtn, rating === 0 && styles.submitBtnDisabled]} 
          onPress={handleFinish}
          disabled={rating === 0 || isSubmitting}
          accessibilityRole="button" 
          accessibilityLabel={preview ? 'Finish test review' : t('a11ySubmitReview', 'Submit Review')}
        >
          <Text style={styles.submitBtnText}>{preview ? 'Finish test review' : t('submitBtn', 'Submit Review')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          skipBtn: { fontSize: 15, fontWeight: 'bold', color: _tc.textSecondary, paddingHorizontal: 8 },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          content: { padding: 20 },
          ratingSection: { alignItems: 'center', marginVertical: 24 },
          avatarPlaceholder: { width: 80, height: 80, borderRadius: 40, backgroundColor: _tc.surface, justifyContent: 'center', alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: _tc.border },
          avatarInitials: { fontSize: 32, fontWeight: 'bold', color: _tc.primary },
          question: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary, textAlign: 'center', marginBottom: 20 },
          starsRow: { flexDirection: 'row', gap: 12 },
          starBtn: { padding: 4 },
          tagsSection: { marginBottom: 24 },
          tagsHeader: { fontSize: 13, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 0.5, marginBottom: 12, marginTop: 8 },
          tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
          tagBadge: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: _tc.surface, borderWidth: 1, borderColor: _tc.border },
          tagBadgeSelectedPraise: { backgroundColor: 'rgba(217, 119, 6, 0.15)', borderColor: _tc.primary },
          tagBadgeSelectedConcern: { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderColor: _tc.error },
          tagText: { fontSize: 13, color: _tc.textSecondary, fontWeight: '500' },
          tagTextSelected: { color: _tc.textPrimary, fontWeight: 'bold' },
          inputGroup: { marginBottom: 20 },
          inputLabel: { fontSize: 12, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 0.5, marginBottom: 8 },
          textArea: { backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, padding: 16, color: _tc.textPrimary, fontSize: 15, minHeight: 100 },
          footer: { padding: 16, backgroundColor: _tc.background, borderTopWidth: 1, borderTopColor: _tc.border },
          submitBtn: { backgroundColor: _tc.primary, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center' },
          submitBtnDisabled: { opacity: 0.5 },
          submitBtnText: { color: _tc.background, fontSize: 16, fontWeight: 'bold' }
        });
