import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { sessionApi } from '../../services/api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const PostSessionFeedbackScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('session.postFeedback');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const { companionName, sessionId } = route.params || {};
  const [sentiment, setSentiment] = useState<'up' | 'down' | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);

  const positiveTags = ['Great Listener', 'Punctual', 'Fun & Energetic', 'Dressed Well', 'Polite', 'Safe & Comforting'];
  const negativeTags = ['Late', 'Rude/Unprofessional', 'Catfished/Fake Profile', 'Made me uncomfortable', 'Boring'];

  const handleTagToggle = (tag: string) => {
    setSelectedTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const handleSubmitFeedback = async () => {
    if (!sentiment || isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (sessionId) {
        await sessionApi.submitFeedback(sessionId, sentiment, selectedTags);
      }
    } catch {
      // Feedback API is non-blocking
    } finally {
      setIsSubmitting(false);
      navigation.replace('CompanionReviewScreen', {
        companionId: route.params?.companionId,
        companionName,
        sessionId,
        bookingId: route.params?.bookingId,
      });
    }
  };

  const handleSkip = () => navigation.reset({ index: 0, routes: [{ name: 'MainTabNavigator' }] });

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.header}>
        <TouchableOpacity onPress={handleSkip} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Quick Feedback')}</Text>
        <TouchableOpacity onPress={handleSkip} accessibilityRole="button" accessibilityLabel={t('a11ySkip', 'Skip')}>
          <Text style={styles.skipBtn}>{t('skipBtn', 'Skip')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.question}>{t('questionRate', 'How was your session with {{name}}?', { name: companionName || t('companion', 'Companion') })}</Text>
        
        <View style={styles.sentimentRow}>
          <TouchableOpacity 
            style={[styles.sentimentBtn, sentiment === 'down' && styles.sentimentBtnDown]}
            onPress={() => { setSentiment('down'); setSelectedTags([]); }} accessibilityRole="button" accessibilityLabel={sentiment === 'down' ? t('a11ySentimentDownSelected', 'Thumbs down, selected') : t('a11ySentimentDown', 'Thumbs down')}
          >
            <Icon name={sentiment === 'down' ? 'thumb-down' : 'thumb-down-outline'} size={40} color={sentiment === 'down' ? _tc.background : _tc.error} />
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.sentimentBtn, sentiment === 'up' && styles.sentimentBtnUp]}
            onPress={() => { setSentiment('up'); setSelectedTags([]); }} accessibilityRole="button" accessibilityLabel={sentiment === 'up' ? t('a11ySentimentUpSelected', 'Thumbs up, selected') : t('a11ySentimentUp', 'Thumbs up')}
          >
            <Icon name={sentiment === 'up' ? 'thumb-up' : 'thumb-up-outline'} size={40} color={sentiment === 'up' ? _tc.background : _tc.primary} />
          </TouchableOpacity>
        </View>

        {sentiment && (
          <View style={styles.tagsSection}>
            <Text style={styles.tagsTitle}>{t('tagsTitle', 'What stood out?')}</Text>
            <View style={styles.tagsContainer}>
              {(sentiment === 'up' ? positiveTags : negativeTags).map(tag => {
                const isSelected = selectedTags.includes(tag);
                return (
                  <TouchableOpacity 
                    key={tag} 
                    style={[styles.tagBadge, isSelected && styles.tagBadgeSelected]}
                    onPress={() => handleTagToggle(tag)} accessibilityRole="button" accessibilityLabel={t('a11yTag', 'tag')}
                  >
                    <Text style={[styles.tagText, isSelected && styles.tagTextSelected]}>{t(`tags.${tag.replace(/[^a-zA-Z0-9]/g, '')}`, tag)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity 
          style={[styles.primaryBtn, !sentiment && { opacity: 0.5 }]} 
          disabled={!sentiment || isSubmitting}
          onPress={handleSubmitFeedback} 
          accessibilityRole="button" 
          accessibilityLabel={t('a11yContinue', 'Submit Feedback')}
        >
          <Text style={styles.primaryBtnText}>{isSubmitting ? 'Saving…' : t('continueBtn', 'Submit feedback')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16 },
          iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          skipBtn: { fontSize: 15, fontWeight: 'bold', color: _tc.textSecondary, paddingHorizontal: 8 },
          
          content: { padding: 24, paddingBottom: 60, alignItems: 'center' },
          question: { fontSize: 22, fontWeight: 'bold', color: _tc.textPrimary, textAlign: 'center', marginBottom: 40 },
          
          sentimentRow: { flexDirection: 'row', gap: 40, marginBottom: 40 },
          sentimentBtn: { width: 100, height: 100, borderRadius: 50, backgroundColor: _tc.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: _tc.border },
          sentimentBtnUp: { backgroundColor: _tc.primary, borderColor: _tc.primary },
          sentimentBtnDown: { backgroundColor: _tc.error, borderColor: _tc.error },

          tagsSection: { width: '100%', marginTop: 20 },
          tagsTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 16, textAlign: 'center' },
          tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
          
          tagBadge: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: _tc.surface, borderWidth: 1, borderColor: _tc.border, marginBottom: 4 },
          tagBadgeSelected: { backgroundColor: 'rgba(212, 175, 55, 0.15)', borderColor: _tc.primary },
          tagText: { color: _tc.textSecondary, fontSize: 14, fontWeight: '500' },
          tagTextSelected: { color: _tc.primary, fontWeight: 'bold' },

          bottomBar: { padding: 20, paddingBottom: 32, backgroundColor: _tc.surface, borderTopWidth: 1, borderTopColor: _tc.border },
          primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
          primaryBtnText: { color: _tc.background, fontSize: 15, fontWeight: 'bold' },
          submitError: { color: _tc.error, fontSize: 13, textAlign: 'center', marginBottom: 10 },
        });
